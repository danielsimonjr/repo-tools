/**
 * `repo-tools docs` (design section 16): measure, stub and gate the documentation comments of the
 * source files. The command is a port of `code_docs.py` of the code-docs skill.
 *
 * - `scan` measures the coverage and writes `COVERAGE.md` and `coverage.json`.
 * - `stub` plans skeleton comments for the exported symbols that have none. It writes them only
 *   with `--apply`.
 * - `check` is the gate. It exits 1 on a MUST issue or on a file that does not parse.
 *
 * Standard error shows the root as `<root>`.
 */
import { lstatSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { basename, isAbsolute, join, relative, resolve, sep } from "node:path";
import { wantsHelp } from "../depgraph/args.ts";
import { maskRoot, toPosix } from "../depgraph/paths.ts";
import type { Io } from "../io-types.ts";
import { isDirectory } from "../map/command.ts";
import { analyseRepo } from "./analyse.ts";
import {
  assertReadableLanguage,
  CONFIG_NAME,
  languageOf,
  UnreadableRepoLanguage,
} from "./discovery.ts";
import { LANGUAGES, type LanguageSpec, languageNames, specOf } from "./languages.ts";
import { type FileReport, isParsed } from "./model.ts";
import { pctText, scopeLines, scopeSuffix, summarise, writeOutputs } from "./report.ts";
import {
  applyInsertions,
  type Insertion,
  planPython,
  planTypeScript,
  splitLines,
  startsItsLine,
} from "./stub.ts";
import { isStyle, STYLES } from "./styles.ts";

/** One help line per language: its styles, the default first. */
const STYLE_HELP = LANGUAGES.map((spec) => {
  const rest = spec.styles.filter((s) => s !== spec.defaultStyle);
  const names = spec.names.join(", ");
  return `                       ${names}: ${spec.defaultStyle} (default), ${rest.join(", ")}`;
}).join("\n");

/** The help text of `repo-tools docs`. */
export const DOCS_HELP = `Usage: repo-tools docs scan  [root] [--out=<dir>]
       repo-tools docs stub  [root] [--apply] [--path=<path>] [--style=<style>]
       repo-tools docs check [root] [--paths <path>... | --paths-from=<file>]
       Every action also takes [--constants | --no-constants].

Measure, stub and gate the documentation comments of the ${languageNames("and")}
files of a repository. The files are the files that git tracks. A
file in a skipped folder (node_modules, dist, build, bundle, out, vendor) or
with a generated name (.d.ts, .min.js, _pb2.py) is not read. A repository with
more files of another language (for example Swift) than the languages above
together is refused: the run names the language and exits 1.

Actions:
  scan   Measure the coverage. Write COVERAGE.md and coverage.json.
  stub   Plan a skeleton comment for each exported symbol that has none. The
         default is a dry run. Every stub holds the marker TODO:, which check
         fails on.
  check  The gate. Exit 1 on a MUST issue or on a file that does not parse.

Options:
  --root=<path>        The repository (default: the current folder). An argument
                       that is not a flag also sets the root.
  --out=<dir>          scan: the output folder (default: docs/code-docs below
                       the root). A relative path is relative to the current
                       folder.
  --apply              stub: write the stubs. A file that would not parse after
                       the change is not changed.
  --path=<path>        stub: only this file, or the files below this folder. The
                       root itself ('.') selects every file.
  --style=<style>      stub: the docstring form. 'auto' takes the one dialect of
                       each file, or the default when the file has none or two.
${STYLE_HELP}
  --paths <path>...    check: gate only these files, for example the files of a
                       pull request. Put the root before this flag. The flag
                       takes every argument up to the next flag. No path means
                       that the gate checks nothing, and it passes.
  --paths-from=<file>  check: read the paths from a file, one path on each line,
                       as 'git diff --name-only' writes them. The quoted form
                       that git writes for a non-ASCII name is decoded.
  --constants          Put the exported constants (export const, let and var) in
                       scope. Each one then needs a doc comment (M1). The default
                       is off. A run with the option off prints how many constants
                       it did not check, and how many MUST issues the option adds.
                       The key "constants": true in ${CONFIG_NAME} does the same.
  --no-constants       Keep the constants out of scope. It wins over the key.
  --help, -h           Show this help.

A flag with a value takes '--name=value' or '--name value'.

The MUST rules decide the exit code:
  M1  An exported symbol has a doc comment. A test file is exempt.
  M2  The doc comment has a summary line.
  M3  The doc comment names no parameter that the signature lacks.
  M4  The doc comment holds no TODO: marker from stub.
  M5  A file uses one doc dialect only (google, numpy, rest, tsdoc or jsdoc).
The SHOULD rules are reported and never gate: S2 (the summary ends with a full
stop), S5 (the comment repeats a type that the signature holds), and S6 (the
prose follows Simplified Technical English).

${CONFIG_NAME} at the root excludes paths from every action. Each entry needs a
reason, and the output names each exclusion:
  { "exclude": [ { "path": "assembly/", "reason": "AssemblyScript" } ] }
The same file sets the option: { "constants": true }. A flag wins over the file.

Every run states its scope. The line "scope:" names the kinds of exported symbol
that the percentage counts. The line "not checked" counts the exports of
TypeScript and JavaScript files that the run did not read: constants (with the
option off), enums, re-exports and other forms. A re-export (export { x } from,
export *) is out of scope: the declaration site carries the comment. A language
with no such count is named after "not counted".

Exit codes: 0 when the action succeeded and the gate passed. 1 when the gate
failed, or when the root holds no source file to measure. 2 on a usage error,
when the root is not a folder, or when ${CONFIG_NAME} is malformed.
`;

type Action = "scan" | "stub" | "check";

/** The parsed command line. */
interface DocsOptions {
  action: Action;
  root: string;
  out: string | undefined;
  apply: boolean;
  path: string | undefined;
  /** The paths to gate. Undefined means that the gate checks the whole repository. */
  paths: string[] | undefined;
  pathsFrom: string | undefined;
  /** The `--style` of `stub`: a style id, `auto`, or undefined for the default of each language. */
  style: string | undefined;
  /** `--constants` is true, `--no-constants` is false, and no flag is undefined (the key or the default). */
  constants: boolean | undefined;
}

/** The flags that take a value, and the action that each one belongs to. */
const VALUE_FLAGS: Readonly<Record<string, Action | "all">> = {
  "--root": "all",
  "--out": "scan",
  "--path": "stub",
  "--paths-from": "check",
  "--style": "stub",
};

/** Parses the arguments. A strict parser: an unknown flag, a missing value or a repeat throws. */
function parseDocsArgs(argv: readonly string[]): DocsOptions {
  const action = argv[0];
  if (action !== "scan" && action !== "stub" && action !== "check") {
    throw new Error(
      action === undefined
        ? "an action is required: scan, stub or check (see repo-tools docs --help)"
        : `unknown action '${action}': use scan, stub or check`,
    );
  }
  const options: DocsOptions = {
    action,
    root: ".",
    out: undefined,
    apply: false,
    path: undefined,
    paths: undefined,
    pathsFrom: undefined,
    style: undefined,
    constants: undefined,
  };
  let rootSet = false;
  const setRoot = (value: string): void => {
    if (rootSet)
      throw new Error("the root is set twice (use --root=<path> or one positional path)");
    rootSet = true;
    options.root = value;
  };
  const forbid = (flag: string, owner: Action | "all"): void => {
    if (owner !== "all" && owner !== action)
      throw new Error(`flag ${flag} applies to '${owner}' only`);
  };
  for (let i = 1; i < argv.length; i++) {
    const arg = argv[i] ?? "";
    if (!arg.startsWith("-")) {
      setRoot(arg);
      continue;
    }
    const eq = arg.indexOf("=");
    const name = eq === -1 ? arg : arg.slice(0, eq);
    if (name === "--apply") {
      forbid(name, "stub");
      if (eq !== -1) throw new Error("flag --apply takes no value");
      options.apply = true;
    } else if (name === "--constants" || name === "--no-constants") {
      if (eq !== -1) throw new Error(`flag ${name} takes no value`);
      const on = name === "--constants";
      if (options.constants !== undefined && options.constants !== on) {
        throw new Error("use --constants or --no-constants, not both");
      }
      options.constants = on;
    } else if (name === "--paths") {
      forbid(name, "check");
      options.paths ??= [];
      if (eq !== -1) {
        options.paths.push(arg.slice(eq + 1));
      } else {
        while (i + 1 < argv.length && !(argv[i + 1] ?? "").startsWith("-"))
          options.paths.push(argv[++i] ?? "");
      }
    } else if (Object.hasOwn(VALUE_FLAGS, name)) {
      forbid(name, VALUE_FLAGS[name] as Action | "all");
      let value = eq === -1 ? undefined : arg.slice(eq + 1);
      if (eq === -1 && i + 1 < argv.length && !(argv[i + 1] ?? "").startsWith("-"))
        value = argv[++i];
      if (value === undefined || value === "") {
        throw new Error(`flag ${name} needs a value: ${name}=<value>`);
      }
      if (name === "--root") setRoot(value);
      else if (name === "--out") options.out = value;
      else if (name === "--path") options.path = value;
      else if (name === "--style") options.style = value;
      else options.pathsFrom = value;
    } else {
      throw new Error(`unknown flag '${name}' (see repo-tools docs --help)`);
    }
  }
  if (options.paths !== undefined && options.pathsFrom !== undefined) {
    throw new Error("use --paths or --paths-from, not both");
  }
  return options;
}

/**
 * A path of the repository as `scope` and `stub` compare it: POSIX, relative to the root. The root
 * itself is the empty string.
 */
function relativeToRoot(root: string, path: string): string {
  let q = toPosix(path);
  if (isAbsolute(path)) {
    const rel = toPosix(relative(root, path));
    if (rel !== ".." && !rel.startsWith("../") && !isAbsolute(rel)) q = rel;
  }
  return q.replace(/^(\.\/)+/, "");
}

/** True when `file` is a link, or resolves outside `root`. A write to it would leave the repository. */
function leavesRoot(root: string, file: string): boolean {
  try {
    if (lstatSync(file).isSymbolicLink()) return true;
    const rel = relative(realpathSync.native(root), realpathSync.native(file));
    return rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel);
  } catch {
    // A file that cannot be resolved is not a file to write.
    return true;
  }
}

