/**
 * The claims of a document (design section 15): the rows of its `## Verification` table, and the
 * sourced rows of its other tables.
 *
 * A claim is a row `| name | value | source |` inside a section whose heading IS "Verification"
 * (with an optional colon and an optional trailing parenthesis). The section ends at the next
 * heading of the same or a shallower level. A heading that only mentions the word does not open a
 * section.
 *
 * A sourced row is a row of a table outside such a section. The header row of the table has a
 * Value column and a Source column, and the Source cell of the row is exactly a graph report and a
 * metric: `` `dependency-graph.json`, `totalSourceFiles` ``. The metric is the claim, and the
 * Value cell is the value. A table in a fenced code block has no sourced row.
 */
import { VERIFICATION_MARKER } from "../depgraph/reporters/banner.ts";

/**
 * The line that opts a document out of the check. `repo-tools map` writes it at the top of each
 * generated report, so the check never reads a generated table as a claim.
 */
export const NO_VERIFICATION_MARKER = VERIFICATION_MARKER;

/** The opt-out markers: the built-in one, and the config key map.verificationMarker when it is set. */
export function verificationMarkers(configured: string | null): string[] {
  return configured === null || configured === NO_VERIFICATION_MARKER
    ? [NO_VERIFICATION_MARKER]
    : [NO_VERIFICATION_MARKER, configured];
}

/**
 * True when a line of `text`, trimmed, equals one of `markers`. A marker that is quoted in prose,
 * in a code span or in a table cell is not a marker: it would skip the table of the document
 * that quotes it, and a stale claim would pass in silence. A blank marker matches no line.
 */
export function holdsMarker(text: string, markers: readonly string[]): boolean {
  const wanted = new Set(markers.map((marker) => marker.trim()).filter((marker) => marker !== ""));
  return text.split(/\r\n|\r|\n/).some((line) => wanted.has(line.trim()));
}

/** One claim: a row of a Verification table, or a sourced row of another table. */
export interface Claim {
  /** The metric name. */
  claim: string;
  /** The value that the document states, as text. */
  value: string;
  /** The artifact that the document names as the source. */
  source: string;
  /** True for a sourced row of a table outside the Verification section. Absent otherwise. */
  sourced?: true;
}

const ROW = /^\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*$/;
const HEADING = /^(#{1,6})\s*(.+?)\s*$/;
/** The heading must BE "Verification", not mention it. */
const VERIFICATION_HEADING = /^\s*verification\s*:?\s*(\([^)]*\))?\s*$/i;
/** The header row and the separator rows are not claims. */
const HEADER_CLAIMS = new Set(["claim", "---"]);
/** The reports whose scalar entries are metrics (design section 15.2). */
const REPORT_NAMES = [
  "dependency-graph.json",
  "file-inventory.json",
  "duplicate-symbols.json",
  "unused-analysis.json",
];
/** The Source cell of a sourced row: a report name and a metric name, each in a code span. */
const SOURCED_CELL = /^`([^`]+)`\s*,\s*`([A-Za-z][A-Za-z0-9]*)`$/;
/** The start of a fenced code block. */
const FENCE = /^\s*(```+|~~~+)/;

/** The cells of a table row: the text between the pipes, with the spaces at both ends removed. */
function cellsOf(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/(?<!\\)\|$/, "")
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim());
}

/** The columns of a table that has both a Value column and a Source column, else undefined. */
function sourcedColumns(header: readonly string[]): { value: number; source: number } | undefined {
  const names = header.map((cell) => cell.toLowerCase());
  const value = names.indexOf("value");
  const source = names.indexOf("source");
  return value === -1 || source === -1 ? undefined : { value, source };
}

/** What one pass over a document finds. */
export interface Scan {
  claims: Claim[];
  /** True when any heading is a Verification heading, whether or not it holds a row. */
  found: boolean;
}

/**
 * Walks the lines of `markdown` and calls `onRow` for each claim row, with the index of its line in
 * `lines` and the index of its value cell. Returns true when any heading is a Verification heading.
 */
