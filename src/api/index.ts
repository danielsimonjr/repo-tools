/**
 * `repo-tools api` (design section 18): writes one reference page for each public export of a
 * TypeScript repository, or checks that the pages on the disk are current.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join, posix, resolve } from "node:path";
import { loadConfigSections } from "../config.ts";
import { isDirectory, maskRoot } from "../depgraph/paths.ts";
import { writeLf } from "../io.ts";
import type { Io } from "../io-types.ts";
import { sortCodeUnits } from "../sort.ts";
import { loadCompiler, MIN_TYPESCRIPT } from "./compiler.ts";
import { compareNames, extractApi, readJson } from "./extract.ts";
import { HTML_MARKER, htmlPages } from "./html.ts";
import {
  apiIndexPage,
  BEGIN_MARKER,
  type Category,
  categoryPage,
  rootPage,
  symbolPage,
} from "./markdown.ts";
import { type ApiSymbol, type ProjectMeta, pageOf } from "./model.ts";
import { applyOverlays } from "./overlays.ts";
import { API_DEFAULTS, type ApiConfig, checkApiPath, mergeApiConfig } from "./settings.ts";

/** The help text of `repo-tools api`. */
export const API_HELP = `Usage: repo-tools api [root] [--check] [--html=<dir>] [--stats]
                      [--config=<path>] [--typescript=<dir>] [--source-ref=<ref>]

Write a Markdown reference with one page for each public export of a TypeScript
repository. The pages hold the call form, the import line, the documentation
comment, each signature, the public members, the examples and the source link.

The command uses the TypeScript compiler that the repository has installed. It
must be version ${MIN_TYPESCRIPT.join(".")} or later. repo-tools has no compiler of its own. Install the
dependencies of the repository before the run. No build is necessary.

  --check             Write nothing. Exit 1 when a page is missing, stale or extra,
                      or when a file of hand-written content matches no export.
  --html=<dir>        Also write self-contained HTML pages to this folder. With
                      --check, also check them.
  --stats             Also print the number of exports of each kind.
  --config=<path>     The config file. The default is repo-tools.config.json at the
                      root. The settings are in its "api" section.
  --typescript=<dir>  The folder of the TypeScript package to use.
  --source-ref=<ref>  The commit or the branch of the source links. The default is
                      the commit of the checkout. --check uses the recorded one.

Settings of the "api" section: entries (id, entryFile, packageDir, packageName,
subpath, tsconfig, exclude, categories), name, packageName, repository,
defaultBranch, markdownOut (${API_DEFAULTS.markdownOut}), apiIndexOut
(${API_DEFAULTS.apiIndexOut}), contentDir (${API_DEFAULTS.contentDir}), htmlOut,
typescript, includeInternal, excludeSubpaths, workspacePaths and categories.
Without entries, the one entry is ${API_DEFAULTS.entryFile}.

Hand-written content: <contentDir>/<entry id>/<export>.json or .md replaces the
definition, usage, details, examples or links of a page. A run never changes it.
The command deletes an old page only when the page has the generated marker.

Exit codes: 0 success, 1 the check failed, 2 an error in the input.
`;

/** The most paths of each group that a failed check prints. */
const LIST_LIMIT = 20;

interface Options {
  root: string;
  config?: string;
  check: boolean;
  stats: boolean;
  html?: string;
  typescript?: string;
  sourceRef?: string;
}

const VALUE_FLAGS = {
  "--root": "root",
  "--config": "config",
  "--html": "html",
  "--typescript": "typescript",
  "--source-ref": "sourceRef",
} as const;

function parseArgs(argv: readonly string[]): Options {
  const options: Options = { root: ".", check: false, stats: false };
  const seen = new Set<string>();
  const once = (name: string): void => {
    if (seen.has(name)) throw new Error(`${name} is set twice`);
    seen.add(name);
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] ?? "";
    if (!arg.startsWith("-")) {
      once("--root");
      options.root = arg;
      continue;
    }
    const eq = arg.indexOf("=");
    const name = eq === -1 ? arg : arg.slice(0, eq);
    if (name === "--check" || name === "--stats") {
      if (eq !== -1) throw new Error(`flag ${name} takes no value`);
      once(name);
      options[name === "--check" ? "check" : "stats"] = true;
      continue;
    }
    if (!Object.hasOwn(VALUE_FLAGS, name)) {
      throw new Error(`unknown flag '${name}' (see repo-tools api --help)`);
    }
    once(name);
    const next = argv[i + 1];
    let value = eq === -1 ? undefined : arg.slice(eq + 1);
    if (eq === -1 && next !== undefined && !next.startsWith("-")) {
      value = next;
      i++;
    }
    if (!value) throw new Error(`flag ${name} needs a value: ${name}=<value>`);
    options[VALUE_FLAGS[name as keyof typeof VALUE_FLAGS]] = value;
  }
  if (options.sourceRef !== undefined && !/^[\w./-]+$/.test(options.sourceRef)) {
    throw new Error("flag --source-ref needs a commit or a branch name");
  }
  return options;
}

