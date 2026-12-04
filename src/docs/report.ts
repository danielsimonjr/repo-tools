/**
 * The aggregate counts and the coverage report.
 *
 * Ported from `report.py` of the code-docs skill. The report states its own denominator and its own
 * provenance. A coverage number without the population that it was measured over cannot be audited.
 */
import { join } from "node:path";
import { toJson, writeReport } from "../io.ts";
import { sortCodeUnits } from "../sort.ts";
import { specOf } from "./languages.ts";
import {
  type DocSymbol,
  type FileReport,
  isParsed,
  type Kind,
  newSkipped,
  type Skipped,
  type Stats,
} from "./model.ts";

/**
 * The percentage `100 * part / whole` with one decimal, as Python `round(x, 1)` gives it. Both
 * languages round the exact binary value, so they agree except on an exact tie. `toFixed` takes
 * the larger neighbour on a tie, and Python takes the even one. A tie in binary is a value of the
 * form odd/4 (6.25, 18.75), so the code finds it with one multiplication. An empty whole gives 100.
 */
export function percent(part: number, whole: number): number {
  if (whole === 0) return 100;
  const x = (100 * part) / whole;
  const quarters = x * 4;
  if (Number.isInteger(quarters) && quarters % 2 !== 0) {
    const floor = Math.floor(x * 10);
    return (floor % 2 === 0 ? floor : floor + 1) / 10;
  }
  return Number(x.toFixed(1));
}

/**
 * Returns the aggregate counts. `filesUnparsed` is separate and never counted as clean: an unparsed
 * file is an unknown, and an unknown that counts as clean is an all-clear that nothing earned.
 */
export function summarise(reports: FileReport[]): Stats {
  const parsed = reports.filter(isParsed);
  const symbols = parsed.flatMap((r) => r.symbols);
  const exported = symbols.filter((s) => s.exported);
  const documented = exported.filter((s) => s.hasDoc);
  const issues = symbols.flatMap((s) => s.issues);
  // The keys come in the fixed order of the kinds, so two runs write the same JSON.
  const exportedByKind: Partial<Record<Kind, number>> = {};
  for (const kind of Object.keys(KIND_NAMES) as Kind[]) {
    const n = exported.filter((s) => s.kind === kind).length;
    if (n > 0) exportedByKind[kind] = n;
  }
  const skipped = newSkipped();
  const census = new Set<string>();
  const uncounted = new Set<string>();
  for (const r of parsed) {
    if (r.skipped === null) {
      uncounted.add(r.language);
      continue;
    }
    census.add(r.language);
    for (const key of Object.keys(skipped) as (keyof Skipped)[]) skipped[key] += r.skipped[key];
  }
  return {
    filesScanned: reports.length,
    filesParsed: parsed.length,
    filesUnparsed: reports.length - parsed.length,
    symbols: symbols.length,
    exportedSymbols: exported.length,
    exportedDocumented: documented.length,
    exportedDocumentedPct: percent(documented.length, exported.length),
    mustIssues: issues.filter((i) => i.tier === "MUST").length,
    shouldIssues: issues.filter((i) => i.tier === "SHOULD").length,
    filesMixedDialect: parsed.filter((r) => r.dialects.size > 1).length,
    exportedByKind,
    skipped,
    censusLanguages: sortCodeUnits([...census]),
    notCounted: sortCodeUnits([...uncounted]),
  };
}

/** The kinds of the model, each with its name for one and for many, in the order of a scope line. */
const KIND_NAMES: Readonly<Record<Kind, readonly [string, string]>> = {
  function: ["function", "functions"],
  method: ["method", "methods"],
  class: ["class", "classes"],
  interface: ["interface", "interfaces"],
  type: ["type", "types"],
  const: ["constant", "constants"],
  module: ["module", "modules"],
  struct: ["struct", "structs"],
  enum: ["enum", "enums"],
  trait: ["trait", "traits"],
  property: ["property", "properties"],
};

/** `n` and the form of the noun that agrees with it: `1 enum`, `2 enums`. */
const counted = (n: number, [one, many]: readonly [string, string]): string =>
  `${n} ${n === 1 ? one : many}`;

/** The names of the languages with the registry ids `ids`, for example `TypeScript, JavaScript`. */
const namesOf = (ids: readonly string[]): string =>
  ids.map((id) => specOf(id)?.names.join(", ") ?? id).join(", ");

/** One count of the census, in a short form and in a form that says why the run did not check it. */
interface CensusItem {
  short: string;
  long: string;
}

