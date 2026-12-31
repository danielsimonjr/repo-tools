/**
 * The config file `repo-tools.config.json` (design section 5) and the merge of the command-line
 * flags, the config file and the defaults. The file has a `depgraph` section, a `query` section
 * and a `clones` section (design section 5). `api/settings.ts` checks the `api` section.
 *
 * Precedence: a command-line flag, then the config file, then the default. Every path is POSIX or
 * native, relative to the project root; the loader rejects an absolute path, so a committed
 * config cannot hold a user path. An unknown key, a value of the wrong type and a config file
 * that is missing (when `--config` names it), unreadable or not valid JSON each throw an error.
 * An error text shows the root as `<root>`.
 */
import { existsSync, readFileSync } from "node:fs";
import { posix, resolve, win32 } from "node:path";
import { type ApiSettings, checkApiSection } from "./api/settings.ts";
import { DEFAULT_STABILITY_TAGS } from "./depgraph/api-surface.ts";
import { DEFAULT_DISPATCH_CALLS } from "./depgraph/duplicates.ts";
import { DEFAULT_EXCLUDE, TEST_DIR_NAMES } from "./depgraph/exclude.ts";
import { OUTPUT_SUBDIR } from "./depgraph/paths.ts";
import { DEFAULT_REGENERATE_COMMAND, VERIFICATION_MARKER } from "./depgraph/reporters/banner.ts";
import { DEFAULT_VENDOR_DIRS, LANGUAGE_IDS, type Language } from "./map/discovery.ts";
import { DEFAULT_HEADER_FOLDERS, DEFAULT_SOURCE_FOLDERS } from "./map/units.ts";

/** The name of the config file at the root. */
export const CONFIG_FILE = "repo-tools.config.json";

/** The `depgraph.apiSurface` settings: the per-export facts report (design section 5). */
export interface ApiSurfaceConfig {
  /** The report file, relative to the root. `null`: no report. */
  out: string | null;
  /** The entry file of the public surface, relative to the root. */
  entry: string;
  /** The whole-word JSDoc stability tags. The last tag in a block wins. */
  stabilityTags: string[];
}

/** The merged depgraph settings of one run. Every path is relative to the root. */
export interface DepgraphConfig {
  /** The source roots, or `"auto"`: `src/` if present, else each top-level TypeScript folder. */
  src: string[] | "auto";
  /** The test folders, relative to the root and, in monorepo mode, to each package folder. */
  tests: string[];
  /** The output folder. */
  out: string;
  /** The folder names that every walk skips. Replaces the default list. */
  exclude: string[];
  /** More folder names that every walk skips. Extends `exclude`. */
  alsoExclude: string[];
  /** An orphaned source file fails the run. */
  strictOrphans: boolean;
  /**
   * The calls that register a typed-dispatch constant (`export const X = call(...)`). Two files
   * that register the same name through these calls get the DISPATCH_VARIANT tag. An empty list
   * switches the tag off.
   */
  dispatchCalls: string[];
  /** The duplicate allowlist file. */
  duplicateAllowlist: string;
  /** The duplicate baseline file (read by the duplicate gate). */
  duplicateBaseline: string;
  /** The coverage policy file. */
  coveragePolicy: string;
  /** The command that the banner of each Markdown report names. */
  regenerateCommand: string;
  /** The first banner line of each Markdown report. `null` omits the line. */
  verificationMarker: string | null;
  /** The per-export facts report. */
  apiSurface: ApiSurfaceConfig;
  /** The repo-local extension modules, in load order. */
  extensions: string[];
  /** The file names of the reports that map does not write (for example a hand-written file). */
  skipReports: string[];
  /** The language to read the repository as. `null`: the language with the most files. */
  language: Language | null;
  /** More suffixes of C and C++ headers, with the dot. */
  headerSuffixes: string[];
  /** More suffixes of C and C++ source files, with the dot. */
  sourceSuffixes: string[];
  /** The names of the vendored C and C++ folders, which the census leaves out. `*`: any text. */
  vendorDirs: string[];
  /** The include folders of C and C++, in search order. Empty: read or detect them. */
  includeDirs: string[];
  /** The folders, after the root, that can hold a `compile_commands.json`. */
  buildDirs: string[];
  /** The C and C++ headers that the build makes. `*`: any text. */
  generatedHeaders: string[];
  /** The headers of other libraries that C and C++ files include with quotes. `*`: any text. */
  externalHeaders: string[];
  /** The names of the folders with public C and C++ headers. */
  headerFolders: string[];
  /** The names of the folders with the source files of these headers. */
  sourceFolders: string[];
}