/** Returns the commit of the checkout, or undefined outside git. */
function headCommit(root: string): string | undefined {
  const r = spawnSync("git", ["-C", root, "rev-parse", "HEAD"], {
    encoding: "utf8",
    windowsHide: true,
  });
  return r.status === 0 ? r.stdout.trim() : undefined;
}

/** Returns the ref that the committed pages record. */
function recordedRef(path: string): string | undefined {
  if (!existsSync(path)) return undefined;
  return /<!-- source-ref: (\S+) -->/.exec(readFileSync(path, "utf8"))?.[1];
}

function projectMeta(root: string, config: ApiConfig, options: Options): ProjectMeta {
  const rootPkg = readJson(join(root, "package.json")) ?? {};
  const first = config.entries[0];
  const pkg = readJson(join(root, first?.packageDir ?? ".", "package.json")) ?? rootPkg;
  const field = rootPkg.repository ?? pkg.repository;
  const address = typeof field === "string" ? field : (field as { url?: string })?.url;
  const packageName = config.packageName ?? first?.packageName ?? pkg.name;
  if (typeof packageName !== "string") throw new Error("set 'api.packageName' in the config file");
  const recorded = options.check
    ? recordedRef(join(root, config.markdownOut, "index.md"))
    : undefined;
  return {
    name: config.name ?? packageName,
    packageName,
    version: typeof pkg.version === "string" ? pkg.version : "",
    repository: (config.repository ?? address ?? "")
      .replace(/^git\+/, "")
      .replace(/^(?:github:)?([\w.-]+\/[\w.-]+)$/, "https://github.com/$1")
      .replace(/^(?:ssh:\/\/)?git@([^:/]+)[:/]/, "https://$1/")
      .replace(/(?:\.git)?\/?$/, ""),
    sourceRef: options.sourceRef ?? recorded ?? headCommit(root) ?? config.defaultBranch,
  };
}

/** Groups the sorted symbols by entry and category, in name order. */
export function groupCategories(symbols: readonly ApiSymbol[]): Category[] {
  const groups = new Map<string, Category>();
  for (const sym of symbols) {
    const key = `${sym.entryId}/${sym.categorySlug}`;
    const group = groups.get(key) ?? {
      entryId: sym.entryId,
      name: sym.category,
      slug: sym.categorySlug,
      symbols: [],
    };
    group.symbols.push(sym);
    groups.set(key, group);
  }
  return [...groups.values()].sort(
    (a, b) => compareNames(a.entryId, b.entryId) || compareNames(a.name, b.name),
  );
}

/** The number of lines at the start of a page that can hold the generated mark. */
const MARK_LINES = 10;

/** True when the text has the mark as one of its first lines. A page that quotes the mark has not. */
function isGenerated(text: string, mark: string): boolean {
  return text.split(/\r?\n/, MARK_LINES).includes(mark);
}

/** Returns each file below `dir` that has the suffix and the mark of a generated page. */
function generatedFiles(root: string, dir: string, suffix: string, mark: string): string[] {
  const out: string[] = [];
  const walk = (rel: string): void => {
    for (const item of readdirSync(join(root, rel), { withFileTypes: true })) {
      const path = posix.join(rel, item.name);
      if (item.isDirectory()) walk(path);
      else if (item.isFile() && item.name.endsWith(suffix)) {
        if (isGenerated(readFileSync(join(root, path), "utf8"), mark)) out.push(path);
      }
    }
  };
  if (existsSync(join(root, dir))) walk(dir);
  return out;
}

/** The difference between the wanted pages and the pages on the disk. */
interface Difference {
  missing: string[];
  stale: string[];
  extra: string[];
}

function compare(root: string, pages: ReadonlyMap<string, string>, old: string[]): Difference {
  const missing: string[] = [];
  const stale: string[] = [];
  for (const [path, text] of pages) {
    const file = join(root, path);
    if (!existsSync(file)) missing.push(path);
    // A checkout can convert the line ends, so they do not count.
    else if (readFileSync(file, "utf8").replaceAll("\r\n", "\n") !== text) stale.push(path);
  }
  return { missing, stale, extra: old.filter((path) => !pages.has(path)) };
}

/** Throws when a page would replace a file that has no generated mark. */
function refuseHandWritten(root: string, stale: readonly string[]): void {
  for (const path of stale) {
    const mark = path.endsWith(".html") ? HTML_MARKER : BEGIN_MARKER;
    if (!isGenerated(readFileSync(join(root, path), "utf8"), mark)) {
      throw new Error(
        `refused to replace ${path}: the file has no generated marker. No file was changed. Move the file, or change the output setting`,
      );
    }
  }
}

