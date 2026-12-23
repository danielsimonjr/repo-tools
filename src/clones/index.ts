/**
 * `repo-tools clones` (design section 17): lists the functions of a repository and finds the
 * functions that copy each other. The command reads the source and writes files only when the
 * user names an output folder.
 */
import { join, resolve } from "node:path";
import {
  type ClonesSettings,
  type ConfigSections,
  checkClonesFlag,
  loadConfigSections,
  mergeDepgraphConfig,
} from "../config.ts";
import { maskRoot } from "../depgraph/paths.ts";
import { writeLf } from "../io.ts";
import type { Io } from "../io-types.ts";
import { isDirectory } from "../map/command.ts";
import { discover, type LanguageScans, languageScans, readSource } from "../map/discovery.ts";
import { loadGrammar, parserFor } from "../map/grammars.ts";
import { compareCodeUnits } from "../sort.ts";
import { detect } from "./detect.ts";
import { type CloneLanguage, LANGUAGES, languageNames } from "./languages.ts";
import { unreferenced } from "./references.ts";
import { clonesJson, inventoryJsonl, summaryText } from "./report.ts";
import { type ClonesConfig, mergeClonesConfig } from "./settings.ts";
import type { ReadOptions, Unit } from "./units.ts";

/** The help text of `repo-tools clones`. */
export const CLONES_HELP = `Usage: repo-tools clones [root] [--out=<dir>] [--config=<path>] [--src=<path>...]
                         [--min-nodes=<n>] [--shingle=<n>] [--near=<f>]
                         [--containment=<f>] [--containment-min=<n>]
                         [--rare=<n>] [--min-shared=<n>] [--list-errors=<n>]
                         [--include-tests] [--unreferenced] [--search-max-bytes=<n>]
                         [--macros=<name>,<name>...]

List the functions of a TypeScript, JavaScript, Rust, C or C++ repository and find the functions
that copy each other. The command only reads the repository. The result is a list
of candidates: read both bodies of a pair before you change anything.

A function is a unit when it has a name and its body has at least --min-nodes
labels. A label is one node of the body, with names, literals, types and comments
erased. Units with the same label sequence are an exact group. Two units whose
shingles (runs of --shingle labels) overlap enough are a near pair.

  --out=<dir>           Write inventory.jsonl and clones.json to this folder.
                        Without it the command writes no file.
  --config=<path>       The config file. The default is repo-tools.config.json at
                        the root. The settings are in its "clones" section.
  --src=<path>...       The folders to read. The word "auto" (the default) reads
                        the files of the src area, and for Rust the src folder of
                        each crate (each Cargo.toml). The flag takes every argument
                        up to the next flag. A file extension picks the language.
                        The census of C and C++ leaves vendored folders out.
  --min-nodes=<n>       The smallest number of labels of a unit. Default 50.
  --shingle=<n>         The labels in one shingle. Default 6.
  --near=<f>            The smallest Jaccard score of a near pair. Default 0.6.
  --containment=<f>     The smallest containment of a near pair. Default 0.9.
  --containment-min=<n> The smallest shingle count of the smaller unit for the
                        containment rule. Default 20.
  --rare=<n>            A shingle in more units than this does not pick candidate
                        pairs. Default 60.
  --min-shared=<n>      The rare shingles that a candidate pair must share.
                        Default 3.
  --list-errors=<n>     The most paths of files with a parse error that the
                        summary lists. Default 20.
  --include-tests       Keep the units of test code (Rust #[test] and #[cfg(test)],
                        tests/ and benches/ files, the test files and folders of
                        C and C++). The default leaves them out.
  --unreferenced        Add the report of public functions whose name occurs once
                        in the repository (a list of candidates, not a proof).
  --search-max-bytes=<n> The largest file, in bytes, that the report reads.
                        Default 4194304.
  --macros=<names>      The names of macros that the C and C++ reader blanks before
                        the parse, separated by commas (an export macro, a CUDA
                        qualifier). The default holds the CUDA qualifiers. A list
                        replaces the default.
  --root=<path>         The root. The default is the current folder.
  --help, -h            Show this help.

A flag overrides the config file, and the config file overrides the default.

Exit codes: 0 when the run finished. 1 when the root holds no source file to read.
2 on a usage error, a bad config file or a root that is not a folder.
`;