function walkRows(
  lines: readonly string[],
  onRow: (claim: Claim, index: number, valueColumn: number) => void,
): boolean {
  let found = false;
  let inSection = false;
  let sectionLevel = 0;
  let inFence = false;
  // The state of the table that holds the current line, outside a Verification section.
  let inTable = false;
  let columns: { value: number; source: number } | undefined;
  lines.forEach((raw, index) => {
    const line = raw.trimEnd();
    if (FENCE.test(line)) {
      inFence = !inFence;
      inTable = false;
      columns = undefined;
    }
    const heading = line.trimStart().startsWith("#") ? HEADING.exec(line) : null;
    if (heading) {
      inTable = false;
      columns = undefined;
      const level = (heading[1] as string).length;
      if (inSection && level <= sectionLevel) inSection = false;
      if (VERIFICATION_HEADING.test(heading[2] as string)) {
        inSection = true;
        found = true;
        sectionLevel = level;
      }
      return;
    }
    if (!inSection) {
      if (inFence || !line.trimStart().startsWith("|")) {
        inTable = false;
        columns = undefined;
        return;
      }
      const cells = cellsOf(line);
      if (!inTable) {
        // The first row of a table is its header row.
        inTable = true;
        columns = sourcedColumns(cells);
        return;
      }
      const sourced = columns ? SOURCED_CELL.exec(cells[columns.source] ?? "") : null;
      if (!columns || !sourced || !REPORT_NAMES.includes(sourced[1] as string)) return;
      onRow(
        {
          claim: sourced[2] as string,
          value: cells[columns.value] ?? "",
          source: cells[columns.source] as string,
          sourced: true,
        },
        index,
        columns.value,
      );
      return;
    }
    const row = ROW.exec(line.trim());
    if (!row) return;
    const [claim, value, source] = [row[1], row[2], row[3]].map((cell) => (cell as string).trim());
    if (HEADER_CLAIMS.has((claim as string).toLowerCase())) return;
    if (/^[-: ]*$/.test(claim as string)) return;
    onRow({ claim: claim as string, value: value as string, source: source as string }, index, 1);
  });
  return found;
}

/** Reads the claims of `markdown` and whether it has a Verification section at all. */
export function scanVerification(markdown: string): Scan {
  const claims: Claim[] = [];
  const found = walkRows(markdown.replace(/^\uFEFF/, "").split(/\r\n|\r|\n/), (claim) =>
    claims.push(claim),
  );
  return { claims, found };
}

/**
 * `line` with its cell number `column` (from 0) replaced by `value`. The spaces around the cell and
 * every other character stay. Returns undefined when the line has no such cell.
 */
function withCell(line: string, column: number, value: string): string | undefined {
  const parts = line.split(/(?<!\\)\|/);
  // Part 0 is the text before the first pipe.
  const part = parts[column + 1];
  if (part === undefined || column + 2 >= parts.length) return undefined;
  const spaces = /^(\s*)[\s\S]*?(\s*)$/.exec(part) as RegExpExecArray;
  parts[column + 1] = `${spaces[1]}${value}${spaces[2]}`;
  return parts.join("|");
}

/**
 * Returns `markdown` with the value cell of each claim row replaced by `next(claim)`, when `next`
 * gives a value. Every other character, the line ends and a leading byte order mark included, is kept.
 */
export function rewriteClaimValues(
  markdown: string,
  next: (claim: Claim) => string | undefined,
): string {
  const bom = markdown.startsWith("\uFEFF") ? "\uFEFF" : "";
  const parts = markdown.slice(bom.length).split(/(\r\n|\r|\n)/);
  // Even indexes are lines, odd indexes are the line ends between them.
  const lines = parts.filter((_, i) => i % 2 === 0);
  walkRows(lines, (claim, index, column) => {
    // The cell is found first, so `next` sees only a row that can be rewritten.
    const rewritten = (value: string): string | undefined =>
      withCell(lines[index] as string, column, value);
    if (rewritten("") === undefined) return;
    const value = next(claim);
    if (value !== undefined) lines[index] = rewritten(value) as string;
  });
  return bom + parts.map((part, i) => (i % 2 === 0 ? lines[i / 2] : part)).join("");
}

/** The claims of `markdown`, in document order. */
export function parseClaims(markdown: string): Claim[] {
  return scanVerification(markdown).claims;
}

/** True when `markdown` has a Verification heading, even when the section holds no row. */
export function hasVerificationSection(markdown: string): boolean {
  return scanVerification(markdown).found;
}
