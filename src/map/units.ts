/**
 * The units of a C or C++ repository (design section 14.7). A unit is a header with its source
 * file. The two files depend on each other in one direction only by an include line: the source
 * includes the header. The other direction is the pair: a user of the header needs the source to
 * link. The graph keeps the pair apart from the includes, because the two together are a cycle.
 */
import type { FolderNames } from "./discovery.ts";

/** The default names of the folders with public headers. */
export const DEFAULT_HEADER_FOLDERS: readonly string[] = ["include", "inc"];
/** The default names of the folders with the source files of these headers. */
export const DEFAULT_SOURCE_FOLDERS: readonly string[] = ["src", "source", "lib"];

/** A file of a unit. */
export interface UnitFile {
  path: string;
  /** True for a header, false for a source file. */
  header: boolean;
}

/** The folder names that pair `include/a.h` with `src/a.cpp`. */
export interface UnitFolders {
  headers: FolderNames;
  sources: FolderNames;
}

/** The path without its suffix: the name of the unit of a file that has no other folder. */
export function unitName(path: string): string {
  const dot = path.lastIndexOf(".");
  return dot > path.lastIndexOf("/") + 1 ? path.slice(0, dot) : path;
}

/** Joins the parts of a pair key. A path never holds the separator. */
const key = (base: readonly string[], rest: readonly string[]): string =>
  `${base.join("/")}\0${rest.join("/")}`;

/**
 * The keys of a header-only unit: the folder that holds `include`, and the path below `include`.
 * The first folder below `include` often has the name of the project, so one key omits it.
 */
function headerKeys(unit: string, names: FolderNames): string[] {
  const parts = unit.split("/");
  return parts.slice(0, -1).flatMap((part, i) => {
    if (!names.has(part)) return [];
    const [base, rest] = [parts.slice(0, i), parts.slice(i + 1)];
    return rest.length > 1 ? [key(base, rest), key(base, rest.slice(1))] : [key(base, rest)];
  });
}

/** The keys of a source-only unit: its `src` folder is next to `include`, or it lies there itself. */
function sourceKeys(unit: string, names: FolderNames): string[] {
  const parts = unit.split("/");
  const keys = [key(parts.slice(0, -1), parts.slice(-1))];
  parts.slice(0, -1).forEach((part, i) => {
    if (names.has(part)) keys.push(key(parts.slice(0, i), parts.slice(i + 1)));
  });
  return keys;
}

/**
 * The unit of each file. The files with one name in one folder are one unit. A header without a
 * source file in its folder and a source file without a header join over the `include` and `src`
 * folders, when each one has the other as its only partner.
 */
export function unitsOf(files: readonly UnitFile[], folders: UnitFolders): Map<string, string> {
  const units = new Map<string, { headers: number; sources: number }>();
  for (const { path, header } of files) {
    const unit = units.get(unitName(path)) ?? { headers: 0, sources: 0 };
    unit[header ? "headers" : "sources"]++;
    units.set(unitName(path), unit);
  }
  const byKey = new Map<string, Set<string>>();
  for (const [name, unit] of units) {
    if (unit.sources > 0) continue;
    for (const k of headerKeys(name, folders.headers)) {
      byKey.set(k, (byKey.get(k) ?? new Set()).add(name));
    }
  }
  const partners = new Map<string, string[]>();
  for (const [name, unit] of units) {
    if (unit.headers > 0) continue;
    const found = new Set(
      sourceKeys(name, folders.sources).flatMap((k) => [...(byKey.get(k) ?? [])]),
    );
    const [header] = found;
    if (found.size === 1 && header !== undefined) {
      partners.set(header, [...(partners.get(header) ?? []), name]);
    }
  }
  const joined = new Map<string, string>();
  for (const [header, sources] of partners) {
    if (sources.length === 1) joined.set(sources[0] as string, header);
  }
  return new Map(
    files.map(({ path }) => [path, joined.get(unitName(path)) ?? unitName(path)] as const),
  );
}

/** Each unit to the units that its files depend on, without itself. The files keep their order. */
export function unitEdges(
  files: Iterable<readonly [path: string, targets: Iterable<string>]>,
  unitOf: ReadonlyMap<string, string>,
): Map<string, Set<string>> {
  const edges = new Map<string, Set<string>>();
  for (const [path, targets] of files) {
    const unit = unitOf.get(path) ?? path;
    const mine = edges.get(unit) ?? new Set<string>();
    edges.set(unit, mine);
    for (const target of targets) {
      const other = unitOf.get(target) ?? target;
      if (other !== unit) mine.add(other);
    }
  }
  return edges;
}
