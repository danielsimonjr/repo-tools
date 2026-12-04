/**
 * Reads the discovered files and runs the analyser of each language.
 *
 * Ported from `analyse_repo` of `code_docs.py`. A file that cannot be read is an unparsed file with
 * the reason in `error`, so it never counts as clean.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { discover, languageOf, loadSettings } from "./discovery.ts";
import { specOf } from "./languages.ts";
import { type AnalyseOptions, DEFAULT_OPTIONS, type FileReport, newReport } from "./model.ts";

const decoder = new TextDecoder("utf-8", { fatal: true });

/** Why a read failed, in words that do not depend on the operating system. */
function readFailure(error: unknown): string {
  const code = (error as NodeJS.ErrnoException).code;
  if (code === "ENOENT") return "the file is tracked but missing from the work tree";
  if (error instanceof TypeError) return "the file is not valid UTF-8";
  return code ?? String(error);
}

/**
 * The text of a file, as the analysers read it: UTF-8 without a byte order mark, and with LF line
 * ends. The line numbers of the report are the line numbers of the file.
 */
export function readSourceText(path: string): string {
  return decoder.decode(readFileSync(path)).replace(/\r\n?/g, "\n");
}

/**
 * The options of a run. A flag (`constants` set) wins over the key of `.code-docs.json`, and the key
 * wins over the default. Throws `ConfigError` when the key has a value that is not a boolean.
 */
export function resolveOptions(root: string, flags: Partial<AnalyseOptions> = {}): AnalyseOptions {
  const settings = loadSettings(root);
  return { constants: flags.constants ?? settings.constants ?? DEFAULT_OPTIONS.constants };
}

/** Analyses one file. A read failure is a field of the report. */
export async function analyseFile(
  root: string,
  rel: string,
  options: AnalyseOptions = DEFAULT_OPTIONS,
): Promise<FileReport> {
  const language = languageOf(rel);
  let source: string;
  try {
    source = readSourceText(join(root, rel));
  } catch (error) {
    const report = newReport(rel, language);
    report.error = `unreadable: ${readFailure(error)}`;
    return report;
  }
  const spec = specOf(language);
  if (spec === undefined)
    throw new Error(`no analyser for ${rel}: discovery listed a file it cannot read`);
  return spec.analyse(rel, source, options);
}

/** The result of a run over a root. */
export interface RepoAnalysis {
  reports: FileReport[];
  provenance: string;
}

/**
 * Analyses every source file that discovery finds below `root`. `flags` are the options that the
 * command line sets; an option that the flags leave out comes from `.code-docs.json`.
 */
export async function analyseRepo(
  root: string,
  flags: Partial<AnalyseOptions> = {},
): Promise<RepoAnalysis> {
  const { files, provenance } = discover(root);
  const options = resolveOptions(root, flags);
  const reports: FileReport[] = [];
  for (const rel of files) reports.push(await analyseFile(root, rel, options));
  return { reports, provenance };
}