/** The depgraph settings that one source (the command line or the config file) sets. */
export type DepgraphSettings = Partial<Omit<DepgraphConfig, "apiSurface">> & {
  apiSurface?: Partial<ApiSurfaceConfig>;
};

/** The default entry file of the per-export facts report. */
export const DEFAULT_API_ENTRY = "src/index.ts";

/**
 * The error text for an absolute path in a path flag or a config path (D10a ruling (b)). The
 * text names the flag or the key, never the value, so no user path goes to standard error.
 */
export const ABSOLUTE_PATH_TEXT = "holds an absolute path; pass a path relative to the root";

/** True when `path` is absolute on any operating system (`/x`, `C:\x`, `C:/x`, `\\host\x`). */
export function isAbsolutePath(path: string): boolean {
  return posix.isAbsolute(path) || win32.isAbsolute(path);
}

/** Returns the absolute form of the root-relative `path`. */
export function resolveUnderRoot(root: string, path: string): string {
  return resolve(root, path);
}

/** The kind of value that one config key holds. */
type KeyKind =
  | "path"
  | "path-or-null"
  | "paths"
  | "src"
  | "names"
  | "identifiers"
  | "suffixes"
  | "language"
  | "calls"
  | "boolean"
  | "string"
  | "string-or-null"
  | "count"
  | "fraction";

/** The keys of `depgraph` in the config file, and the kind of each value. */
const DEPGRAPH_KEYS: Readonly<Record<string, KeyKind>> = {
  src: "src",
  tests: "paths",
  out: "path",
  exclude: "names",
  alsoExclude: "names",
  strictOrphans: "boolean",
  dispatchCalls: "calls",
  duplicateAllowlist: "path",
  duplicateBaseline: "path",
  coveragePolicy: "path",
  regenerateCommand: "string",
  verificationMarker: "string-or-null",
  extensions: "paths",
  skipReports: "names",
  language: "language",
  headerSuffixes: "suffixes",
  sourceSuffixes: "suffixes",
  vendorDirs: "names",
  includeDirs: "paths",
  buildDirs: "paths",
  generatedHeaders: "names",
  externalHeaders: "names",
  headerFolders: "names",
  sourceFolders: "names",
};

/** The keys of `depgraph.apiSurface`, and the kind of each value. */
const API_SURFACE_KEYS: Readonly<Record<string, KeyKind>> = {
  out: "path-or-null",
  entry: "path",
  stabilityTags: "names",
};

/** A call name as written in source: identifiers joined by dots (`defineTyped`, `registry.define`). */
const CALL_NAME = /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/;

/** True for a plain JSON object (not `null`, not an array). */
function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Checks one config value against its kind and returns it. Throws on a wrong type, an empty
 * string, an empty list item or an absolute path. `fail` builds the error.
 */