/** The run finds no source file to read. The run fails. The result is not clean. */
class NothingToRead extends Error {}

/** The flags whose value is a list of names, separated by commas. */
const LIST_FLAGS = new Set<keyof ClonesSettings>(["macros"]);

/** The flags that take one value, and the setting that each one sets. */
const VALUE_FLAGS: Readonly<Record<string, keyof ClonesSettings>> = {
  "--out": "out",
  "--min-nodes": "minNodes",
  "--shingle": "shingleLength",
  "--near": "nearThreshold",
  "--containment": "containmentThreshold",
  "--containment-min": "containmentMinShingles",
  "--rare": "rareShingleLimit",
  "--min-shared": "minSharedShingles",
  "--list-errors": "parseErrorList",
  "--search-max-bytes": "searchMaxBytes",
  "--macros": "macros",
};

/** The flags that take no value, and the setting that each one turns on. */
const SWITCH_FLAGS: Readonly<Record<string, keyof ClonesSettings>> = {
  "--include-tests": "includeTests",
  "--unreferenced": "unreferenced",
};

/** The settings that hold a whole number or a fraction: the flag text must be a plain number. */
const NUMERIC = new Set<keyof ClonesSettings>([
  "minNodes",
  "shingleLength",
  "nearThreshold",
  "containmentThreshold",
  "containmentMinShingles",
  "rareShingleLimit",
  "minSharedShingles",
  "parseErrorList",
  "searchMaxBytes",
]);

/** The parsed arguments. */
interface Options {
  root: string;
  config: string | undefined;
  settings: ClonesSettings;
}

/** Reads the arguments. A strict parser: an unknown flag, a missing value or a repeat throws. */
function parseArgs(argv: readonly string[]): Options {
  const options: Options = { root: ".", config: undefined, settings: {} };
  const seen = new Set<string>();
  let rootSet = false;
  const setRoot = (value: string): void => {
    if (rootSet)
      throw new Error("the root is set twice (use --root=<path> or one positional path)");
    rootSet = true;
    options.root = value;
  };
  const once = (flag: string): void => {
    if (seen.has(flag)) throw new Error(`flag ${flag} is set twice`);
    seen.add(flag);
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] ?? "";
    if (!arg.startsWith("-")) {
      setRoot(arg);
      continue;
    }
    const eq = arg.indexOf("=");
    const name = eq === -1 ? arg : arg.slice(0, eq);
    if (name === "--src") {
      once(name);
      const paths: string[] = [];
      if (eq !== -1) paths.push(arg.slice(eq + 1));
      else
        while (i + 1 < argv.length && !(argv[i + 1] ?? "").startsWith("-")) {
          paths.push(argv[++i] ?? "");
        }
      if (paths.length === 0 || paths.some((p) => p === "")) {
        throw new Error("flag --src needs a value: --src=<path>");
      }
      const only = paths.length === 1 ? paths[0] : undefined;
      options.settings.src = checkClonesFlag(
        name,
        "src",
        only === "auto" ? "auto" : paths,
      ) as ClonesSettings["src"];
      continue;
    }
    if (Object.hasOwn(SWITCH_FLAGS, name)) {
      once(name);
      const key = SWITCH_FLAGS[name] as keyof ClonesSettings;
      const text = eq === -1 ? "true" : arg.slice(eq + 1);
      if (text !== "true" && text !== "false") {
        throw new Error(`flag ${name} takes no value, or true or false: ${name}=true`);
      }
      Object.assign(options.settings, { [key]: checkClonesFlag(name, key, text === "true") });
      continue;
    }
    if (name !== "--root" && name !== "--config" && !Object.hasOwn(VALUE_FLAGS, name)) {
      throw new Error(`unknown flag '${name}' (see repo-tools clones --help)`);
    }
    once(name);
    let value = eq === -1 ? undefined : arg.slice(eq + 1);
    if (eq === -1 && i + 1 < argv.length && !(argv[i + 1] ?? "").startsWith("-")) {
      value = argv[++i];
    }
    if (value === undefined || value === "") {
      throw new Error(`flag ${name} needs a value: ${name}=<value>`);
    }
    if (name === "--root") setRoot(value);
    else if (name === "--config") options.config = value;
    else {
      const key = VALUE_FLAGS[name] as keyof ClonesSettings;
      // Number("") and Number("0x10") would pass as numbers, so the text must look like a number.
      const raw: unknown = LIST_FLAGS.has(key)
        ? value.split(",")
        : NUMERIC.has(key)
          ? /^\d+(\.\d+)?$/.test(value)
            ? Number(value)
            : NaN
          : value;
      Object.assign(options.settings, { [key]: checkClonesFlag(name, key, raw) });
    }
  }
  return options;
}

