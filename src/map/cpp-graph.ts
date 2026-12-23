/**
 * The graph of a C or C++ repository (design section 14.7): the reader, the include resolver and
 * the units, joined into the file nodes, the roots and the warnings.
 */
import { join } from "node:path";
import { compareCodeUnits } from "../sort.ts";
import { type CppModule, parseCpp } from "./cpp.ts";
import { type IncludeSettings, resolveIncludes } from "./cpp-includes.ts";
import {
  CPP_HEADER_SUFFIXES,
  candidateFiles,
  type DiscoveredFile,
  folderNames,
  languageScans,
  readSource,
  type ScanSettings,
  suffixOf,
} from "./discovery.ts";
import type { Dependency, FileNode, IncludeReport } from "./schema.ts";
import { DEFAULT_HEADER_FOLDERS, DEFAULT_SOURCE_FOLDERS, unitsOf } from "./units.ts";

/** The settings of a C or C++ graph (the config keys `map.<name>`). */
export interface CppSettings extends ScanSettings, IncludeSettings {
  /** The names of the folders with the public headers. */
  headerFolders?: readonly string[];
  /** The names of the folders with the source files of these headers. */
  sourceFolders?: readonly string[];
}

/** What the C and C++ part gives to the graph. */
export interface CppGraph {
  files: Map<string, FileNode>;
  roots: string[];
  warnings: string[];
  noRoots: string;
  /** Lines for the output of the run: the include folders and the counts. */
  notes: string[];
  includes: IncludeReport;
}

/** The most items that one warning names. The rest are counted. */
const WARNING_ITEMS = 5;

/** `items` with their counts, the most frequent first, up to `WARNING_ITEMS`. */
function topOf(items: readonly string[]): string {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(item, (counts.get(item) ?? 0) + 1);
  const sorted = [...counts].sort((a, b) => b[1] - a[1] || compareCodeUnits(a[0], b[0]));
  const shown = sorted
    .slice(0, WARNING_ITEMS)
    .map(([item, n]) => (n > 1 ? `${item} (${n})` : item));
  const rest = sorted.length - shown.length;
  return `${shown.join(", ")}${rest > 0 ? ` and ${rest} more` : ""}`;
}

/** The warnings of the includes that give no edge. */
function includeWarnings({ broken, macros }: IncludeReport): string[] {
  const warnings: string[] = [];
  const lost = Object.values(broken).flat();
  if (lost.length > 0) {
    warnings.push(
      `${lost.length} quoted include(s) in ${Object.keys(broken).length} file(s) resolve to no file: ` +
        `${topOf(lost)}. List a header that the build makes in map.generatedHeaders. List a header ` +
        "of another library in map.externalHeaders.",
    );
  }
  const unknown = Object.values(macros).flat();
  if (unknown.length > 0) {
    warnings.push(
      `${unknown.length} include(s) name a macro, so the graph has no edge for them: ${topOf(unknown)}.`,
    );
  }
  return warnings;
}

/** The words for the source of the include folders. */
const DIR_SOURCES: Readonly<Record<IncludeReport["dirSource"], string>> = {
  config: "map.includeDirs",
  compile_commands: "compile_commands.json",
  detected: "detected from the includes",
};

/** Each vendored folder that the census leaves out, and the number of its C and C++ files. */
function vendoredFolders(
  repository: ReadonlySet<string>,
  settings: CppSettings,
): Record<string, number> {
  const [suffixes, vendored] = languageScans(settings).cpp;
  const folders: Record<string, number> = {};
  for (const path of [...repository].sort(compareCodeUnits)) {
    if (!suffixes.has(suffixOf(path))) continue;
    const parts = path.split("/").slice(0, -1);
    const at = parts.findIndex((part) => vendored.has(part));
    if (at === -1) continue;
    const folder = parts.slice(0, at + 1).join("/");
    folders[folder] = (folders[folder] ?? 0) + 1;
  }
  return folders;
}