function report(diff: Difference, orphans: readonly string[], contentDir: string): string {
  const groups: Array<[string, readonly string[]]> = [
    ["missing", diff.missing],
    ["stale", diff.stale],
    ["extra", diff.extra],
    ["content without an export", orphans.map((path) => `${contentDir}/${path}`)],
  ];
  const lines = groups.flatMap(([label, paths]) => [
    ...paths.slice(0, LIST_LIMIT).map((path) => `  ${label}: ${path}`),
    ...(paths.length > LIST_LIMIT ? [`  ${label}: ${paths.length - LIST_LIMIT} more`] : []),
  ]);
  const counts = groups.map(([label, paths]) => `${paths.length} ${label}`).join(", ");
  return `api check failed: ${counts}\n${lines.join("\n")}\n`;
}

async function execute(root: string, options: Options, io: Io): Promise<number> {
  const file = loadConfigSections(root, options.config).api;
  const rootName = readJson(join(root, "package.json"))?.name;
  const fail = (message: string): Error => new Error(message);
  const config = mergeApiConfig(
    options.html === undefined ? {} : { htmlOut: checkApiPath("--html", options.html, fail) },
    file,
    typeof rootName === "string" ? rootName : undefined,
  );
  if (`${config.contentDir}/`.startsWith(`${config.markdownOut}/`)) {
    throw new Error("the content folder 'api.contentDir' must be outside 'api.markdownOut'");
  }
  const explicit =
    options.typescript ?? (config.typescript ? join(root, config.typescript) : undefined);
  const dirs = [root, ...config.entries.map((entry) => join(root, entry.packageDir))];
  const compiler = await loadCompiler(dirs, explicit);
  const meta = projectMeta(root, config, options);
  const symbols = extractApi(root, config, compiler);
  const content = applyOverlays(
    join(root, config.contentDir),
    symbols,
    config.entries.map((entry) => entry.id),
  );
  const categories = groupCategories(symbols);

  const pages = new Map([
    [posix.join(config.markdownOut, "index.md"), rootPage(categories, meta)],
    [config.apiIndexOut, apiIndexPage(categories, meta, config)],
  ]);
  for (const category of categories) {
    const folder = posix.join(config.markdownOut, category.entryId, category.slug);
    pages.set(posix.join(folder, "index.md"), categoryPage(category, meta));
  }
  for (const sym of symbols) {
    pages.set(posix.join(config.markdownOut, pageOf(sym)), symbolPage(sym, meta, config));
  }
  const old = generatedFiles(root, config.markdownOut, ".md", BEGIN_MARKER);
  if (config.htmlOut !== null) {
    for (const [path, text] of htmlPages(categories, meta)) {
      pages.set(posix.join(config.htmlOut, path), text);
    }
    old.push(...generatedFiles(root, config.htmlOut, ".html", HTML_MARKER));
  }

  const diff = compare(root, pages, old);
  const undocumented = symbols.filter((s) => s.unverified).length;
  io.stdout(
    `api (${meta.name}, TypeScript ${compiler.version}): ${symbols.length} exports, ${symbols.length - undocumented} documented, ${undocumented} unverified, ${content.used} with hand-written content, ${categories.length} categories, ${pages.size} files\n`,
  );
  if (options.stats) {
    const kinds = sortCodeUnits([...new Set(symbols.map((s) => s.kind))]);
    const counts = kinds.map((k) => `${k}=${symbols.filter((s) => s.kind === k).length}`);
    io.stdout(`kinds: ${counts.join(" ")}\n`);
  }
  if (options.check) {
    const bad = [diff.missing, diff.stale, diff.extra, content.orphans].some((p) => p.length > 0);
    if (bad) io.stderr(report(diff, content.orphans, config.contentDir));
    else io.stdout("api check passed: every page is current\n");
    return bad ? 1 : 0;
  }
  refuseHandWritten(root, diff.stale);
  for (const path of diff.extra) rmSync(join(root, path));
  for (const path of [...diff.missing, ...diff.stale]) {
    writeLf(join(root, path), pages.get(path) ?? "");
  }
  io.stdout(
    `wrote ${diff.missing.length} new and ${diff.stale.length} changed, deleted ${diff.extra.length} old\n`,
  );
  for (const path of content.orphans) {
    io.stderr(`warning: ${config.contentDir}/${path} matches no export\n`);
  }
  return 0;
}

/** Runs `repo-tools api`. Returns 0 on success, 1 when the check fails and 2 on an error. */
export async function run(argv: string[], io: Io): Promise<number> {
  let root: string | undefined;
  try {
    const options = parseArgs(argv);
    root = resolve(options.root);
    if (!isDirectory(root)) throw new Error("the root <root> is not an existing directory");
    return await execute(root, options, io);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    io.stderr(`repo-tools api: ${root ? maskRoot(message, root) : message}\n`);
    return 2;
  }
}
