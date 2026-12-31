/**
 * The settings of `repo-tools api` (design section 18): the check of the `api` section of the
 * config file, the defaults and the merge. This module is the only place that holds a default.
 */
import { posix, win32 } from "node:path";

/** One documented package entry. */
export interface ApiEntry {
  /** The folder name of the entry below the Markdown folder. */
  id: string;
  /** The folder of the package, relative to the root. */
  packageDir: string;
  /** The package name in the import lines. Default: the name in the package.json of `packageDir`. */
  packageName?: string;
  /** The source file of the entry, relative to the root. */
  entryFile: string;
  /** The export subpath, for example `.` or `./node`. */
  subpath: string;
  /** The tsconfig file, relative to the root. Default: the nearest one above the entry file. */
  tsconfig?: string;
  /** The export names to leave out. */
  exclude: string[];
  /** The category rules of this entry. They replace the common rules. */
  categories?: Record<string, string>;
}

/** The settings of the `api` section of the config file. An absent key takes its default. */
export interface ApiSettings {
  /** The project name in the titles. */
  name?: string;
  /** The package name of the install lines. */
  packageName?: string;
  /** The repository address of the source links. */
  repository?: string;
  /** The ref of the source links when the root is not a git checkout. */
  defaultBranch?: string;
  /** The folder of the generated pages, relative to the root. */
  markdownOut?: string;
  /** The file of the API index, relative to the root. */
  apiIndexOut?: string;
  /** The folder of the hand-written content, relative to the root. */
  contentDir?: string;
  /** The folder for the HTML pages, relative to the root. `null`: write no HTML. */
  htmlOut?: string | null;
  /** The folder of the TypeScript package to load, relative to the root. */
  typescript?: string;
  /** True keeps the exports with an `@internal` tag. */
  includeInternal?: boolean;
  /** Export subpaths to leave out. */
  excludeSubpaths?: string[];
  /** Package names of the workspace and their source entry files. */
  workspacePaths?: Record<string, string>;
  /** A part of a source path, and the category of the files that hold it. The first match wins. */
  categories?: Record<string, string>;
  /** The documented entries. */
  entries?: ApiEntry[];
}

/** The settings with a default, after the merge. */
export type ApiConfig = ApiSettings &
  Required<
    Pick<
      ApiSettings,
      | "defaultBranch"
      | "markdownOut"
      | "apiIndexOut"
      | "contentDir"
      | "htmlOut"
      | "includeInternal"
      | "excludeSubpaths"
      | "workspacePaths"
      | "categories"
      | "entries"
    >
  >;

/** The default of each setting. */
export const API_DEFAULTS = Object.freeze({
  defaultBranch: "main",
  markdownOut: "docs/reference/exports",
  apiIndexOut: "docs/reference/API.md",
  contentDir: "docs/reference/content",
  htmlOut: null,
  includeInternal: false,
  /** The source file of the entry of a repository without an `entries` setting. */
  entryFile: "src/index.ts",
});

type Fail = (message: string) => Error;
type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Returns `value` when it is a relative path that stays below the root. */
export function checkApiPath(label: string, value: unknown, fail: Fail): string {
  if (typeof value !== "string" || value === "") throw fail(`'${label}' must be a non-empty path`);
  if (posix.isAbsolute(value) || win32.isAbsolute(value) || /^[A-Za-z]:/.test(value)) {
    throw fail(`'${label}' must be a path relative to the root`);
  }
  const path = posix.normalize(value.replaceAll("\\", "/")).replace(/(.)\/+$/, "$1");
  if (path === ".." || path.startsWith("../")) throw fail(`'${label}' must stay below the root`);
  return path;
}

function text(label: string, value: unknown, fail: Fail): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw fail(`'${label}' must be a non-empty string`);
  }
  return value;
}

function strings(label: string, value: unknown, fail: Fail): string[] {
  if (!Array.isArray(value)) throw fail(`'${label}' must be a list of strings`);
  return value.map((item) => text(label, item, fail));
}

