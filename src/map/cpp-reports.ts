/**
 * The parts of the reports that C and C++ need (design section 14.7): the counts of the includes
 * and the units, the unused exports, the duplicate definitions, and the Markdown section.
 *
 * An include names a file and no symbol. So the use of a name comes from the text of the code, and
 * the unit, not the file, is the module that owns a name.
 */
import { join } from "node:path";
import { shortestCycleThrough } from "../depgraph/cycles.ts";
import type { CyclicComponent } from "../depgraph/types.ts";
import { compareCodeUnits, sortCodeUnits } from "../sort.ts";
import { maskCpp } from "./cpp.ts";
import { stronglyConnectedComponents } from "./cycles.ts";
import { readSource } from "./discovery.ts";
import type { FileNode, IncludeReport, RepoGraph } from "./schema.ts";
import { unitEdges } from "./units.ts";

/** The include edges of a graph between its units, in code-unit order. */
function unitGraph(graph: RepoGraph): Map<string, string[]> {
  const nodes = [...graph.files.values()];
  const edges = unitEdges(
    nodes.map((n) => [n.path, n.internal.map((d) => d.file)] as const),
    new Map(nodes.map((n) => [n.path, n.unit ?? n.path] as const)),
  );
  return new Map(
    sortCodeUnits([...edges.keys()]).map((unit) => [
      unit,
      sortCodeUnits([...(edges.get(unit) ?? [])]),
    ]),
  );
}

/**
 * The cyclic components of the units, the largest first, each with one shortest cycle. The simple
 * cycles are not listed: a component of 170 units has more of them than a run can count.
 */
export function unitComponents(graph: RepoGraph): CyclicComponent[] {
  const edges = unitGraph(graph);
  return stronglyConnectedComponents(edges)
    .map((members) => ({
      members,
      cycle: shortestCycleThrough(edges, members, members[0] as string),
    }))
    .sort(
      (a, b) =>
        b.members.length - a.members.length ||
        compareCodeUnits(a.members[0] as string, b.members[0] as string),
    );
}

/** The statistics that only a C or C++ graph has. */
export function cppStatistics(graph: RepoGraph, includes: IncludeReport): Record<string, number> {
  const edges = unitGraph(graph);
  const components = stronglyConnectedComponents(edges);
  return {
    units: edges.size,
    unitEdges: [...edges.values()].reduce((sum, targets) => sum + targets.length, 0),
    unitCyclicComponents: components.length,
    largestUnitCycle: Math.max(0, ...components.map((c) => c.length)),
    brokenIncludes: includes.counts.broken,
    generatedIncludes: includes.counts.generated,
    macroIncludes: includes.counts.macro,
  };
}

/** The unused exports by file: unreferenced anywhere, referenced in the unit, and not classified. */
export type UnusedBuckets = [
  Record<string, string[]>,
  Record<string, string[]>,
  Record<string, string[]>,
];

const unusedCache = new WeakMap<RepoGraph, UnusedBuckets>();

/**
 * The names that a file gives to other files, for the unused analysis: every export of a header,
 * and each function of a source file that no header declares. Another file cannot use a type of a
 * source file.
 */
function contractOf(node: FileNode, declared: ReadonlySet<string>): string[] {
  if (node.header) return node.exports;
  return node.exports.filter((name) => {
    return node.exportKinds?.[name] === "function" && !declared.has(name);
  });
}

/**
 * The exports of the `src` area that no other unit names in its code. Comments and literals do not
 * count. The declaration and the definition of a name are no use, so a function that only its
 * header and its source file name is unreferenced.
 */
export function unusedCppExports(graph: RepoGraph): UnusedBuckets {
  const cached = unusedCache.get(graph);
  if (cached) return cached;
  const nodes = [...graph.files.values()].sort((a, b) => compareCodeUnits(a.path, b.path));
  const declared = new Set(nodes.filter((n) => n.header).flatMap((n) => n.exports));
  const contracts = new Map<string, string[]>();
  for (const node of nodes) {
    if (node.area === "src") contracts.set(node.path, contractOf(node, declared));
  }
  const names = new Set([...contracts.values()].flat());
  /** Each name to the units that name it, with the number of times. */
  const uses = new Map<string, Map<string, number>>();
  const count = (name: string, unit: string, by: number): void => {
    const units = uses.get(name) ?? new Map<string, number>();
    units.set(unit, (units.get(unit) ?? 0) + by);
    uses.set(name, units);
  };
  const buckets: UnusedBuckets = [{}, {}, {}];
  if (graph.rootPath === null) {
    for (const [path, list] of contracts)
      if (list.length > 0) buckets[2][path] = sortCodeUnits(list);
    return buckets;
  }
  for (const node of nodes) {
    const unit = node.unit ?? node.path;
    const text = readSource(join(graph.rootPath, node.path)).replace(/\r\n?/g, "\n");
    for (const [word] of maskCpp(text).matchAll(/[A-Za-z_]\w*/g)) {
      if (names.has(word)) count(word, unit, 1);
    }
    for (const name of node.exports) if (names.has(name)) count(name, unit, -1);
  }
  for (const [path, list] of contracts) {
    const unit = graph.files.get(path)?.unit ?? path;
    for (const name of sortCodeUnits(list)) {
      const units = uses.get(name) ?? new Map<string, number>();
      if ([...units.keys()].some((other) => other !== unit)) continue;
      const bucket = buckets[(units.get(unit) ?? 0) > 0 ? 1 : 0];
      const found = bucket[path] ?? [];
      found.push(name);
      bucket[path] = found;
    }
  }
  unusedCache.set(graph, buckets);
  return buckets;
}