function checkValue(
  key: string,
  kind: KeyKind,
  value: unknown,
  fail: (message: string) => Error,
): unknown {
  const text = (v: unknown, what: string): string => {
    if (typeof v !== "string" || v === "") throw fail(`'${key}' must be ${what}`);
    return v;
  };
  const relPath = (v: unknown, what: string): string => {
    const p = text(v, what);
    if (isAbsolutePath(p)) throw fail(`'${key}' ${ABSOLUTE_PATH_TEXT}`);
    return p;
  };
  const list = (v: unknown, item: (x: unknown) => string, what: string): string[] => {
    if (!Array.isArray(v)) throw fail(`'${key}' must be ${what}`);
    return v.map(item);
  };
  switch (kind) {
    case "path":
      return relPath(value, "a non-empty relative path");
    case "path-or-null":
      return value === null ? null : relPath(value, "a non-empty relative path or null");
    case "paths":
      return list(
        value,
        (x) => relPath(x, "a list of non-empty relative paths"),
        "a list of non-empty relative paths",
      );
    case "src":
      if (value === "auto") return value;
      return list(
        value,
        (x) => relPath(x, '"auto" or a list of non-empty relative paths'),
        '"auto" or a list of non-empty relative paths',
      );
    case "names":
      return list(
        value,
        (x) => text(x, "a list of non-empty strings"),
        "a list of non-empty strings",
      );
    case "identifiers":
      return list(
        value,
        (x) => {
          if (typeof x !== "string" || !/^[A-Za-z_$][\w$]*$/.test(x)) {
            throw fail(`'${key}' must be a list of macro names (letters, digits and underscores)`);
          }
          return x;
        },
        "a list of macro names",
      );
    case "suffixes":
      return list(
        value,
        (x) => {
          if (typeof x !== "string" || !/^\.[^./\\]+$/.test(x)) {
            throw fail(`'${key}' must be a list of file suffixes, each with one leading dot`);
          }
          return x;
        },
        "a list of file suffixes",
      );
    case "language":
      if (typeof value !== "string" || !(LANGUAGE_IDS as readonly string[]).includes(value)) {
        throw fail(`'${key}' must be one of: ${LANGUAGE_IDS.join(", ")}`);
      }
      return value;
    case "calls":
      return list(
        value,
        (x) => {
          if (typeof x !== "string" || !CALL_NAME.test(x)) {
            throw fail(`'${key}' must be a list of call names (identifiers joined by dots)`);
          }
          return x;
        },
        "a list of call names (identifiers joined by dots)",
      );
    case "boolean":
      if (typeof value !== "boolean") throw fail(`'${key}' must be true or false`);
      return value;
    case "string":
      return text(value, "a non-empty string");
    case "string-or-null":
      return value === null ? null : text(value, "a non-empty string or null");
    case "count":
      if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
        throw fail(`'${key}' must be a whole number of 1 or more`);
      }
      return value;
    case "fraction":
      if (typeof value !== "number" || !(value >= 0 && value <= 1)) {
        throw fail(`'${key}' must be a number from 0 to 1`);
      }
      return value;
  }
}

/** Checks the keys of `object` against `keys` and returns the checked values. */
function checkSection(
  prefix: string,
  object: Record<string, unknown>,
  keys: Readonly<Record<string, KeyKind>>,
  fail: (message: string) => Error,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(object)) {
    const kind = keys[name];
    if (kind === undefined) throw fail(`unknown key '${prefix}${name}'`);
    out[name] = checkValue(`${prefix}${name}`, kind, value, fail);
  }
  return out;
}

/** The settings of the `query` section of the config file (design section 5). */
export interface QuerySettings {
  /** The report folder, relative to the root. */
  out?: string;
  /** The packages that run on Node only: their `.` entry can use `node:` builtins. */
  nodeRuntimes?: string[];
  /** The states of a finished file in the table of `query order --status`. */
  doneStates?: string[];
}

/** The merged query settings of one run. */
export interface QueryConfig {
  /** The report folder, relative to the root. */
  out: string;
  /** The packages that run on Node only. */
  nodeRuntimes: string[];
  /** The states of a finished file. */
  doneStates: string[];
}

/** The settings of the `clones` section of the config file (design section 17.5). */
export interface ClonesSettings {
  /** The folders to read, relative to the root, or `"auto"` for the `src` area. */
  src?: string[] | "auto";
  /** The folder for the two JSON files, relative to the root. `null`: write no file. */
  out?: string | null;
  /** The smallest number of labels of a unit. */
  minNodes?: number;
  /** The labels in one shingle. */
  shingleLength?: number;
  /** The smallest Jaccard score of a near pair. */
  nearThreshold?: number;
  /** The smallest containment of a near pair. */
  containmentThreshold?: number;
  /** The smallest shingle count of the smaller unit, for the containment rule. */
  containmentMinShingles?: number;
  /** A shingle in more units than this number does not pick candidate pairs. */
  rareShingleLimit?: number;
  /** The rare shingles that a candidate pair must share. */
  minSharedShingles?: number;
  /** The most paths of files with a parse error that the summary lists. */
  parseErrorList?: number;
  /** True keeps the units of test code (design section 17.9). */
  includeTests?: boolean;
  /** True adds the report of public functions that no other place names (section 17.11). */
  unreferenced?: boolean;
  /** The largest file that the word search of the unreferenced report reads. */
  searchMaxBytes?: number;
  /** The names of macros that the reader of C and C++ blanks before the parse (design section 17.12). */
  macros?: string[];
}