/** The single-character escapes of a quoted name, as git writes them. */
const GIT_ESCAPES: Readonly<Record<string, number>> = {
  a: 7,
  b: 8,
  t: 9,
  n: 10,
  v: 11,
  f: 12,
  r: 13,
  '"': 34,
  "\\": 92,
};

/**
 * Returns the name that a line of `git diff --name-only` stands for. Git puts a name in double
 * quotes when it holds a control character, a quote, a backslash or (by default) a non-ASCII
 * character, for example `"src/caf\303\251.ts"`. The escapes are the C escapes and three-digit
 * octal bytes, and the bytes are UTF-8. A line with no quotes is the name itself.
 */
export function unquoteGitPath(line: string): string {
  if (line.length < 2 || !line.startsWith('"') || !line.endsWith('"')) return line;
  const chars = Array.from(line.slice(1, -1));
  const encoder = new TextEncoder();
  const bytes: number[] = [];
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i] ?? "";
    const octal = chars.slice(i + 1, i + 4).join("");
    const single = GIT_ESCAPES[chars[i + 1] ?? ""];
    if (ch !== "\\") {
      bytes.push(...encoder.encode(ch));
    } else if (/^[0-7]{3}$/.test(octal)) {
      bytes.push(Number.parseInt(octal, 8));
      i += 3;
    } else if (single !== undefined) {
      bytes.push(single);
      i += 1;
    } else {
      bytes.push(...encoder.encode(ch));
    }
  }
  return new TextDecoder().decode(Uint8Array.from(bytes));
}