function record(
  label: string,
  value: unknown,
  fail: Fail,
  check: (label: string, value: unknown, fail: Fail) => string,
): Record<string, string> {
  if (!isObject(value)) throw fail(`'${label}' must be an object of strings`);
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, check(`${label}.${key}`, item, fail)]),
  );
}

type Checker = (label: string, value: unknown, fail: Fail) => unknown;

function checkKeys(label: string, value: unknown, keys: Record<string, Checker>, fail: Fail): Json {
  if (!isObject(value)) throw fail(`'${label}' must be an object`);
  const out: Json = {};
  for (const [key, item] of Object.entries(value)) {
    const check = Object.hasOwn(keys, key) ? keys[key] : undefined;
    if (!check) throw fail(`unknown key '${label}.${key}'`);
    out[key] = check(`${label}.${key}`, item, fail);
  }
  return out;
}

const categories: Checker = (label, value, fail) => record(label, value, fail, text);

const ENTRY_KEYS: Record<string, Checker> = {
  id: (label, value, fail) => {
    const id = text(label, value, fail);
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(id)) {
      throw fail(`'${label}' must be a folder name of letters, digits, '.', '_' and '-'`);
    }
    return id;
  },
  packageDir: checkApiPath,
  packageName: text,
  entryFile: checkApiPath,
  subpath: text,
  tsconfig: checkApiPath,
  exclude: strings,
  categories,
};

function checkEntries(label: string, value: unknown, fail: Fail): ApiEntry[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw fail(`'${label}' must be a list with at least one entry`);
  }
  const ids = new Set<string>();
  return value.map((item, index) => {
    const at = `${label}[${index}]`;
    const entry = checkKeys(at, item, ENTRY_KEYS, fail) as Partial<ApiEntry>;
    if (!entry.id || !entry.entryFile) throw fail(`'${at}' needs the keys 'id' and 'entryFile'`);
    if (ids.has(entry.id.toLowerCase())) throw fail(`'${at}.id' repeats the id '${entry.id}'`);
    ids.add(entry.id.toLowerCase());
    return { packageDir: ".", subpath: ".", exclude: [], ...entry } as ApiEntry;
  });
}

const SECTION_KEYS: Record<keyof ApiSettings, Checker> = {
  name: text,
  packageName: text,
  repository: text,
  defaultBranch: text,
  markdownOut: checkApiPath,
  apiIndexOut: checkApiPath,
  contentDir: checkApiPath,
  htmlOut: (label, value, fail) => (value === null ? null : checkApiPath(label, value, fail)),
  typescript: checkApiPath,
  includeInternal: (label, value, fail) => {
    if (typeof value !== "boolean") throw fail(`'${label}' must be true or false`);
    return value;
  },
  excludeSubpaths: strings,
  workspacePaths: (label, value, fail) => record(label, value, fail, checkApiPath),
  categories,
  entries: checkEntries,
};

/** Checks the `api` section. Throws on an unknown key or a value of the wrong kind. */
export function checkApiSection(value: unknown, fail: Fail): ApiSettings {
  return checkKeys("api", value, SECTION_KEYS, fail) as ApiSettings;
}

/**
 * Merges the flags `cli`, the config file `file` and the defaults. `packageName` names the
 * package of the root: without an `entries` setting, `src/index.ts` is the one entry.
 */
export function mergeApiConfig(
  cli: ApiSettings,
  file: ApiSettings,
  packageName: string | undefined,
): ApiConfig {
  const { entryFile, ...defaults } = API_DEFAULTS;
  const id = (packageName ?? "api").replace(/^@[^/]*\//, "").replace(/[^A-Za-z0-9._-]+/g, "-");
  return {
    ...defaults,
    excludeSubpaths: [],
    workspacePaths: {},
    categories: {},
    entries: [{ id, packageDir: ".", entryFile, subpath: ".", exclude: [] }],
    ...file,
    ...cli,
  };
}