/** A folder from `--src` or the config file as a POSIX path without `./` or a trailing slash. */
function folderPrefix(path: string): string {
  const posix = path
    .replace(/\\/g, "/")
    .replace(/^(\.\/)+/, "")
    .replace(/\/+$/, "");
  return posix === "." ? "" : posix;
}

/** Compares two POSIX paths part by part in code-unit order, the order of the file census. */
function comparePaths(a: string, b: string): number {
  const x = a.split("/");
  const y = b.split("/");
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const c = compareCodeUnits(x[i] as string, y[i] as string);
    if (c !== 0) return c;
  }
  return x.length - y.length;
}

/** A file to read, and the reader that the census picked for it. */
interface Selected {
  file: string;
  language: CloneLanguage;
}

/**
 * The files to read, for each language of the table: the files that its `autoFiles` rule picks, or
 * the files below the listed folders. The census of a language picks the reader of its files.
 */
function selectFiles(root: string, src: ClonesConfig["src"], scans: LanguageScans): Selected[] {
  const folders = src === "auto" ? [] : src.map(folderPrefix);
  const selected: Selected[] = [];
  for (const language of Object.values(LANGUAGES)) {
    const found = discover(root, language.census, undefined, scans).filter(
      (f) => !language.skips(f.path),
    );
    const paths =
      src === "auto"
        ? language.autoFiles(root, found)
        : found
            .filter((f) =>
              folders.some((d) => d === "" || f.path === d || f.path.startsWith(`${d}/`)),
            )
            .map((f) => f.path);
    selected.push(...paths.map((file) => ({ file, language })));
  }
  return selected.sort((a, b) => comparePaths(a.file, b.file));
}

/** What the read of the files gives: the units, the files with a parse error and the declaration sites. */
interface Read {
  units: Unit[];
  parseErrorFiles: string[];
  /** For each name, the places that declare a function and define nothing. */
  declared: Map<string, number>;
  /** For each declaration key, true when every declaration of the key can be reached from outside. */
  open: Map<string, boolean>;
}