/** The caveats of the unused analysis for C and C++. */
export const CPP_UNUSED_CAVEATS: readonly string[] = [
  "An include names a file and no symbol. So the use of a name is a text search of the code in every file of the graph, without comments and literals. The search does not know namespaces: a use of another symbol with the same name counts as a use. A name that only a literal holds, for example a shader entry point that a program looks up by its text, shows as unused.",
  "The module of a name is its unit: a header with its source file. The declaration and the definition do not count as a use.",
  "The analysis reads each export of a header, and each function of a source file that no header declares. A static function and a name in an anonymous namespace are private. Macros, operators, members and enumerators are no exports. An enum shows as unused when the code names its enumerators only.",
  "A header that only its own source file includes is in `noImporterFiles`. A source file never is, because the build compiles it and no file includes it. The analysis does not read the build files, so it cannot tell that no target compiles a source file.",
  "A library is written for users outside the repository. An unused export of a public header is a question for the owner of the library, not a deletion.",
];

/** The two notes of duplicate-symbols.json for C and C++. */
export const CPP_DUPLICATE_NOTES = {
  note: "Groups the qualified names (`a::b::Name`) that the `src` files of two or more units define. A declaration without a body is no definition, and the header and the source file of one unit are one owner. Static functions, anonymous namespaces and `main` are left out.",
  classificationNote:
    "The report does not compare the bodies. Two programs of one repository can each define a name, and two files for two platforms can too. Two definitions in one program are an error of the one-definition rule.",
} as const;

/** Each qualified name to the files that define it, one file for each unit, in path order. */
export function cppDefinitions(graph: RepoGraph): Map<string, string[]> {
  const owners = new Map<string, Map<string, string>>();
  for (const node of [...graph.files.values()].sort((a, b) => compareCodeUnits(a.path, b.path))) {
    if (node.area !== "src") continue;
    for (const name of node.definitions ?? []) {
      const units = owners.get(name) ?? new Map<string, string>();
      if (!units.has(node.unit ?? node.path)) units.set(node.unit ?? node.path, node.path);
      owners.set(name, units);
    }
  }
  return new Map([...owners].map(([name, units]) => [name, [...units.values()]]));
}

/** The heading of the Markdown section. */
export const CPP_SECTION = { id: "includes-and-units", title: "Includes and Units" } as const;

/** The section of DEPENDENCY_GRAPH.md about the include folders, the lost includes and the units. */
export function cppMarkdownSection(graph: RepoGraph, includes: IncludeReport): string {
  const lines: string[] = [];
  const table = (head: string, rows: readonly (readonly [string, string | number])[]): void => {
    lines.push(`| ${head} |`, "| --- | --: |");
    for (const [label, value] of rows) lines.push(`| ${label} | ${value} |`);
    lines.push("");
  };
  const code = (text: string): string => `\`${text}\``;
  const source = {
    config: "The config key `map.includeDirs` names the include folders.",
    compile_commands: "The include folders come from `compile_commands.json`.",
    detected: "No config names the include folders. The includes of the repository give them.",
  }[includes.dirSource];
  lines.push("### Include folders", "", source, "");
  if (includes.includeDirs.length === 0) lines.push("_None._", "");
  else {
    table(
      "Folder | Includes that it resolves",
      includes.includeDirs.map((d) => [code(d.dir), d.includes] as const),
    );
  }
  const { counts } = includes;
  lines.push("### Include lines", "");
  table("Target | Lines", [
    ["A file of the census", counts.internal],
    ["Another file of the repository (vendored code, or another suffix)", counts.outsideCensus],
    ["A standard header", counts.standard],
    ["An external header", counts.external],
    ["A header that the build makes", counts.generated],
    ["No file (a broken quoted include)", counts.broken],
    ["A macro (the graph has no edge for it)", counts.macro],
  ]);
  const list = (title: string, entries: Record<string, string[]>): void => {
    const files = Object.keys(entries);
    if (files.length === 0) return;
    lines.push(`### ${title}`, "");
    for (const file of files) lines.push(`- ${code(file)}: ${entries[file]?.map(code).join(", ")}`);
    lines.push("");
  };
  list("Broken includes", includes.broken);
  list("Includes of a macro", includes.macros);
  const counted = (title: string, entries: Record<string, number>, unit: string): void => {
    if (Object.keys(entries).length === 0) return;
    lines.push(`### ${title}`, "");
    table(
      unit,
      sortCodeUnits(Object.keys(entries)).map((k) => [code(k), entries[k] as number]),
    );
  };
  counted("Generated headers", includes.generated, "Header | Includes");
  counted("Vendored folders outside the census", includes.vendored, "Folder | Files");

  const stats = cppStatistics(graph, includes);
  const components = unitComponents(graph);
  lines.push("### Units", "");
  lines.push(
    "A unit is a header with its source file. A unit depends on another unit when one of its files " +
      "includes a file of the other.",
    "",
  );
  table("Measure | Count", [
    ["Units", stats.units as number],
    ["Dependencies between units", stats.unitEdges as number],
    ["Cyclic components", components.length],
    ["Units in the largest component", stats.largestUnitCycle as number],
  ]);
  if (components.length > 0) {
    lines.push("Each line shows the shortest cycle through the first unit of a component:", "");
    for (const { members, cycle } of components) {
      lines.push(`- ${members.length} units: ${cycle.map(code).join(" -> ")}`);
    }
    lines.push("", "`dependency-layers.json` lists the members of each component.", "");
  }
  return lines.join("\n");
}