/** The lines that a run prints about its includes. */
function includeNotes({ dirSource, includeDirs, counts, vendored }: IncludeReport): string[] {
  const dirs = includeDirs.map(({ dir, includes }) => `${dir} (${includes})`).join(", ");
  return [
    `Include folders (${DIR_SOURCES[dirSource]}), with the includes that each one resolves: ${dirs || "none"}`,
    `Includes: ${counts.internal} in the census, ${counts.outsideCensus} in other files of the ` +
      `repository, ${counts.standard} standard, ${counts.external} external, ${counts.generated} ` +
      `generated, ${counts.broken} broken, ${counts.macro} of a macro`,
    ...Object.entries(vendored).map(
      ([folder, n]) => `Vendored folder outside the census: ${folder} (${n} files)`,
    ),
  ];
}

/** Reads the files `found` below `root` and joins them into a graph. */
export function cppGraph(
  root: string,
  found: readonly DiscoveredFile[],
  settings: CppSettings = {},
): CppGraph {
  const headerSuffixes = new Set([...CPP_HEADER_SUFFIXES, ...(settings.headerSuffixes ?? [])]);
  const headerFolders = settings.headerFolders ?? DEFAULT_HEADER_FOLDERS;
  const sourceFolders = settings.sourceFolders ?? DEFAULT_SOURCE_FOLDERS;
  const publicFolders = folderNames(headerFolders);
  const isHeader = (path: string): boolean => headerSuffixes.has(suffixOf(path));

  const modules = new Map<string, CppModule>();
  for (const { path } of found) {
    const text = readSource(join(root, path)).replace(/\r\n?/g, "\n");
    modules.set(path, parseCpp(text, isHeader(path)));
  }
  const census = new Set(modules.keys());
  const repository = new Set([
    ...census,
    ...candidateFiles(root, null).map((parts) => parts.join("/")),
  ]);
  const {
    files: resolved,
    report,
    warnings: dirWarnings,
  } = resolveIncludes(
    root,
    new Map([...modules].map(([path, mod]) => [path, mod.includes])),
    census,
    repository,
    folderNames([...headerFolders, ...sourceFolders]),
    settings,
  );
  const unitOf = unitsOf(
    found.map(({ path }) => ({ path, header: isHeader(path) })),
    { headers: publicFolders, sources: folderNames(sourceFolders) },
  );
  const sourcesOf = new Map<string, string[]>();
  for (const { path } of found) {
    if (isHeader(path)) continue;
    const unit = unitOf.get(path) as string;
    sourcesOf.set(unit, [...(sourcesOf.get(unit) ?? []), path]);
  }

  const files = new Map<string, FileNode>();
  const roots: string[] = [];
  for (const { path, area, disposition, loc } of found) {
    const mod = modules.get(path) as CppModule;
    const header = isHeader(path);
    const internal = new Map<string, Dependency>();
    const standard = new Set<string>();
    const external = new Set<string>();
    const broken: string[] = [];
    for (const { include, outcome, target } of resolved.get(path) ?? []) {
      if (outcome === "internal" && target !== undefined) {
        const specifier = include.path;
        internal.set(target, { file: target, imports: [], typeOnly: false, specifier });
      } else if (outcome === "standard") standard.add(include.path);
      else if (outcome === "external" || outcome === "outsideCensus") external.add(include.path);
      else if (outcome === "broken") broken.push(include.text);
    }
    const unit = unitOf.get(path) as string;
    const [externalList, standardList] = [external, standard].map((names) =>
      [...names].sort(compareCodeUnits),
    ) as [string[], string[]];
    files.set(path, {
      path,
      area,
      disposition,
      loc,
      exports: mod.exports,
      internal: [...internal.values()],
      external: externalList,
      nodeBuiltins: standardList,
      broken,
      aliases: [],
      exportKinds: mod.exportKinds,
      unit,
      header,
      pairs: header ? (sourcesOf.get(unit) ?? []) : [],
      definitions: mod.definitions,
      hasMain: mod.hasMain,
    });
    // The build compiles each source file, and a public header has its users outside the repository.
    const isPublic = path
      .split("/")
      .slice(0, -1)
      .some((part) => publicFolders.has(part));
    if (area === "src" && (!header || isPublic)) roots.push(path);
  }
  const includes = {
    ...report,
    vendored: vendoredFolders(repository, settings),
  };
  return {
    files,
    roots,
    warnings: [...dirWarnings, ...includeWarnings(includes)],
    noRoots:
      "no entry root: the src area has no source file and no header in a public folder " +
      `(${headerFolders.join(", ")}). Each header shows as test-only or as an orphan.`,
    notes: includeNotes(includes),
    includes,
  };
}