/** Reads and parses every file and returns the units and the files with parse errors. */
async function readUnits(
  root: string,
  files: readonly Selected[],
  minNodes: number,
  options: ReadOptions,
): Promise<Read> {
  const units: Unit[] = [];
  const parseErrorFiles: string[] = [];
  const declared = new Map<string, number>();
  const open = new Map<string, boolean>();
  const testFiles = new Set<string>();
  for (const { file, language } of files) {
    const source = readSource(join(root, file)).replace(/^\uFEFF/, "");
    const grammar = language.grammar(file);
    await loadGrammar(grammar);
    // The grammar cannot read some valid text; the rewrite keeps the length, so positions hold.
    const tree = parserFor(grammar).parse(language.prepare(source, options));
    if (!tree) {
      parseErrorFiles.push(file);
      continue;
    }
    try {
      if (tree.rootNode.hasError) parseErrorFiles.push(file);
      units.push(...language.units(tree.rootNode, source, file, minNodes, options));
      for (const named of language.testFiles?.(tree.rootNode, file) ?? []) testFiles.add(named);
      for (const { name, member } of language.declared?.(tree.rootNode) ?? []) {
        declared.set(name, (declared.get(name) ?? 0) + 1);
        if (member) open.set(member.key, (open.get(member.key) ?? true) && member.open);
      }
    } finally {
      tree.delete();
    }
  }
  for (const unit of units) {
    if (testFiles.has(unit.file)) unit.test = true;
    // A function defined out of line is on the public surface when its declaration is.
    if (unit.memberKey !== undefined) unit.exported = open.get(unit.memberKey) === true;
  }
  return { units, parseErrorFiles, declared, open };
}

/** Runs the command for a root and the merged settings; returns the exit code. */
async function execute(
  root: string,
  config: ClonesConfig,
  sections: ConfigSections,
  io: Io,
): Promise<number> {
  // The census settings of `map` (the suffixes, the vendored folders and the test folders) apply here too.
  const census = mergeDepgraphConfig({}, sections.depgraph);
  const scans = languageScans(census);
  const files = selectFiles(root, config.src, scans);
  if (files.length === 0) {
    throw new NothingToRead(
      config.src === "auto"
        ? `no ${languageNames()} file in the src area (set clones.src or pass --src=<path>)`
        : `no ${languageNames()} file below the listed folders`,
    );
  }
  const options: ReadOptions = { macros: config.macros, testFolders: census.tests };
  const read = await readUnits(root, files, config.minNodes, options);
  const { parseErrorFiles } = read;
  // The ids of the units are the indexes in the list that the run keeps.
  const units = config.includeTests ? read.units : read.units.filter((u) => !u.test);
  const testLeftOut = read.units.length - units.length;
  const detection = detect(units, config);
  const missing = config.unreferenced
    ? unreferenced(
        root,
        units,
        config.searchMaxBytes,
        config.out === null ? null : folderPrefix(config.out),
        read.declared,
      )
    : undefined;
  // A reader that tracks the error nodes of a function sets `parseError` on each unit.
  const tracked = units.some((u) => u.parseError !== undefined);
  const stats = {
    files: files.length,
    parseErrorFiles,
    testLeftOut,
    errorUnits: tracked ? units.filter((u) => u.parseError).length : undefined,
  };
  io.stdout(summaryText(config, stats, units, detection, missing));
  if (config.out !== null) {
    const out = resolve(root, config.out);
    try {
      writeLf(join(out, "inventory.jsonl"), inventoryJsonl(units));
      writeLf(join(out, "clones.json"), clonesJson(config, detection, missing?.candidates));
    } catch {
      throw new Error(`cannot write the output folder '${config.out}'`);
    }
    const shown = config.out.replace(/\\/g, "/").replace(/\/+$/, "");
    io.stdout(`wrote ${shown}/inventory.jsonl\nwrote ${shown}/clones.json\n`);
  }
  return 0;
}

/** Runs `repo-tools clones` and returns the exit code. */
export async function run(argv: string[], io: Io): Promise<number> {
  let root: string | undefined;
  const stderr = (text: string): void => io.stderr(root ? maskRoot(text, root) : text);
  try {
    const options = parseArgs(argv);
    root = resolve(options.root);
    if (!isDirectory(root)) throw new Error("the root <root> is not an existing directory");
    const sections = loadConfigSections(root, options.config);
    return await execute(root, mergeClonesConfig(options.settings, sections.clones), sections, io);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    stderr(`repo-tools clones: ${message}\n`);
    return error instanceof NothingToRead ? 1 : 2;
  }
}
