/**
 * DEPENDENCY_GRAPH.md: the module sections, the dependency matrix, the cycles, the Mermaid
 * graph, the statistics and (in monorepo mode) the package dependency section.
 *
 * One list of sections gives the table of contents and the headings. A link of the table
 * always has its target, because both come from the same entry.
 *
 * Fix F21: an export list of more than 8 names renders as a fenced `text` block.
 * Fix F26: the cycle section lists cyclic components, each with its members and one cycle.
 */
import { basename } from "node:path";
import { filesInCycles } from "../cycles.ts";
import { generateFallbackDescription } from "../description.ts";
import { withoutTsExtension } from "../paths.ts";
import { targetOf } from "../resolver.ts";
import type {
  CyclicComponent,
  CyclicComponents,
  DependencyMatrix,
  ModuleMap,
  PackageJson,
  ParsedFile,
  Statistics,
  WorkspacePackage,
} from "../types.ts";

/** The first character upper-cased. */
function capitalize(name: string): string {
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** The anchor slug of a module name. */
function slugOf(category: string): string {
  return category
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** One section of the document: the id of its anchor and the text of its heading. */
interface Section {
  id: string;
  title: string;
}

/** The package dependency section. Its table of contents entry and its heading share this record. */
export const PACKAGE_SECTION: Section = {
  id: "package-dependencies",
  title: "Package Dependencies",
};

/** The anchor line of a section. */
function anchorOf(section: Section): string {
  return `<a id="${section.id}"></a>`;
}

/** `id`, or `id-2`, `id-3` and so on: the first one that no section of the document holds. */
function uniqueId(id: string, taken: ReadonlySet<string>): string {
  if (!taken.has(id)) return id;
  let n = 2;
  while (taken.has(`${id}-${n}`)) n++;
  return `${id}-${n}`;
}

/** `N file` or `N files`. */
function filesLabel(count: number): string {
  return `${count} file${count !== 1 ? "s" : ""}`;
}

/**
 * The Mermaid graph: one subgraph per module with at most 10 file nodes, then at most 75
 * edges between the drawn nodes.
 */
export function generateMermaidDiagram(modules: ModuleMap, files: ParsedFile[]): string {
  const lines: string[] = ["```mermaid", "graph TD"];
  const nodeIds = new Map<string, string>();
  let nodeCounter = 0;
  for (const moduleName of Object.keys(modules)) {
    lines.push(`    subgraph ${capitalize(moduleName)}`);
    const moduleFiles = Object.keys(modules[moduleName] ?? {});
    for (const filePath of moduleFiles.slice(0, 10)) {
      const nodeId = `N${nodeCounter++}`;
      nodeIds.set(filePath, nodeId);
      lines.push(`        ${nodeId}[${withoutTsExtension(basename(filePath))}]`);
    }
    if (moduleFiles.length > 10) {
      lines.push(`        N${nodeCounter++}[...${moduleFiles.length - 10} more]`);
    }
    lines.push("    end");
    lines.push("");
  }
  const addedEdges = new Set<string>();
  let edgeCount = 0;
  const maxEdges = 75;
  for (const file of files) {
    const sourceId = nodeIds.get(file.path);
    if (!sourceId) continue;
    for (const dep of file.internalDependencies) {
      if (edgeCount >= maxEdges) break;
      const targetId = nodeIds.get(targetOf(file.path, dep, nodeIds));
      if (targetId && sourceId !== targetId) {
        const edgeKey = `${sourceId}-${targetId}`;
        if (!addedEdges.has(edgeKey)) {
          lines.push(`    ${sourceId} --> ${targetId}`);
          addedEdges.add(edgeKey);
          edgeCount++;
        }
      }
    }
  }
  lines.push("```");
  return lines.join("\n");
}

/**
 * An export list with more names than this renders as a fenced `text` block under its label
 * (fix F21). A list of names is data, not prose: a long inline list reads as one long sentence
 * to a reader and to a prose checker. A list at or under the threshold stays inline.
 */
export const LONG_EXPORT_LIST_THRESHOLD = 8;

/** The maximum line width of the text inside the fenced block, when a name fits. */
export const EXPORT_LIST_WRAP_WIDTH = 100;

/**
 * Adds one export list to `lines` (fix F21). Up to `LONG_EXPORT_LIST_THRESHOLD` names: one line
 * of code spans. More names: the label, then a fenced `text` block with the names separated by
 * ", " and wrapped at `EXPORT_LIST_WRAP_WIDTH`. The names and their order do not change. An empty
 * list adds nothing.
 */
export function renderExportList(lines: string[], label: string, names: readonly string[]): void {
  if (names.length === 0) return;
  if (names.length <= LONG_EXPORT_LIST_THRESHOLD) {
    lines.push(`- ${label}: \`${names.join("`, `")}\``);
    return;
  }
  lines.push(`- ${label}:`, "", "  ```text");
  let row = "";
  names.forEach((name, i) => {
    const piece = i < names.length - 1 ? `${name},` : name;
    if (row !== "" && row.length + 1 + piece.length > EXPORT_LIST_WRAP_WIDTH) {
      lines.push(`  ${row}`);
      row = piece;
    } else {
      row = row === "" ? piece : `${row} ${piece}`;
    }
  });
  if (row !== "") lines.push(`  ${row}`);
  lines.push("  ```", "");
}

/** The per-file section of one module file. */
function fileSection(lines: string[], path: string, file: ParsedFile): void {
  lines.push(`### \`${path}\` - ${file.description || generateFallbackDescription(file)}`);
  lines.push("");
  const table = (title: string, head: string, rule: string, rows: string[]): void => {
    if (rows.length === 0) return;
    lines.push(title, head, rule, ...rows, "");
  };
  table(
    "**External Dependencies:**",
    "| Package | Import |",
    "|---------|--------|",
    file.externalDependencies.map((d) => `| \`${d.package}\` | \`${d.imports.join(", ")}\` |`),
  );
  table(
    "**Workspace Dependencies:**",
    "| Package | Import |",
    "|---------|--------|",
    file.workspaceDependencies.map((d) => `| \`${d.package}\` | \`${d.imports.join(", ")}\` |`),
  );
  table(
    "**Node.js Built-in Dependencies:**",
    "| Module | Import |",
    "|--------|--------|",
    file.nodeDependencies.map((d) => `| \`${d.module}\` | \`${d.imports.join(", ")}\` |`),
  );
  table(
    "**Internal Dependencies:**",
    "| File | Imports | Type |",
    "|------|---------|------|",
    file.internalDependencies.map((d) => {
      let usage = d.reExport ? "Re-export" : "Import";
      if (d.typeOnly) usage += " (type-only)";
      return `| \`${d.file}\` | \`${d.imports.join(", ")}\` | ${usage} |`;
    }),
  );
  const ex = file.exports;
  if (
    ex.named.length > 0 ||
    ex.default ||
    ex.reExported.length > 0 ||
    ex.interfaces.length > 0 ||
    ex.types.length > 0
  ) {
    lines.push("**Exports:**");
    renderExportList(lines, "Classes", ex.classes);
    renderExportList(lines, "Interfaces", ex.interfaces);
    renderExportList(
      lines,
      "Types",
      ex.types.filter((t) => !ex.interfaces.includes(t)),
    );
    renderExportList(lines, "Enums", ex.enums);
    renderExportList(lines, "Functions", ex.functions);
    renderExportList(lines, "Constants", ex.constants);
    renderExportList(lines, "Re-exports", ex.reExported);
    if (ex.default) lines.push(`- Default: \`${ex.default}\``);
    lines.push("");
  }
  lines.push("---");
  lines.push("");
}

/** One row of the Summary Statistics table: a label and a count. */
export type SummaryRow = readonly [string, number];

/** The two labels of the Summary Statistics table that differ between the depgraph 1.x and the 2.0.0 Markdown. */
export interface SummaryLabels {
  files: string;
  modules: string;
}

/** The labels of depgraph 1.x. */
const DEPGRAPH_LABELS: SummaryLabels = {
  files: "Total TypeScript Files",
  modules: "Total Modules",
};

/**
 * The Summary Statistics rows. A per-kind count that `stats` does not hold gives no row. The
 * default labels are those of depgraph 1.x.
 */
export function summaryRowsOf(
  stats: Statistics,
  labels: SummaryLabels = DEPGRAPH_LABELS,
): SummaryRow[] {
  const rows: [string, number | undefined][] = [
    [labels.files, stats.totalTypeScriptFiles],
    [labels.modules, stats.totalModules],
    ["Total Lines of Code", stats.totalLinesOfCode],
    ["Total Exports", stats.totalExports],
    ["Total Re-exports", stats.totalReExports],
    ["Total Classes", stats.totalClasses],
    ["Total Interfaces", stats.totalInterfaces],
    ["Total Functions", stats.totalFunctions],
    ["Total Type Guards", stats.totalTypeGuards],
    ["Total Enums", stats.totalEnums],
    ["Type-only Imports", stats.totalTypeOnlyImports],
    ["Runtime Cyclic Components", stats.runtimeCyclicComponents],
    ["Type-only Cyclic Components", stats.typeOnlyCyclicComponents],
    ["Files in Runtime Cycles", stats.runtimeFilesInCycles],
    ["Files in Type-only Cycles", stats.typeOnlyFilesInCycles],
  ];
  return rows.filter((r): r is [string, number] => r[1] !== undefined);
}

/**
 * The DEPENDENCY_GRAPH.md body, without the banner. `packageSection` is the text of
 * `generatePackageDependencySection`: it goes after the Overview and gets its entry in the table
 * of contents. Without it, the table has no entry for it. `languageSection` follows it: the facts
 * that only one language has.
 */
export function generateMarkdown(
  files: ParsedFile[],
  modules: ModuleMap,
  stats: Statistics,
  cycles: CyclicComponents,
  matrix: DependencyMatrix,
  packageJson: PackageJson,
  summaryRows: readonly SummaryRow[] = summaryRowsOf(stats),
  packageSection?: string,
  languageSection?: Section & { text: string },
): string {
  const overview: Section = { id: "overview", title: "Overview" };
  const dependencyMatrix: Section = { id: "dependency-matrix", title: "Dependency Matrix" };
  const circular: Section = {
    id: "circular-dependency-analysis",
    title: "Circular Dependency Analysis",
  };
  const visual: Section = { id: "visual-dependency-graph", title: "Visual Dependency Graph" };
  const summary: Section = { id: "summary-statistics", title: "Summary Statistics" };
  const fixed = [overview, dependencyMatrix, circular, visual, summary];
  if (packageSection !== undefined) fixed.push(PACKAGE_SECTION);
  if (languageSection !== undefined) fixed.push(languageSection);
  const taken = new Set(fixed.map((s) => s.id));
  const categories = new Map<string, Section>();
  for (const category of Object.keys(modules)) {
    const id = uniqueId(`${slugOf(category)}-dependencies`, taken);
    taken.add(id);
    categories.set(category, {
      id,
      title: `${capitalize(category).replace(/-/g, " ")} Dependencies`,
    });
  }
  const sections = [
    overview,
    ...(packageSection === undefined ? [] : [PACKAGE_SECTION]),
    ...(languageSection === undefined ? [] : [languageSection]),
    ...categories.values(),
    dependencyMatrix,
    circular,
    visual,
    summary,
  ];

  const lines: string[] = [];
  lines.push(`# ${packageJson.name || "Project"} - Dependency Graph`);
  lines.push("");
  lines.push(`**Version**: ${packageJson.version}`);
  lines.push("");
  lines.push(
    "This document provides a comprehensive dependency graph of all files, components, imports, functions, and variables in the codebase.",
  );
  lines.push("", "---", "");

  lines.push("## Table of Contents");
  lines.push("");
  sections.forEach((section, i) => {
    lines.push(`${i + 1}. [${section.title}](#${section.id})`);
  });
  lines.push("", "---", "");

  lines.push(anchorOf(overview));
  lines.push(`## ${overview.title}`);
  lines.push("");
  lines.push("The codebase is organized into the following modules:");
  lines.push("");
  for (const [moduleName, moduleFiles] of Object.entries(modules)) {
    lines.push(`- **${moduleName}**: ${filesLabel(Object.keys(moduleFiles).length)}`);
  }
  lines.push("", "---", "");
  if (packageSection !== undefined) lines.push(packageSection);
  if (languageSection !== undefined) {
    lines.push(anchorOf(languageSection), `## ${languageSection.title}`, "");
    lines.push(languageSection.text, "---", "");
  }

  for (const [category, categoryFiles] of Object.entries(modules)) {
    const section = categories.get(category) as Section;
    lines.push(anchorOf(section));
    lines.push("");
    lines.push(`## ${section.title}`);
    lines.push("");
    for (const [path, file] of Object.entries(categoryFiles)) fileSection(lines, path, file);
  }

  lines.push(anchorOf(dependencyMatrix));
  lines.push(`## ${dependencyMatrix.title}`);
  lines.push("");
  lines.push("### File Import/Export Matrix");
  lines.push("");
  lines.push("| File | Imports From | Exports To |");
  lines.push("|------|--------------|------------|");
  const matrixEntries = Object.entries(matrix)
    .sort(
      (a, b) =>
        b[1].importsFrom.length +
        b[1].exportsTo.length -
        (a[1].importsFrom.length + a[1].exportsTo.length),
    )
    .slice(0, 40);
  for (const [filePath, deps] of matrixEntries) {
    const shortPath = withoutTsExtension(filePath);
    lines.push(
      `| \`${shortPath}\` | ${filesLabel(deps.importsFrom.length)} | ${filesLabel(deps.exportsTo.length)} |`,
    );
  }
  lines.push("", "---", "");

  lines.push(anchorOf(circular));
  lines.push(`## ${circular.title}`);
  lines.push("");
  const total = cycles.runtime.length + cycles.typeOnly.length;
  if (total === 0) {
    lines.push("**No circular dependencies detected.**");
  } else {
    lines.push(
      `**${total} cyclic component${total === 1 ? "" : "s"} detected** ` +
        "(strongly connected components of the import graph):",
    );
    lines.push("");
    lines.push(
      `- **Runtime components**: ${cycles.runtime.length} ` +
        `(${filesLabel(filesInCycles(cycles.runtime))}; require attention)`,
    );
    lines.push(
      `- **Type-only components**: ${cycles.typeOnly.length} ` +
        `(${filesLabel(filesInCycles(cycles.typeOnly))}; a type-only import closes each cycle)`,
    );
    lines.push("");
    const componentList = (title: string, intro: string, list: CyclicComponent[]): void => {
      if (list.length === 0) return;
      lines.push(title, "", intro, "");
      for (const c of list.slice(0, 10)) {
        lines.push(`- ${c.cycle.join(" -> ")}`);
        lines.push(`  - Members (${c.members.length}): \`${c.members.join("`, `")}\``);
      }
      if (list.length > 10) lines.push(`- ... and ${list.length - 10} more`);
      lines.push("");
    };
    componentList(
      "### Runtime Cyclic Components",
      "Each component holds a cycle of runtime imports, and the cycle can cause issues. " +
        "Each line shows the shortest cycle through the first member:",
      cycles.runtime,
    );
    componentList(
      "### Type-Only Cyclic Components",
      "Each component needs a type-only import to close its cycle. Type imports are erased " +
        "at runtime. Each line shows the shortest cycle through the first member:",
      cycles.typeOnly,
    );
  }
  lines.push("---", "");

  lines.push(anchorOf(visual));
  lines.push(`## ${visual.title}`);
  lines.push("");
  lines.push(generateMermaidDiagram(modules, files));
  lines.push("", "---", "");

  lines.push(anchorOf(summary));
  lines.push(`## ${summary.title}`);
  lines.push("");
  lines.push("| Category | Count |");
  lines.push("|----------|-------|");
  for (const [label, value] of summaryRows) lines.push(`| ${label} | ${value} |`);
  lines.push("", "---", "");
  lines.push(`*Version*: ${packageJson.version}`);
  lines.push("");
  return lines.join("\n");
}

/**
 * The monorepo package section: the package table (dependencies of reachable files only, active
 * and dormant counts) and the Mermaid package graph.
 */
export function generatePackageDependencySection(
  parsedFiles: ParsedFile[],
  workspaces: Map<string, WorkspacePackage>,
  reachableFiles?: Set<string>,
  dormantFiles?: Set<string>,
): string {
  const lines: string[] = [anchorOf(PACKAGE_SECTION), `## ${PACKAGE_SECTION.title}`, ""];
  const pkgDeps = new Map<string, Set<string>>();
  for (const [name] of workspaces) pkgDeps.set(name, new Set());
  for (const file of parsedFiles) {
    if (!file.packageName) continue;
    if (reachableFiles && !reachableFiles.has(file.path)) continue;
    for (const wsDep of file.workspaceDependencies) {
      if (wsDep.package !== file.packageName) pkgDeps.get(file.packageName)?.add(wsDep.package);
    }
  }
  lines.push("| Package | Depends On | Files (Active) | Files (Dormant) |");
  lines.push("|---------|------------|----------------|-----------------|");
  for (const [name, ws] of workspaces) {
    const deps = pkgDeps.get(name);
    const depStr = deps && deps.size > 0 ? [...deps].map((d) => `\`${d}\``).join(", ") : "(none)";
    const pkgFiles = parsedFiles.filter((f) => f.packageName === name);
    const activeCount = reachableFiles
      ? pkgFiles.filter((f) => reachableFiles.has(f.path)).length
      : pkgFiles.length;
    const dormantCount = dormantFiles ? pkgFiles.filter((f) => dormantFiles.has(f.path)).length : 0;
    lines.push(
      `| \`${name}\` (\`${ws.directory}/\`) | ${depStr} | ${activeCount} | ${dormantCount} |`,
    );
  }
  lines.push("");
  lines.push("### Package Dependency Diagram");
  lines.push("");
  lines.push("```mermaid");
  lines.push("graph LR");
  const pkgIds = new Map<string, string>();
  let idx = 0;
  for (const [name, ws] of workspaces) {
    const id = `P${idx++}`;
    pkgIds.set(name, id);
    lines.push(`    ${id}[${ws.directory}]`);
  }
  for (const [name, deps] of pkgDeps) {
    const sourceId = pkgIds.get(name);
    if (!sourceId) continue;
    for (const dep of deps) {
      const targetId = pkgIds.get(dep);
      if (targetId) lines.push(`    ${sourceId} --> ${targetId}`);
    }
  }
  lines.push("```", "", "---", "");
  return lines.join("\n");
}