/** The form of a path in a message: `<root>/<rel>` below the root, the absolute path otherwise. */
function shown(root: string, path: string): string {
  const rel = relative(root, path);
  return rel.startsWith("..") || isAbsolute(rel) ? path : `<root>/${toPosix(rel)}`;
}

/** The error of a run that found no file to measure. It fails the gate: it is not a misuse. */
class NothingToMeasure extends Error {
  constructor(provenance: string) {
    super(
      `no ${languageNames("or")} source file was found below <root> ` +
        `(${provenance}) -- nothing to measure. This is a failure, not a pass: check the path, ` +
        "or add the files to git.",
    );
    this.name = "NothingToMeasure";
  }
}

/** `scan`: measures the coverage and writes the report. */
async function runScan(root: string, options: DocsOptions, io: Io): Promise<number> {
  const { reports, provenance } = await analyseRepo(root, { constants: options.constants });
  if (reports.length === 0) throw new NothingToMeasure(provenance);
  const stats = summarise(reports);
  const outDir = resolve(options.out ?? join(root, "docs", "code-docs"));
  const written = writeOutputs(outDir, reports, stats, provenance, basename(root));
  io.stdout(`scanned ${stats.filesScanned} file(s) via ${provenance}\n`);
  io.stdout(`  exported symbols   : ${stats.exportedSymbols}\n`);
  io.stdout(
    `  documented         : ${stats.exportedDocumented} (${pctText(stats.exportedDocumentedPct)}%)\n`,
  );
  io.stdout(`  MUST issues        : ${stats.mustIssues}\n`);
  io.stdout(`  SHOULD issues      : ${stats.shouldIssues}\n`);
  for (const line of scopeLines(stats)) io.stdout(`  ${line}\n`);
  if (stats.filesUnparsed > 0) {
    io.stdout(`  UNPARSED (unknown) : ${stats.filesUnparsed}  <- not counted as clean\n`);
  }
  io.stdout(`wrote ${shown(root, written.markdown)}\n`);
  io.stdout(`wrote ${shown(root, written.json)}\n`);
  return 0;
}