/** The counts of the census that are not zero, in a fixed order. */
function censusItems(skipped: Skipped): CensusItem[] {
  const items: CensusItem[] = [];
  const add = (short: string, reason: string | null): void => {
    items.push({ short, long: reason === null ? short : `${short} (${reason})` });
  };
  if (skipped.constants > 0) {
    add(
      counted(skipped.constants, KIND_NAMES.const),
      `--constants adds ${skipped.constantsMust} MUST issue(s)`,
    );
  }
  if (skipped.enums > 0) add(counted(skipped.enums, KIND_NAMES.enum), null);
  if (skipped.reExports > 0) {
    add(
      counted(skipped.reExports, ["re-export", "re-exports"]),
      "out of scope: the declaration site carries the comment",
    );
  }
  if (skipped.other > 0) {
    add(
      counted(skipped.other, ["other export", "other exports"]),
      "namespaces, ambient functions, default expressions, export =",
    );
  }
  return items;
}

/**
 * The lines that state the scope of a run. The first line names the kinds that the percentage
 * counts. The second names what the run did not check, when an analyser kept a census. The third
 * names the languages with no census, whose skipped declarations nobody counted. A run that read
 * no file states only the first line.
 */
export function scopeLines(stats: Stats): string[] {
  const kinds = (Object.keys(KIND_NAMES) as Kind[])
    .filter((kind) => (stats.exportedByKind[kind] ?? 0) > 0)
    .map((kind) => counted(stats.exportedByKind[kind] ?? 0, KIND_NAMES[kind]));
  const lines = [`scope: counted ${kinds.length > 0 ? kinds.join(", ") : "nothing"}`];
  if (stats.censusLanguages.length > 0) {
    const items = censusItems(stats.skipped).map((i) => i.long);
    lines.push(
      `not checked (${namesOf(stats.censusLanguages)}): ${items.length > 0 ? items.join(", ") : "nothing found"}`,
    );
  }
  if (stats.notCounted.length > 0) {
    lines.push(`not counted: the skipped declarations of ${namesOf(stats.notCounted)} files`);
  }
  return lines;
}

/**
 * The part of a PASS line that states what the run did not read, with a leading space, or an empty
 * string when the run read no file. The text before it stays as earlier versions printed it.
 */
export function scopeSuffix(stats: Stats): string {
  const parts: string[] = [];
  if (stats.censusLanguages.length > 0) {
    const items = censusItems(stats.skipped).map((i) => i.short);
    parts.push(`not checked: ${items.length > 0 ? items.join(", ") : "nothing found"}`);
  }
  if (stats.notCounted.length > 0) parts.push(`not counted: ${namesOf(stats.notCounted)}`);
  return parts.length > 0 ? ` (${parts.join("; ")})` : "";
}

/** The maximum number of rows in the MUST table. */
const TABLE_LIMIT = 200;

/** A percentage as text: one decimal, as `66.7` or `100.0`. */
export const pctText = (pct: number): string => pct.toFixed(1);

