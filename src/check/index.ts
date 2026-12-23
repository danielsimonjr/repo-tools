/**
 * `repo-tools check` (design section 15): the drift gate. It reads the Verification tables of
 * the Markdown documents in a folder and compares each claim with a fresh graph of the
 * repository. Exit 0 when every claim matches, exit 1 with one line per problem otherwise.
 *
 * Standard error shows the root as `<root>`, and an absolute `--docs` folder as `<docs>`.
 */
import { resolve } from "node:path";
import { ABSOLUTE_PATH_TEXT, isAbsolutePath, loadConfigFile, mergeMapConfig } from "../config.ts";
import { wantsHelp } from "../depgraph/args.ts";
import { maskRoot } from "../depgraph/paths.ts";
import type { Io } from "../io-types.ts";
import { isDirectory } from "../map/command.ts";
import { NO_VERIFICATION_MARKER, verificationMarkers } from "./claims.ts";
import { readDocs } from "./docs.ts";
import { checkLineRefs } from "./line-refs.ts";
import { repoLineSource } from "./line-source.ts";
import { collectMetrics } from "./metrics.ts";
import { type Verdict, verifyDocs } from "./verify.ts";

/** The help text of `repo-tools check`. */
export const CHECK_HELP = `Usage: repo-tools check [options] [project-root] --docs=<dir>

Check the Markdown documents in a folder against a fresh graph of the repository.
Each document needs a '## Verification' section: a table of rows
'| claim | value | source |'. A claim is a metric name, such as totalFiles or
orphanedFiles, and the value is the number that the document states. The check
builds the graph again, so a stale report on disk cannot hide drift.

A row of another table is a claim too. The table needs a Value column and a Source column, and
the Source cell of the row is exactly a graph report and a metric, each in a code span, as in
'dependency-graph.json', 'totalSourceFiles' (written with backticks). The value is the cell of
the Value column. A count in a Key metrics table is such a row, so it cannot go stale while the
gate passes. A table in a fenced code block has no such row.

A document passes, and is not read for claims, when one of its lines is exactly
${NO_VERIFICATION_MARKER}
(spaces at the ends of the line do not count). The marker must stand alone on its
line: a marker inside a sentence, a code span or a table cell does not count.
repo-tools map writes the line into each generated report. The config key
map.verificationMarker adds a second marker of this kind.

A path:N reference in a document, such as src/index.ts:160, must name a line that exists
in that file. When a code span with a symbol stands right before it ("handleAnalyze in
src/index.ts:160"), the symbol must be on that line, or on a line of the range path:N-M.
A path that names no file of the repository is not judged. Anchor on a symbol name, and keep a
line number only beside it.

Every problem is a failure: a folder with no Markdown file, a document without a
Verification section, a section without a row, an unknown claim, a metric that
the graph build declared unreliable, and a value that differs from the graph.

Options:
  --docs=<dir>         The folder of the documents (required). A relative path
                       is relative to the root and can start with ../. An
                       absolute path is used as given.
  --root=<path>        Project root (default: the current directory). An
                       argument that is not a flag also sets the root.
  --config=<path>      Config file, relative to the root (default:
                       repo-tools.config.json at the root, when it exists). The
                       check reads map.duplicateAllowlist and
                       map.verificationMarker from its 'map' section.
  --line-refs=<mode>   'lenient' (default): a path:N reference with no symbol is
                       judged for the file length only. 'strict': it fails
                       unless a backticked symbol stands right before it.
  --help, -h           Show this help.

The duplicate allowlist defaults to docs/architecture/duplicate-allowlist.json
and never comes from the --docs folder. The check writes nothing in the
repository. To write the measured values into a stale table, run repo-tools map.

Exit codes: 0 when every claim in every document matches. 1 when the root is not
a folder, when the docs folder does not exist or holds no Markdown file, when a
document cannot be read as UTF-8, when the repository has no source file or a
language the engine cannot read, on an unknown or invalid flag, and when any
problem above is found.
`;