/** True when `report.path` is below `scope`, or is `scope`. */
function inScope(report: FileReport, scope: string): boolean {
  const prefix = `${scope.replace(/\/+$/, "")}/`;
  return report.path.startsWith(prefix) || report.path === scope;
}

/**
 * The style of the stubs of `report`. With no `requested` style it is the default of the language.
 * `auto` takes the one dialect of the file when the language has a style of that name, and the
 * default otherwise. A named style must belong to the language of the file. `styleFor` throws
 * before the command writes a file, so a wrong style changes nothing.
 */
function styleFor(report: FileReport, requested: string | undefined): string {
  const spec = specOf(report.language) as LanguageSpec;
  if (requested === undefined) return spec.defaultStyle;
  if (requested === "auto") {
    const [only, second] = [...report.dialects];
    return only !== undefined && second === undefined && spec.styles.includes(only)
      ? only
      : spec.defaultStyle;
  }
  if (!spec.styles.includes(requested)) {
    throw new Error(
      `style ${requested} does not apply to ${report.path} (${spec.names.join(", ")}): ` +
        `use auto or one of ${spec.styles.join(", ")}, or select files with --path`,
    );
  }
  return requested;
}

/** `stub`: plans the skeleton comments, and writes them only with `--apply`. */
async function runStub(root: string, options: DocsOptions, io: Io): Promise<number> {
  // An unknown style is a usage error, whatever the files hold.
  const requested = options.style;
  if (requested !== undefined && requested !== "auto" && !isStyle(requested)) {
    throw new Error(`unknown style '${requested}': use auto, ${Object.keys(STYLES).join(", ")}`);
  }
  const analysis = await analyseRepo(root, { constants: options.constants });
  // The check comes before the `--path` filter: a root with no source is a failure, as in `scan`.
  if (analysis.reports.length === 0) throw new NothingToMeasure(analysis.provenance);
  const scope =
    options.path === undefined ? undefined : relativeToRoot(root, options.path).replace(/\/+$/, "");
  // A path that names the root (`.`, `./`, or the root itself) selects every file.
  const reports =
    scope === undefined || scope === "" || scope === "."
      ? analysis.reports
      : analysis.reports.filter((r) => inScope(r, scope));
  // Each file that gets a stub needs a style of its language. The check runs before any write.
  const needsStub = (r: FileReport): boolean =>
    isParsed(r) && r.symbols.some((s) => s.issues.some((i) => i.rule === "M1"));
  const styles = new Map(
    reports.filter(needsStub).map((r) => [r.path, styleFor(r, options.style)]),
  );
  let planned = 0;
  let changed = 0;
  for (const report of reports) {
    if (!isParsed(report)) continue;
    // A stub documents the symbols that carry an M1 issue: an exported symbol with no doc, and not
    // in a test file. A stub elsewhere would fail the gate on M4 for a symbol the gate never asked
    // about.
    const targets = report.symbols.filter((s) => s.issues.some((i) => i.rule === "M1"));
    if (targets.length === 0) continue;
    const file = join(root, report.path);
    // Discovery lists a tracked link as a file. A write follows the link, so it could change a
    // file outside the repository. The dry run names the link too, so both modes say the same.
    if (leavesRoot(root, file)) {
      io.stdout(`  SKIPPED ${report.path}: the path is a link, or it resolves outside the root\n`);
      continue;
    }
    const raw = readFileSync(file, "utf8");
    if (/\r(?!\n)/.test(raw)) {
      io.stdout(`  SKIPPED ${report.path}: the file holds a carriage return with no line feed\n`);
      continue;
    }
    const lines = splitLines(raw);
    const spec = specOf(report.language) as LanguageSpec;
    const above = spec.stubPosition === "above";
    const style = styles.get(report.path) as string;
    const insertions: Insertion[] = [];
    // One TypeScript statement can declare several constants (`export const a = 1, b = 2;`). They
    // share one anchor, and one block above it documents them all.
    const anchored = new Set<string>();
    for (const symbol of targets) {
      if (symbol.kind === "const" && report.language === "typescript") {
        const key = `${symbol.anchorLine}:${symbol.anchorColumn}`;
        if (anchored.has(key)) continue;
        anchored.add(key);
      }
      // A block above the declaration goes above its line. A token before the declaration on that
      // line (the end of a template, a second declaration) makes that place unsafe.
      if (above && !startsItsLine(symbol, lines)) {
        io.stdout(
          `  cannot place a stub for ${report.path}:${symbol.anchorLine} ${symbol.name}: ` +
            "another token precedes the declaration on its line\n",
        );
        continue;
      }
      const insertion = (above ? planTypeScript : planPython)(symbol, lines, style);
      if (insertion !== null) insertions.push(insertion);
    }
    planned += insertions.length;
    if (!options.apply) {
      for (const ins of insertions) {
        io.stdout(`  would document ${report.path}:${ins.lineIndex + 1} ${ins.symbol}\n`);
      }
      continue;
    }
    const result = applyInsertions(raw, insertions, (text) => spec.parses(report.path, text));
    if (result.ok) writeFileSync(file, result.text);
    io.stdout(`  ${result.ok ? "wrote" : "SKIPPED"} ${report.path}: ${result.message}\n`);
    if (result.ok) changed += 1;
  }
  const mode = options.apply ? "APPLIED" : "DRY RUN (pass --apply to write)";
  io.stdout(
    `${mode}: ${planned} stub(s) planned across ${reports.length} file(s); ${changed} file(s) modified\n`,
  );
  if (planned > 0 && !options.apply) {
    io.stdout("Every stub carries a TODO: marker, which `check` FAILS on -- fill them in.\n");
  }
  return 0;
}

