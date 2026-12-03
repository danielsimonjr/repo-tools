/**
 * Deterministic file output. Every file that repo-tools writes has LF line endings, so two
 * runs on two operating systems give the same bytes.
 */
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { GENERATED_MARKER } from "./depgraph/reporters/banner.ts";

/** Writes `text` with CRLF and CR converted to LF. Creates the parent folder. */
export function writeLf(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text.replace(/\r\n?/g, "\n"));
}

/** Returns `text` with LF line endings and exactly one trailing LF (rule R1). */
export function withOneLf(text: string): string {
  return `${text.replace(/\r\n?/g, "\n").replace(/\n+$/, "")}\n`;
}

/** How many leading characters of a file `hasBanner` reads. */
const BANNER_WINDOW = 1024;

/** True when the first lines of `text` hold the generated-file banner. */
export function hasBanner(text: string): boolean {
  return text.slice(0, BANNER_WINDOW).includes(GENERATED_MARKER);
}

/** The file names that `writeReport` skips. Set for one run by `setSkippedReports`. */
let skippedReports: ReadonlySet<string> = new Set();

/** Sets the file names that `writeReport` skips. An empty list ends the skipping. */
export function setSkippedReports(names: readonly string[]): void {
  skippedReports = new Set(names);
}

/** True when `path` names a report that the run skips (the match is on the file name). */
export function isSkippedReport(path: string): boolean {
  return skippedReports.has(basename(path));
}

/**
 * Throws when `text` is a generated report (it holds the banner) and `path` is an existing,
 * non-empty file without the banner. Such a file is hand-written, and a write would destroy it.
 */
function refuseHandWritten(path: string, text: string): void {
  if (!hasBanner(text) || !existsSync(path)) return;
  const existing = readFileSync(path, "utf8");
  if (existing.trim() === "" || hasBanner(existing)) return;
  const name = basename(path);
  throw new Error(
    `refused to overwrite ${path}: the file has no generated-file banner, so it is hand-written. ` +
      `Nothing in it was changed. Move or rename the file, or skip this report: ` +
      `--skip-report=${name}, or "skipReports": ["${name}"] in the map section of the config file.`,
  );
}

/**
 * Writes a report: LF line endings and exactly one trailing LF. Creates the parent folder.
 * Writes nothing for a skipped report. Throws, and writes nothing, when the report is a generated
 * Markdown report and the file at `path` is hand-written (it lacks the banner).
 */
export function writeReport(path: string, text: string): void {
  if (isSkippedReport(path)) return;
  refuseHandWritten(path, text);
  writeLf(path, withOneLf(text));
}

/** Returns `value` as JSON with 2-space indentation and one trailing LF. Key order is kept. */
export function toJson(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

/**
 * Returns the real path of `path`: the real path of its nearest existing ancestor, with the
 * remaining names added. Returns undefined when that ancestor is a link that does not resolve.
 */
export function realPath(path: string): string | undefined {
  let existing = resolve(path);
  const rest: string[] = [];
  while (!lstatSync(existing, { throwIfNoEntry: false })) {
    const up = dirname(existing);
    if (up === existing) return undefined;
    rest.unshift(basename(existing));
    existing = up;
  }
  try {
    return join(realpathSync.native(existing), ...rest);
  } catch {
    return undefined;
  }
}
