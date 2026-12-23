/**
 * The includes of C and C++ to files of the repository (design section 14.7): the include folders,
 * and the outcome of each include line.
 *
 * The include folders come from the config, else from a `compile_commands.json`, else from the
 * includes themselves. The report names the source, because the graph depends on it.
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import { isAbsolute, join, posix, relative, resolve } from "node:path";
import { pyDirname, pyJoin, pyNormpath } from "../py.ts";
import { compareCodeUnits } from "../sort.ts";
import type { CppInclude } from "./cpp.ts";
import { CPP_STANDARD_HEADERS } from "./cpp-stdlib.ts";
import { type FolderNames, folderNames } from "./discovery.ts";
import type { IncludeDirSource, IncludeOutcome, IncludeReport } from "./schema.ts";

/** The compilation database that CMake, Ninja, Bear and others write. */
const COMPILE_COMMANDS = "compile_commands.json";
/** The suffix of the template of a generated file (`configure_file`, `autoheader`). */
const TEMPLATE_SUFFIX = ".in";

/** The settings of the includes (the config keys `map.<name>`). */
export interface IncludeSettings {
  /** The include folders in search order. Empty: look for them. */
  includeDirs?: readonly string[];
  /** The folders that can hold a `compile_commands.json`, after the root. */
  buildDirs?: readonly string[];
  /** The headers that the build makes. `*` stands for any text. */
  generatedHeaders?: readonly string[];
  /** The headers of other libraries that the source includes with quotes. `*`: any text. */
  externalHeaders?: readonly string[];
}

/** One include with its outcome. */
export interface ResolvedInclude {
  include: CppInclude;
  outcome: IncludeOutcome;
  /** The root-relative file of an `internal` or `outsideCensus` include. */
  target?: string;
}

/** The includes of each file, in file order. */
type IncludesByFile = ReadonlyMap<string, readonly CppInclude[]>;

/** `dir/path`, where `dir` is "" for the root. */
const under = (dir: string, path: string): string => pyNormpath(pyJoin(dir, path));

/** The include folders in the arguments of one compiler call. */
function includeArguments(args: readonly string[]): string[] {
  const dirs: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const match = /^(?:-I|\/I|-isystem|-iquote|[-/]external:I)(.*)$/.exec(args[i] as string);
    if (!match) continue;
    const dir = match[1] || args[++i];
    if (dir) dirs.push(dir);
  }
  return dirs;
}