/** The paths to gate: from `--paths-from`, from `--paths`, or undefined for the whole repository. */
function requestedPaths(root: string, options: DocsOptions): string[] | undefined {
  let raw = options.paths;
  if (options.pathsFrom !== undefined) {
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(readFileSync(options.pathsFrom));
    } catch {
      throw new Error(`cannot read the paths file ${basename(options.pathsFrom)} as UTF-8 text`);
    }
    raw = text
      .split(/\r\n|\r|\n/)
      .map((l) => l.trim())
      .filter((l) => l !== "")
      .map(unquoteGitPath);
  }
  return raw?.map((p) => relativeToRoot(root, p));
}

/** The text of a Python list of strings, as `sorted(...)` prints it: `['jsdoc', 'tsdoc']`. */
const pyList = (items: string[]): string =>
  `[${items
    .sort()
    .map((s) => `'${s}'`)
    .join(", ")}]`;

/** `check`: the gate. `scope` limits it to the given files (the ratchet of a pull request). */
async function runCheck(root: string, options: DocsOptions, io: Io): Promise<number> {
  const scope = requestedPaths(root, options);
  const { reports: all, provenance } = await analyseRepo(root, { constants: options.constants });
  // A scope of no path gates nothing. The whole repository is the audit, and a pull request that
  // changed no source file must not inherit the backlog of the repository.
  if (all.length === 0 && scope === undefined) throw new NothingToMeasure(provenance);
  const stats = summarise(all);
  const wanted = scope === undefined ? undefined : new Set(scope);
  // A deleted file is still a changed file, so a path with no report is skipped, not an error.
  const reports = wanted === undefined ? all : all.filter((r) => wanted.has(r.path));
  const failures: string[] = [];
  for (const report of reports) {
    if (!isParsed(report)) {
      // An unparsed file is unknown. A gate that passes what it could not read has the look of
      // enforcement and none of the substance.
      failures.push(`${report.path}: UNPARSED -- ${report.error}`);
      continue;
    }
    if (report.dialects.size > 1) {
      failures.push(`${report.path}: M5 mixed docstring dialects ${pyList([...report.dialects])}`);
    }
    for (const sym of report.symbols) {
      for (const issue of sym.issues) {
        if (issue.tier === "MUST") {
          failures.push(`${sym.file}:${sym.line} ${sym.name}: ${issue.rule} ${issue.detail}`);
        }
      }
    }
  }
  if (wanted === undefined) {
    io.stdout(`checked ${stats.filesScanned} file(s) via ${provenance}\n`);
  } else {
    io.stdout(
      `checked ${reports.length} changed source file(s) of ${stats.filesScanned} tracked (${provenance})\n`,
    );
    const known = new Set(all.map((r) => r.path));
    const missed = [...wanted].filter((p) => languageOf(p) !== "" && !known.has(p));
    if (missed.length > 0) {
      io.stdout(
        `note: ${missed.length} requested source path(s) were not measured (not tracked, excluded, ` +
          `deleted, or in a skipped folder): ${missed.slice(0, 10).join(", ")}${missed.length > 10 ? ", ..." : ""}\n`,
      );
    }
  }
  // The scope is the scope of the files that the gate read: all of them, or the changed files.
  const gated = summarise(reports);
  for (const line of scopeLines(gated)) io.stdout(`${line}\n`);
  if (failures.length === 0) {
    if (wanted === undefined) {
      io.stdout(
        `PASS -- ${stats.exportedDocumented}/${stats.exportedSymbols} exported symbols documented, 0 MUST issues${scopeSuffix(gated)}\n`,
      );
      if (stats.shouldIssues > 0) {
        io.stdout(`  (${stats.shouldIssues} SHOULD issue(s) reported, not gated)\n`);
      }
    } else {
      io.stdout(`PASS -- 0 MUST issue(s) in the changed files${scopeSuffix(gated)}\n`);
    }
    return 0;
  }
  io.stdout(`FAIL -- ${failures.length} MUST issue(s):\n`);
  for (const line of failures.slice(0, 100)) io.stdout(`  ${line}\n`);
  if (failures.length > 100) io.stdout(`  ... and ${failures.length - 100} more (TRUNCATED)\n`);
  return 1;
}

/** Runs `repo-tools docs` and returns the exit code. */
export async function run(argv: string[], io: Io): Promise<number> {
  if (wantsHelp(argv)) {
    io.stdout(DOCS_HELP);
    return 0;
  }
  let root: string | undefined;
  const stderr = (text: string): void => io.stderr(root ? maskRoot(text, root) : text);
  try {
    const options = parseDocsArgs(argv);
    root = resolve(options.root);
    if (!isDirectory(root)) throw new Error("the root <root> is not an existing directory");
    assertReadableLanguage(root);
    if (options.action === "scan") return await runScan(root, options, io);
    if (options.action === "stub") return await runStub(root, options, io);
    return await runCheck(root, options, io);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    stderr(`repo-tools docs: ${message}\n`);
    // A run that found nothing to measure, or that cannot read the repository, is a failed gate.
    // Every other error is a misuse.
    return error instanceof NothingToMeasure || error instanceof UnreadableRepoLanguage ? 1 : 2;
  }
}
