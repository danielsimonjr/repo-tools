/**
 * The line-reference rule of `repo-tools check`: a `path:N` reference in a document must still
 * point at a line that exists and, when the reference names a symbol, at that symbol.
 *
 * A line number rots when the source moves. The rule reports two cases: a line past the end of
 * the file, and a named symbol that is not on the referenced line (or on any line of a range).
 * A symbol is named when a code span with one identifier stands right before the reference:
 * "`handleAnalyze` (`src/index.ts:160`)" or "`handleAnalyze` in `src/index.ts:160`". A reference
 * with no symbol is judged for the file length only, or fails in strict mode. A path that the source cannot resolve is
 * not judged: it can name a file of another repository or a host and port.
 */
import { NO_VERIFICATION_MARKER } from "./claims.ts";
import type { DocFile } from "./verify.ts";

/** The lines of the file that a document path names, or `undefined` when no file matches. */
export type LineSource = (path: string) => readonly string[] | undefined;

const REF =
  /(?:`([A-Za-z_$][\w$.]*)(?:\(\))?`(?:\s*\(|\s+(?:in|at|of)\s+|\s+)?)?`?((?:[\w.@-]+\/)*[\w.@-]+\.[A-Za-z]{1,5}):(\d+)(?:`?\s*[-–]\s*`?(\d+))?/g;

/** True when a line of `text`, trimmed, equals one of the markers. */
function optedOut(text: string, markers: readonly string[]): boolean {
  const wanted = new Set(markers.map((m) => m.trim()).filter((m) => m !== ""));
  return text.split(/\r\n|\r|\n/).some((line) => wanted.has(line.trim()));
}

/** Reports each stale `path:N` reference of `docs`, one line per problem. */
export function checkLineRefs(
  docs: readonly DocFile[],
  source: LineSource,
  markers: readonly string[] = [NO_VERIFICATION_MARKER],
  strict = false,
): string[] {
  const problems: string[] = [];
  for (const { name, text } of docs) {
    if (optedOut(text, markers)) continue;
    text.split(/\r\n|\r|\n/).forEach((line, index) => {
      for (const match of line.matchAll(REF)) {
        const [whole, symbol, path, first, last] = match;
        if (path === undefined || first === undefined) continue;
        const lines = source(path);
        if (lines === undefined) continue;
        const from = Number(first);
        const to = last === undefined ? from : Number(last);
        const where = `${name}:${index + 1}`;
        const ref = whole.replace(/^`[^`]*`\W*/, "").replace(/`/g, "");
        if (from < 1 || to < from || to > lines.length) {
          problems.push(
            `${where}: reference '${ref}' is past the end of ${path} (${lines.length} lines) -- ` +
              "the source moved. Anchor on a symbol name and keep a line number only beside it.",
          );
        } else if (strict && symbol === undefined) {
          problems.push(
            `${where}: reference '${ref}' names no symbol -- strict mode needs a backticked symbol right ` +
              'before it, for example "`name` (`path:N`)".',
          );
        } else if (
          symbol !== undefined &&
          !lines.slice(from - 1, to).some((l) => l.includes(symbol))
        ) {
          problems.push(
            `${where}: '${symbol}' is not at ${ref} -- the source moved. ` +
              "Update the line number or drop it and keep the symbol name.",
          );
        }
      }
    });
  }
  return problems;
}