/** The words of a shell command, without their quotes. */
const shellWords = (command: string): string[] =>
  (command.match(/(?:[^\s"']|"[^"]*"|'[^']*')+/g) ?? []).map((w) => w.replace(/["']/g, ""));

/** The most bytes of a response file that the reader takes. */
const RESPONSE_FILE_LIMIT = 1_000_000;

/** One entry of a compilation database. */
interface CommandEntry {
  directory?: string;
  command?: string;
  arguments?: string[];
  file?: string;
}

/** The include folders of a compilation database, and how many of its entries could be read. */
export interface CompileCommands {
  /** Root-relative, in the order of their first use. */
  dirs: string[];
  entries: number;
  /** The entries whose source file cannot be placed in the root, or whose response file is lost. */
  unusable: number;
}

/** True for a path of a build machine: a POSIX root or a drive letter. */
const isForeignAbsolute = (path: string): boolean => /^(?:[A-Za-z]:)?[\\/]/.test(path);

/**
 * Places the paths of one entry in the root. A path that lies in the root, as the machine reads it,
 * gives its root-relative form. A path of another machine gives it too when the entry can be mapped:
 * the longest end of its source file that exists in the root shows the folder of the project on
 * that machine, and a path below that folder moves with it.
 */
function placer(root: string, entry: CommandEntry): (path: string) => string | null {
  const base = resolve(root);
  const inside = (path: string): string | null => {
    // A drive path means nothing on a machine without drives: it is a path of the build machine.
    if (
      process.platform !== "win32" &&
      [path, entry.directory ?? ""].some((p) => /^[A-Za-z]:[\\/]/.test(p))
    ) {
      return null;
    }
    const rel = relative(base, resolve(base, entry.directory ?? "", path)).replaceAll("\\", "/");
    return rel === ".." || rel.startsWith("../") || isAbsolute(rel) ? null : rel;
  };
  const foreign = (path: string): string => {
    const text = path.replaceAll("\\", "/");
    return posix.normalize(
      isForeignAbsolute(text) ? text : `${(entry.directory ?? "").replaceAll("\\", "/")}/${text}`,
    );
  };
  let project: string | null | undefined;
  const projectOf = (): string | null => {
    if (project !== undefined || entry.file === undefined) return project ?? null;
    const file = foreign(entry.file);
    const parts = file.split("/");
    project = null;
    for (let i = 1; i < parts.length; i++) {
      if (existsSync(join(root, ...parts.slice(i)))) {
        project = parts.slice(0, i).join("/");
        break;
      }
    }
    return project;
  };
  return (path) => {
    const here = inside(path);
    if (here !== null) return here;
    const prefix = projectOf();
    const full = foreign(path);
    if (prefix === null || !(full === prefix || full.startsWith(`${prefix}/`))) return null;
    return posix.normalize(full.slice(prefix.length + 1) || ".").replace(/^\.$/, "");
  };
}

/** The words of a response file, or null when it cannot be read. */
function responseWords(
  root: string,
  place: (path: string) => string | null,
  name: string,
): string[] | null {
  const rel = place(name);
  if (rel === null) return null;
  try {
    const path = join(root, rel);
    if (statSync(path).size > RESPONSE_FILE_LIMIT) return null;
    return shellWords(readFileSync(path, "utf8").replace(/\s+/g, " "));
  } catch {
    return null;
  }
}

/**
 * The include folders of the first `compile_commands.json` in the root or in one of `buildDirs`:
 * root-relative, in the order of their first use. Null when no such file exists. Throws when the
 * file is not a compilation database.
 *
 * A response file (`@flags.rsp`) is read when it lies in the root. A folder of the build machine
 * maps into the root (`placer`). A folder that lies in neither place is a system folder or a folder
 * of another library, and it is left out. An entry whose source file cannot be placed in the root,
 * or whose response file cannot be read, is counted as unusable.
 */
export function compileCommandDirs(
  root: string,
  buildDirs: readonly string[],
): CompileCommands | null {
  const folder = ["", ...buildDirs].find((dir) => existsSync(join(root, dir, COMPILE_COMMANDS)));
  if (folder === undefined) return null;
  const shown = `<root>/${pyJoin(folder, COMPILE_COMMANDS)}`;
  let entries: unknown;
  try {
    entries = JSON.parse(readFileSync(join(root, folder, COMPILE_COMMANDS), "utf8"));
  } catch {
    throw new Error(`${shown} is not valid JSON`);
  }
  if (!Array.isArray(entries)) throw new Error(`${shown} does not hold a list of commands`);
  const dirs = new Set<string>();
  let unusable = 0;
  for (const entry of entries as CommandEntry[]) {
    const place = placer(root, entry);
    const words = Array.isArray(entry.arguments)
      ? entry.arguments
      : shellWords(entry.command ?? "");
    let lost = entry.file !== undefined && place(entry.file) === null;
    const args = words.flatMap((word) => {
      if (!word.startsWith("@") || word.length === 1) return [word];
      const found = responseWords(root, place, word.slice(1));
      lost ||= found === null;
      return found ?? [];
    });
    for (const dir of includeArguments(args)) {
      const rel = place(dir);
      if (rel !== null) dirs.add(rel);
    }
    if (lost) unusable++;
  }
  return { dirs: [...dirs], entries: entries.length, unusable };
}

/** Each basename to the repository files with that name. */
function byName(repository: Iterable<string>): Map<string, string[]> {
  const index = new Map<string, string[]>();
  for (const path of repository) {
    const name = path.slice(path.lastIndexOf("/") + 1);
    const list = index.get(name);
    if (list) list.push(path);
    else index.set(name, [path]);
  }
  return index;
}

/**
 * The include folders that the includes of the repository need. An include gives a folder when a
 * repository file has the path of the include at its end.
 *
 * - The root, and a folder with a conventional name (`src`, `include`), is an include folder when
 *   one include resolves in it.
 * - Another folder is an include folder when a quoted include resolves in that folder only. An
 *   include that several such folders can resolve proves none of them.
 *
 * A standard header proves nothing, and an angle include without a folder (`<event.h>`) does not
 * either: a system header can have the name of a repository file. A file below a hidden folder
 * proves nothing, because such a folder holds the state of a tool.
 */
export function detectIncludeDirs(
  includes: IncludesByFile,
  census: ReadonlySet<string>,
  repository: ReadonlySet<string>,
  conventional: FolderNames,
): string[] {
  const index = byName(repository);
  const uses = new Map<string, number>();
  const wanted = new Map<string, string[]>();
  const quoted = new Set<string>();
  for (const [file, list] of includes) {
    const folder = pyDirname(file);
    for (const { form, path } of list) {
      if (form === "macro" || path === "" || CPP_STANDARD_HEADERS.has(path)) continue;
      if (form === "angle" && !path.includes("/")) continue;
      if (form === "quote" && repository.has(under(folder, path))) continue;
      if (form === "quote") quoted.add(path);
      let dirs = wanted.get(path);
      if (!dirs) {
        const suffix = `/${path}`;
        const hits = (index.get(path.slice(path.lastIndexOf("/") + 1)) ?? []).filter(
          (p) => (p === path || p.endsWith(suffix)) && !/(?:^|\/)\./.test(p),
        );
        const own = hits.filter((p) => census.has(p));
        dirs = (own.length > 0 ? own : hits).map((p) => p.slice(0, -suffix.length));
        wanted.set(path, dirs);
      }
      for (const dir of dirs) uses.set(dir, (uses.get(dir) ?? 0) + 1);
    }
  }
  const isConventional = (dir: string): boolean =>
    dir === "" || conventional.has(dir.slice(dir.lastIndexOf("/") + 1));
  const chosen = new Set([...uses.keys()].filter(isConventional));
  for (const [path, dirs] of wanted) {
    if (dirs.length === 1 && quoted.has(path)) chosen.add(dirs[0] as string);
  }
  return [...chosen].sort(
    (a, b) => (uses.get(b) ?? 0) - (uses.get(a) ?? 0) || compareCodeUnits(a, b),
  );
}

/** The number of folders that `a` and `b` share from the root. */
function sharedDepth(a: string, b: string): number {
  const [x, y] = [a.split("/"), b.split("/")];
  let depth = 0;
  while (depth < x.length && depth < y.length && x[depth] === y[depth]) depth++;
  return depth;
}

/** A test of an include path against patterns. A pattern without `/` reads the file name only. */
function pathPatterns(patterns: readonly string[]): (path: string) => boolean {
  const names = folderNames(patterns.filter((p) => !p.includes("/")));
  const paths = folderNames(patterns.filter((p) => p.includes("/")));
  return (path) => names.has(path.slice(path.lastIndexOf("/") + 1)) || paths.has(path);
}

/**
 * Resolves each include of `includes`. `census` holds the files of the graph, and `repository`
 * every file of the repository.
 */
export function resolveIncludes(
  root: string,
  includes: IncludesByFile,
  census: ReadonlySet<string>,
  repository: ReadonlySet<string>,
  conventional: FolderNames,
  settings: IncludeSettings = {},
): { files: Map<string, ResolvedInclude[]>; report: IncludeReport; warnings: string[] } {
  const { includeDirs = [], buildDirs = [] } = settings;
  const fromConfig = includeDirs.map((dir) => under("", dir.replaceAll("\\", "/")));
  const commands = fromConfig.length > 0 ? null : compileCommandDirs(root, buildDirs);
  // A database that gives no folder in the root says nothing, so the includes give the folders.
  const fromCommands = commands !== null && commands.dirs.length > 0 ? commands.dirs : null;
  const dirSource: IncludeDirSource =
    fromConfig.length > 0 ? "config" : fromCommands ? "compile_commands" : "detected";
  const dirs = (
    dirSource === "detected"
      ? detectIncludeDirs(includes, census, repository, conventional)
      : (fromCommands ?? fromConfig)
  ).map((dir) => (dir === "." ? "" : dir));
  const isGenerated = pathPatterns(settings.generatedHeaders ?? []);
  const isExternal = pathPatterns(settings.externalHeaders ?? []);
  const templates = new Set(
    [...repository]
      .filter((p) => p.endsWith(TEMPLATE_SUFFIX))
      .map((p) => p.slice(p.lastIndexOf("/") + 1, -TEMPLATE_SUFFIX.length)),
  );
  const found = new Map<string, number>(dirs.map((dir) => [dir, 0]));
  const hitsOf = new Map<string, string[]>();
  /** The include folders that hold `path`, in search order. */
  const search = (path: string): string[] => {
    let hits = hitsOf.get(path);
    if (!hits) {
      hits = dirs.filter((dir) => repository.has(under(dir, path)));
      hitsOf.set(path, hits);
    }
    return hits;
  };
  const targetOf = ({ form, path }: CppInclude, file: string): string | null => {
    const folder = pyDirname(file);
    if (form === "quote" && repository.has(under(folder, path))) return under(folder, path);
    // Without a known search order, `<string.h>` is the standard header and not a repository file.
    if (dirSource === "detected" && CPP_STANDARD_HEADERS.has(path)) return null;
    let hits = search(path);
    // A detected list has no search order, so the include folder nearest to the file is first.
    if (dirSource === "detected" && hits.length > 1) {
      const depth = Math.max(...hits.map((dir) => sharedDepth(dir, folder)));
      hits = hits.filter((dir) => sharedDepth(dir, folder) === depth);
    }
    const [dir] = hits;
    if (dir === undefined) return null;
    found.set(dir, (found.get(dir) ?? 0) + 1);
    return under(dir, path);
  };
  const outcomeOf = ({ form, path }: CppInclude): IncludeOutcome => {
    if (CPP_STANDARD_HEADERS.has(path)) return "standard";
    const name = path.slice(path.lastIndexOf("/") + 1);
    if (isGenerated(path) || templates.has(name)) return "generated";
    return form === "angle" || isExternal(path) ? "external" : "broken";
  };

  const report: IncludeReport = {
    dirSource,
    includeDirs: [],
    counts: {
      internal: 0,
      outsideCensus: 0,
      standard: 0,
      external: 0,
      generated: 0,
      broken: 0,
      macro: 0,
    },
    broken: {},
    macros: {},
    generated: {},
    vendored: {},
  };
  const files = new Map<string, ResolvedInclude[]>();
  const push = (into: Record<string, string[]>, file: string, text: string): void => {
    const list = into[file] ?? [];
    list.push(text);
    into[file] = list;
  };
  for (const [file, list] of includes) {
    const resolved = list.map((include): ResolvedInclude => {
      if (include.form === "macro") return { include, outcome: "macro" };
      const target = targetOf(include, file);
      if (target === null) return { include, outcome: outcomeOf(include) };
      return { include, outcome: census.has(target) ? "internal" : "outsideCensus", target };
    });
    files.set(file, resolved);
    for (const { include, outcome } of resolved) {
      report.counts[outcome]++;
      if (outcome === "broken") push(report.broken, file, include.text);
      if (outcome === "macro") push(report.macros, file, include.text);
      if (outcome === "generated") {
        report.generated[include.path] = (report.generated[include.path] ?? 0) + 1;
      }
    }
  }
  report.includeDirs = dirs.map((dir) => ({ dir: dir || ".", includes: found.get(dir) ?? 0 }));
  const warnings: string[] = [];
  if (commands !== null && commands.unusable > 0) {
    warnings.push(
      `${COMPILE_COMMANDS}: ${commands.unusable} of ${commands.entries} entries are not usable: the source file ` +
        "is not in the root, or a response file cannot be read" +
        (fromCommands ? "." : "; the include folders are detected from the includes.") +
        " The config key map.includeDirs names the include folders.",
    );
  }
  return { files, report, warnings };
}