/** The parsed command line. */
interface CheckOptions {
  root: string;
  docs: string | undefined;
  config: string | undefined;
  lineRefs: "lenient" | "strict";
}

/** Parses the arguments. A strict parser: an unknown flag, a missing value or a repeat throws. */
function parseCheckArgs(argv: readonly string[], cwd: string): CheckOptions {
  const options: CheckOptions = {
    root: cwd,
    docs: undefined,
    config: undefined,
    lineRefs: "lenient",
  };
  let rootSet = false;
  const setRoot = (value: string): void => {
    if (rootSet)
      throw new Error("the root is set twice (use --root=<path> or one positional path)");
    rootSet = true;
    options.root = value;
  };
  for (const arg of argv) {
    if (!arg.startsWith("-")) {
      setRoot(arg);
      continue;
    }
    const eq = arg.indexOf("=");
    const name = eq === -1 ? arg : arg.slice(0, eq);
    const value = eq === -1 ? undefined : arg.slice(eq + 1);
    if (name !== "--root" && name !== "--docs" && name !== "--config" && name !== "--line-refs") {
      throw new Error(`unknown flag '${name}' (see repo-tools check --help)`);
    }
    if (value === undefined || value === "") {
      throw new Error(`flag ${name} needs a value: ${name}=<value>`);
    }
    if (name === "--root") {
      setRoot(value);
    } else if (name === "--docs") {
      if (options.docs !== undefined) throw new Error("flag --docs is set twice");
      options.docs = value;
    } else if (name === "--line-refs") {
      if (value !== "lenient" && value !== "strict") {
        throw new Error("flag --line-refs takes 'lenient' or 'strict'");
      }
      options.lineRefs = value;
    } else {
      if (options.config !== undefined) throw new Error("flag --config is set twice");
      if (isAbsolutePath(value)) throw new Error(`flag --config ${ABSOLUTE_PATH_TEXT}`);
      options.config = value;
    }
  }
  return options;
}

const count = (n: number, noun: string): string => `${n} ${noun}${n === 1 ? "" : "s"}`;

/** The one line of a passing check. */
function passText(verdict: Verdict): string {
  const claims = `${count(verdict.claimsChecked, "claim")} in ${count(verdict.docsChecked, "document")}`;
  const optedOut =
    verdict.docsOptedOut > 0 ? `; ${count(verdict.docsOptedOut, "document")} opted out` : "";
  return `check passed: every claim matches the graph (${claims}${optedOut}).\n`;
}

/** Runs `repo-tools check` and returns the exit code. */
export async function run(argv: string[], io: Io): Promise<number> {
  if (wantsHelp(argv)) {
    io.stdout(CHECK_HELP);
    return 0;
  }
  let root: string | undefined;
  const stderr = (text: string): void => io.stderr(root ? maskRoot(text, root) : text);
  try {
    const options = parseCheckArgs(argv, process.cwd());
    root = resolve(options.root);
    if (!isDirectory(root)) throw new Error("the root <root> is not an existing directory");
    if (options.docs === undefined) throw new Error("flag --docs is required: --docs=<dir>");
    const config = mergeMapConfig({}, loadConfigFile(root, options.config));
    const label = isAbsolutePath(options.docs)
      ? "<docs>"
      : `<root>/${options.docs.replace(/\\/g, "/")}`;
    const docs = readDocs(resolve(root, options.docs), label);
    const measured = await collectMetrics(root, {
      allowlistPath: resolve(root, config.duplicateAllowlist),
      dispatchCalls: config.dispatchCalls,
      graph: config,
    });
    const markers = verificationMarkers(config.verificationMarker);
    const verdict = verifyDocs(docs, measured, markers);
    verdict.problems.push(
      ...checkLineRefs(docs, repoLineSource(root), markers, options.lineRefs === "strict"),
    );
    if (verdict.problems.length > 0) {
      stderr(`${verdict.problems.join("\n")}\n`);
      return 1;
    }
    io.stdout(passText(verdict));
    return 0;
  } catch (err) {
    stderr(`repo-tools check: ${err instanceof Error ? err.message : String(err)}\n`);
    return 1;
  }
}