/** Returns the Markdown report, with a `## Verification` block that `check` re-derives. */
export function renderMarkdown(
  reports: FileReport[],
  stats: Stats,
  provenance: string,
  rootName: string,
): string {
  const lines = [
    "# Code documentation coverage",
    "",
    `**Repo:** \`${rootName}\``,
    "",
    "Generated by `repo-tools docs scan`. The rules are in the README of `repo-tools`.",
    "",
    "## Summary",
    "",
    "| Metric | Value |",
    "|---|---:|",
    `| Files scanned | ${stats.filesScanned} |`,
    `| Files parsed | ${stats.filesParsed} |`,
    `| **Files UNPARSED** (unknown, not clean) | **${stats.filesUnparsed}** |`,
    `| Symbols found | ${stats.symbols} |`,
    `| Exported symbols | ${stats.exportedSymbols} |`,
    `| Exported documented | ${stats.exportedDocumented} |`,
    `| Exported documented % | ${pctText(stats.exportedDocumentedPct)} |`,
    `| MUST issues (gated) | ${stats.mustIssues} |`,
    `| SHOULD issues (advisory) | ${stats.shouldIssues} |`,
    `| Files with mixed dialect | ${stats.filesMixedDialect} |`,
    "",
    "> The percentage is over **exported** symbols only. Private helpers are not",
    "> gated -- the public surface is a contract, internals are judgement.",
    "",
    "## Scope",
    "",
    "The percentage counts the kinds below, and no other kind. The run did not check the rest.",
    "",
    ...scopeLines(stats).map((line) => `- ${line}`),
    "",
  ];
  const mustRows = reports
    .filter(isParsed)
    .flatMap((r) => r.symbols.flatMap((s) => s.issues.map((i) => ({ s, i }))))
    .filter(({ i }) => i.tier === "MUST");
  if (mustRows.length > 0) {
    lines.push(
      "## MUST issues",
      "",
      "| File | Line | Symbol | Rule | Detail |",
      "|---|---:|---|---|---|",
    );
    for (const { s, i } of mustRows.slice(0, TABLE_LIMIT)) {
      lines.push(`| \`${s.file}\` | ${s.line} | \`${s.name}\` | ${i.rule} | ${i.detail} |`);
    }
    if (mustRows.length > TABLE_LIMIT) {
      lines.push(
        `| … | | | | **${mustRows.length - TABLE_LIMIT} more not shown -- this table is TRUNCATED** |`,
      );
    }
    lines.push("");
  }
  const unparsed = reports.filter((r) => !isParsed(r));
  if (unparsed.length > 0) {
    lines.push(
      "## Unparsed files",
      "",
      "These were NOT measured. They are unknown, not clean.",
      "",
    );
    for (const r of unparsed) lines.push(`- \`${r.path}\` -- ${r.error}`);
    lines.push("");
  }
  lines.push(
    "## Verification",
    "",
    `- files_scanned: ${stats.filesScanned}`,
    `- files_parsed: ${stats.filesParsed}`,
    `- files_unparsed: ${stats.filesUnparsed}`,
    `- exported_symbols: ${stats.exportedSymbols}`,
    `- exported_documented: ${stats.exportedDocumented}`,
    `- must_issues: ${stats.mustIssues}`,
    `- discovery: ${provenance}`,
    "",
    "Run `repo-tools docs check .` to gate the repository. The command measures the code again and",
    "exits 1 on a MUST issue or on an unparsed file. It does not read this file.",
    "",
  );
  return lines.join("\n");
}

/** The keys of `coverage.json` are the snake_case keys of the Python tool, so its readers still work. */
function statsJson(stats: Stats): Record<string, unknown> {
  // A language with no census gives no count of what it skips. The key says so with null, because
  // zeros would claim that nothing was skipped.
  const skipped = stats.skipped;
  const census =
    stats.censusLanguages.length === 0
      ? null
      : {
          constants: skipped.constants,
          constants_must_issues: skipped.constantsMust,
          enums: skipped.enums,
          re_exports: skipped.reExports,
          other: skipped.other,
        };
  return {
    files_scanned: stats.filesScanned,
    files_parsed: stats.filesParsed,
    files_unparsed: stats.filesUnparsed,
    symbols: stats.symbols,
    exported_symbols: stats.exportedSymbols,
    exported_documented: stats.exportedDocumented,
    exported_documented_pct: stats.exportedDocumentedPct,
    must_issues: stats.mustIssues,
    should_issues: stats.shouldIssues,
    files_mixed_dialect: stats.filesMixedDialect,
    exported_by_kind: stats.exportedByKind,
    not_checked: census,
    census_languages: stats.censusLanguages,
    not_counted_languages: stats.notCounted,
  };
}

function symbolJson(s: DocSymbol): Record<string, unknown> {
  return {
    file: s.file,
    line: s.line,
    name: s.name,
    kind: s.kind,
    exported: s.exported,
    has_doc: s.hasDoc,
    params: s.params,
    doc_params: s.docParams,
    summary: s.summary,
    dialect: s.dialect,
    issues: s.issues,
  };
}

/** Writes `COVERAGE.md` and `coverage.json` into `outDir`, and returns both paths. */
export function writeOutputs(
  outDir: string,
  reports: FileReport[],
  stats: Stats,
  provenance: string,
  rootName: string,
): { markdown: string; json: string } {
  const markdown = join(outDir, "COVERAGE.md");
  const json = join(outDir, "coverage.json");
  writeReport(markdown, renderMarkdown(reports, stats, provenance, rootName));
  const payload = {
    summary: statsJson(stats),
    provenance,
    files: reports.map((r) => ({
      path: r.path,
      language: r.language,
      error: r.error,
      dialects: [...r.dialects].sort(),
      symbols: r.symbols.map(symbolJson),
    })),
  };
  writeReport(json, toJson(payload));
  return { markdown, json };
}