/** The settings of the `ste` section of the config file: the word limits of `repo-tools ste`. */
export interface SteSettings {
  /** The most words of a procedural sentence. */
  maxProcedural?: number;
  /** The most words of a descriptive sentence. */
  maxDescriptive?: number;
}

/** The checked sections of one config file. An absent section is `{}`. */
export interface ConfigSections {
  depgraph: DepgraphSettings;
  query: QuerySettings;
  clones: ClonesSettings;
  ste: SteSettings;
  api: ApiSettings;
}

/** The names of the sections that the config file may hold. */
const CONFIG_SECTIONS: readonly string[] = ["depgraph", "map", "query", "clones", "ste", "api"];

/** The keys of `ste` in the config file, and the kind of each value. */
const STE_KEYS: Readonly<Record<string, KeyKind>> = {
  maxProcedural: "count",
  maxDescriptive: "count",
};

/** The keys of `query` in the config file, and the kind of each value. */
const QUERY_KEYS: Readonly<Record<string, KeyKind>> = {
  out: "path",
  nodeRuntimes: "names",
  doneStates: "names",
};

/** The keys of `clones` in the config file, and the kind of each value. */
const CLONES_KEYS: Readonly<Record<string, KeyKind>> = {
  src: "src",
  out: "path-or-null",
  minNodes: "count",
  shingleLength: "count",
  nearThreshold: "fraction",
  containmentThreshold: "fraction",
  containmentMinShingles: "count",
  rareShingleLimit: "count",
  minSharedShingles: "count",
  parseErrorList: "count",
  includeTests: "boolean",
  unreferenced: "boolean",
  searchMaxBytes: "count",
  macros: "identifiers",
};

/**
 * Checks one `clones` value that comes from a command-line flag and returns it. `label` names
 * the flag in the error text. Throws on a value of the wrong kind.
 */
export function checkClonesFlag(label: string, key: keyof ClonesSettings, value: unknown): unknown {
  return checkValue(label, CLONES_KEYS[key] as KeyKind, value, (message) => new Error(message));
}

/**
 * Checks one `map` value that comes from a command-line flag and returns it. `label` names the
 * flag in the error text. Throws on a value of the wrong kind.
 */
export function checkMapFlag(label: string, key: keyof DepgraphSettings, value: unknown): unknown {
  return checkValue(label, DEPGRAPH_KEYS[key] as KeyKind, value, (message) => new Error(message));
}

/**
 * Checks a parsed config file and returns the settings of each section. Throws on an unknown
 * key or an invalid value in any section. `label` names the file in the error text.
 */
