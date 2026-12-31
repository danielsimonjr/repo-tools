/**
 * Command-line dispatch for `repo-tools` (design section 3).
 *
 * This module parses the first argument, prints the global help and version,
 * and calls the subcommand entry. A subcommand module never imports this file.
 */
import pkg from "../package.json" with { type: "json" };
import { API_HELP, run as runApi } from "./api/index.ts";
import { CHECK_HELP, run as runCheck } from "./check/index.ts";
import { CHUNK_HELP, run as runChunk } from "./chunk/index.ts";
import { CLONES_HELP, run as runClones } from "./clones/index.ts";
import { HELP as compressHelp, run as compressRun } from "./compress/index.ts";
import { DOCS_HELP, run as runDocs } from "./docs/index.ts";
import { languageNames } from "./docs/languages.ts";
import type { Io } from "./io-types.ts";
import { DEPGRAPH_DEPRECATION, MAP_HELP, runMap } from "./map/command.ts";
import { supportedNames } from "./map/discovery.ts";
import { PRIVACY_HELP, run as runPrivacy } from "./privacy/index.ts";
import { QUERY_HELP, run as runQuery } from "./query/index.ts";
import { run as runSte, STE_HELP } from "./ste/index.ts";

export type { Io } from "./io-types.ts";

/** One subcommand: its one-line summary, its help text and its entry. */
interface Subcommand {
  summary: string;
  help: string;
  /** Absent until the subcommand is built. */
  run?: (argv: string[], io: Io) => Promise<number>;
}

const REGISTRY = {
  map: {
    summary: `Write the dependency graph and the architecture reports of a ${supportedNames("or")} repository.`,
    help: MAP_HELP,
    run: (argv: string[], io: Io) => runMap(argv, io, "map"),
  },
  depgraph: {
    summary: "Deprecated alias of map (through 2.x).",
    help: `${DEPGRAPH_DEPRECATION}

${MAP_HELP}`,
    run: (argv: string[], io: Io) => runMap(argv, io, "depgraph"),
  },
  check: {
    summary: "Check the Verification tables of Markdown documents against a fresh graph.",
    help: CHECK_HELP,
    run: runCheck,
  },
  docs: {
    summary: `Measure, stub and gate the doc comments of ${languageNames("and")} source.`,
    help: DOCS_HELP,
    run: runDocs,
  },
  chunk: {
    summary: "Split a large file into chunks, merge the chunks back, or show changed chunks.",
    help: CHUNK_HELP,
    run: runChunk,
  },
  compress: {
    summary: "Write a compact copy of a file for a model context, or restore it.",
    help: compressHelp,
    run: compressRun,
  },
  query: {
    summary: "Answer structural questions from the depgraph reports, or write derived reports.",
    help: QUERY_HELP,
    run: runQuery,
  },
  ste: {
    summary: "Check Markdown or docstring prose against Simplified Technical English.",
    help: STE_HELP,
    run: runSte,
  },
  clones: {
    summary: "List the functions of a repository and find the functions that copy each other.",
    help: CLONES_HELP,
    run: runClones,
  },
  privacy: {
    summary: "Stop secrets, user paths and other private data before a commit or a push.",
    help: PRIVACY_HELP,
    run: (argv: string[], io: Io) => runPrivacy(argv, io),
  },
  api: {
    summary: "Write or check a reference page for each public export of a TypeScript repository.",
    help: API_HELP,
    run: runApi,
  },
} satisfies Record<string, Subcommand>;

/** The name of a subcommand of the registry, for example `map` or `chunk`. */
export type SubcommandName = keyof typeof REGISTRY;

/** The subcommand names, in help order. */
export const SUBCOMMANDS = Object.keys(REGISTRY) as readonly SubcommandName[];

function isSubcommand(name: string): name is SubcommandName {
  return Object.hasOwn(REGISTRY, name);
}

function usage(): string {
  const width = Math.max(...SUBCOMMANDS.map((n) => n.length));
  const rows = SUBCOMMANDS.map((n) => `  ${n.padEnd(width)}  ${REGISTRY[n].summary}`);
  return [
    "Usage: repo-tools <subcommand> [options]",
    "",
    "Subcommands:",
    ...rows,
    "",
    "Global options:",
    "  -h, --help  Show this help.",
    "  --version   Show the version.",
    "",
    "Run 'repo-tools <subcommand> --help' for the options of one subcommand.",
    "",
  ].join("\n");
}

/**
 * Runs the CLI and returns the process exit code.
 *
 * @param argv - The arguments after the program name.
 * @param io - Where to write normal output and error output.
 */
export async function main(argv: readonly string[], io: Io): Promise<number> {
  const [first, ...rest] = argv;
  if (first === undefined || first === "--help" || first === "-h") {
    io.stdout(usage());
    return 0;
  }
  if (first === "--version") {
    io.stdout(`${pkg.version}\n`);
    return 0;
  }
  if (!isSubcommand(first)) {
    io.stderr(`repo-tools: unknown subcommand or option '${first}'\n\n${usage()}`);
    return 1;
  }
  const sub: Subcommand = REGISTRY[first];
  if (rest.includes("--help") || rest.includes("-h")) {
    io.stdout(`repo-tools ${first}: ${sub.summary}\n\n${sub.help}`);
    return 0;
  }
  if (!sub.run) {
    io.stderr(`repo-tools ${first}: not implemented in this build\n`);
    return 1;
  }
  return sub.run(rest, io);
}