export function parseConfigSections(parsed: unknown, label: string): ConfigSections {
  const fail = (message: string): Error => new Error(`config ${label}: ${message}`);
  if (!isObject(parsed)) throw fail("the file must hold a JSON object");
  for (const key of Object.keys(parsed)) {
    // `$schema` is a JSON Schema pointer. It is not a setting.
    if (key === "$schema") continue;
    if (!CONFIG_SECTIONS.includes(key)) {
      throw fail(`unknown key '${key}'`);
    }
  }
  // Design decision D8: `map` is the new name of the `depgraph` section. Both at once is
  // ambiguous, so the file is refused.
  if (parsed.map !== undefined && parsed.depgraph !== undefined) {
    throw fail("use the section 'map' or its old name 'depgraph', not both");
  }
  const sectionName = parsed.map !== undefined ? "map" : "depgraph";
  const sections: ConfigSections = { depgraph: {}, query: {}, clones: {}, ste: {}, api: {} };
  const section = parsed[sectionName];
  if (section !== undefined) {
    if (!isObject(section)) throw fail(`'${sectionName}' must be an object`);
    const { apiSurface, ...rest } = section;
    sections.depgraph = checkSection(
      `${sectionName}.`,
      rest,
      DEPGRAPH_KEYS,
      fail,
    ) as DepgraphSettings;
    if (apiSurface !== undefined) {
      if (!isObject(apiSurface)) throw fail(`'${sectionName}.apiSurface' must be an object`);
      sections.depgraph.apiSurface = checkSection(
        `${sectionName}.apiSurface.`,
        apiSurface,
        API_SURFACE_KEYS,
        fail,
      ) as Partial<ApiSurfaceConfig>;
    }
  }
  const query = parsed.query;
  if (query !== undefined) {
    if (!isObject(query)) throw fail("'query' must be an object");
    sections.query = checkSection("query.", query, QUERY_KEYS, fail) as QuerySettings;
  }
  const clones = parsed.clones;
  if (clones !== undefined) {
    if (!isObject(clones)) throw fail("'clones' must be an object");
    sections.clones = checkSection("clones.", clones, CLONES_KEYS, fail) as ClonesSettings;
  }
  const ste = parsed.ste;
  if (ste !== undefined) {
    if (!isObject(ste)) throw fail("'ste' must be an object");
    sections.ste = checkSection("ste.", ste, STE_KEYS, fail) as SteSettings;
  }
  if (parsed.api !== undefined) sections.api = checkApiSection(parsed.api, fail);
  return sections;
}

/**
 * Checks a parsed config file and returns its depgraph settings. Throws on an unknown key or an
 * invalid value in any section. `label` names the file in the error text.
 */
export function parseConfig(parsed: unknown, label: string): DepgraphSettings {
  return parseConfigSections(parsed, label).depgraph;
}

/**
 * Loads the config file of `root`: the file `configPath` (relative to the root) when it is
 * given, else `repo-tools.config.json` at the root when it exists. Returns empty sections when
 * no file applies. Throws when a named file is missing, or when the file is unreadable, not
 * valid JSON or not valid config. The error text shows the root as `<root>`.
 */
export function loadConfigSections(root: string, configPath?: string): ConfigSections {
  if (configPath !== undefined && isAbsolutePath(configPath)) {
    throw new Error(`flag --config ${ABSOLUTE_PATH_TEXT}`);
  }
  const rel = configPath ?? CONFIG_FILE;
  const label = `<root>/${rel.replace(/\\/g, "/")}`;
  const path = resolveUnderRoot(root, rel);
  if (configPath === undefined && !existsSync(path))
    return { depgraph: {}, query: {}, clones: {}, ste: {}, api: {} };
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    throw new Error(`config ${label}: the file cannot be read`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(`config ${label}: the file is not valid JSON`);
  }
  return parseConfigSections(parsed, label);
}

/** Loads the config file of `root` (see `loadConfigSections`) and returns its depgraph settings. */
export function loadConfigFile(root: string, configPath?: string): DepgraphSettings {
  return loadConfigSections(root, configPath).depgraph;
}

/**
 * Merges the command-line query settings `cli` and the config file `file` with the defaults.
 * The report folder is `--out`, then `query.out`, then `depgraph.out`, then the default. The
 * Node runtimes are `--node-runtime`, then `query.nodeRuntimes`, then none.
 */
export function mergeQueryConfig(cli: QuerySettings, file: ConfigSections): QueryConfig {
  return {
    out: cli.out ?? file.query.out ?? file.depgraph.out ?? OUTPUT_SUBDIR,
    nodeRuntimes: cli.nodeRuntimes ?? file.query.nodeRuntimes ?? [],
    doneStates: cli.doneStates ?? file.query.doneStates ?? ["done"],
  };
}

/** The regenerate command that the `map` reports name by default (design decision D8). */
export const MAP_REGENERATE_COMMAND = "repo-tools map";

/**
 * The merged settings of `repo-tools map`: those of `mergeDepgraphConfig`, with two 2.0.0
 * defaults. The input files (the duplicate allowlist and baseline, the coverage policy) default
 * to `docs/architecture/`, never to the output folder (design decision D9). The banner names
 * `repo-tools map`.
 */
export function mergeMapConfig(cli: DepgraphSettings, file: DepgraphSettings): DepgraphConfig {
  const merged = mergeDepgraphConfig(cli, file);
  const inDocs = (name: string): string => `${OUTPUT_SUBDIR}/${name}`;
  return {
    ...merged,
    duplicateAllowlist:
      cli.duplicateAllowlist ?? file.duplicateAllowlist ?? inDocs("duplicate-allowlist.json"),
    duplicateBaseline:
      cli.duplicateBaseline ?? file.duplicateBaseline ?? inDocs("duplicate-baseline.json"),
    coveragePolicy: cli.coveragePolicy ?? file.coveragePolicy ?? inDocs("coverage-policy.json"),
    regenerateCommand: cli.regenerateCommand ?? file.regenerateCommand ?? MAP_REGENERATE_COMMAND,
  };
}

/**
 * Merges the command-line settings `cli`, the config-file settings `file` and the defaults, in
 * that order of precedence. The file defaults of the allowlist, the baseline and the coverage
 * policy are in the merged output folder.
 */
export function mergeDepgraphConfig(cli: DepgraphSettings, file: DepgraphSettings): DepgraphConfig {
  const out = cli.out ?? file.out ?? OUTPUT_SUBDIR;
  const inOut = (name: string): string => `${out.replace(/[\\/]+$/, "")}/${name}`;
  return {
    src: cli.src ?? file.src ?? "auto",
    tests: cli.tests ?? file.tests ?? [...TEST_DIR_NAMES],
    out,
    exclude: cli.exclude ?? file.exclude ?? [...DEFAULT_EXCLUDE],
    alsoExclude: cli.alsoExclude ?? file.alsoExclude ?? [],
    strictOrphans: cli.strictOrphans ?? file.strictOrphans ?? false,
    dispatchCalls: cli.dispatchCalls ?? file.dispatchCalls ?? [...DEFAULT_DISPATCH_CALLS],
    duplicateAllowlist:
      cli.duplicateAllowlist ?? file.duplicateAllowlist ?? inOut("duplicate-allowlist.json"),
    duplicateBaseline:
      cli.duplicateBaseline ?? file.duplicateBaseline ?? inOut("duplicate-baseline.json"),
    coveragePolicy: cli.coveragePolicy ?? file.coveragePolicy ?? inOut("coverage-policy.json"),
    regenerateCommand:
      cli.regenerateCommand ?? file.regenerateCommand ?? DEFAULT_REGENERATE_COMMAND,
    verificationMarker:
      cli.verificationMarker !== undefined
        ? cli.verificationMarker
        : file.verificationMarker !== undefined
          ? file.verificationMarker
          : VERIFICATION_MARKER,
    apiSurface: {
      out:
        cli.apiSurface?.out !== undefined
          ? cli.apiSurface.out
          : file.apiSurface?.out !== undefined
            ? file.apiSurface.out
            : null,
      entry: cli.apiSurface?.entry ?? file.apiSurface?.entry ?? DEFAULT_API_ENTRY,
      stabilityTags: cli.apiSurface?.stabilityTags ??
        file.apiSurface?.stabilityTags ?? [...DEFAULT_STABILITY_TAGS],
    },
    extensions: cli.extensions ?? file.extensions ?? [],
    skipReports: cli.skipReports ?? file.skipReports ?? [],
    language: cli.language ?? file.language ?? null,
    headerSuffixes: cli.headerSuffixes ?? file.headerSuffixes ?? [],
    sourceSuffixes: cli.sourceSuffixes ?? file.sourceSuffixes ?? [],
    vendorDirs: cli.vendorDirs ?? file.vendorDirs ?? [...DEFAULT_VENDOR_DIRS],
    includeDirs: cli.includeDirs ?? file.includeDirs ?? [],
    buildDirs: cli.buildDirs ?? file.buildDirs ?? [],
    generatedHeaders: cli.generatedHeaders ?? file.generatedHeaders ?? [],
    externalHeaders: cli.externalHeaders ?? file.externalHeaders ?? [],
    headerFolders: cli.headerFolders ?? file.headerFolders ?? [...DEFAULT_HEADER_FOLDERS],
    sourceFolders: cli.sourceFolders ?? file.sourceFolders ?? [...DEFAULT_SOURCE_FOLDERS],
  };
}
