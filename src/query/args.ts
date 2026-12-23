/**
 * The command line of `repo-tools query` (design section 7).
 *
 * The parser is strict. An unknown command or flag, a missing or extra argument, a flag without
 * its value, a value on a flag that takes none, and two commands in one run each throw an error;
 * the run then exits 1. An error text names the flag, never the path value, so no path of the
 * user goes to standard error.
 */
import { ABSOLUTE_PATH_TEXT, isAbsolutePath } from "../config.ts";
import { ORDER_FORMATS, ORDER_SORTS, type OrderOptions } from "./order.ts";

/** The command of one run: a query that prints an answer, or a mode. */
export type QueryCommand =
  | { name: "dependents"; file: string }
  | { name: "symbol-users"; symbol: string }
  | { name: "is-public"; pkg: string; symbol: string }
  | { name: "node-safety"; pkg?: string }
  | { name: "cycles"; components?: boolean }
  | { name: "order"; options: OrderOptions }
  | { name: "emit" }
  | { name: "check-browser-safety" };

/** The parsed command line. */
export interface QueryOptions {
  command: QueryCommand;
  /** The project root (default: the current directory). */
  root: string;
  /** The config file, relative to the root. Absent: `repo-tools.config.json`, when it exists. */
  config?: string;
  /** The report folder, relative to the root. Absent: the config or the default applies. */
  out?: string;
  /** The Node runtime packages. Absent: the config or the default applies. */
  nodeRuntimes?: string[];
}

/** The mode flags, and the command that each one sets. */
const MODE_FLAGS: Readonly<Record<string, QueryCommand>> = {
  "--emit": { name: "emit" },
  "--check-browser-safety": { name: "check-browser-safety" },
};

/** The flags that take a value (`--name=<value>`). */
const VALUE_FLAGS = new Set(["--root", "--config", "--out", "--node-runtime"]);

/** The flags of `order`, and what each value sets. An empty value is an error before the call. */
const ORDER_FLAGS: Readonly<Record<string, (options: OrderOptions, value: string) => void>> = {
  "--limit": (options, value) => {
    if (!/^[1-9]\d*$/.test(value)) {
      throw new Error("flag --limit needs a whole number of 1 or more");
    }
    options.limit = Number(value);
  },
  "--format": (options, value) => {
    const format = ORDER_FORMATS.find((name) => name === value);
    if (!format) throw new Error(`flag --format needs one of: ${ORDER_FORMATS.join(", ")}`);
    options.format = format;
  },
  "--sort": (options, value) => {
    const sort = ORDER_SORTS.find((name) => name === value);
    if (!sort) throw new Error(`flag --sort needs one of: ${ORDER_SORTS.join(", ")}`);
    options.sort = sort;
  },
  "--status": (options, value) => {
    if (isAbsolutePath(value)) throw new Error(`flag --status ${ABSOLUTE_PATH_TEXT}`);
    options.status = value;
  },
  "--done": (options, value) => {
    options.done = list("--done", value);
  },
};

/** The words of each command, after its name, in the usage form. */
const COMMAND_USAGE: Readonly<Record<string, string>> = {
  dependents: "<file>",
  "symbol-users": "<symbol>",
  "is-public": "<pkg> <symbol>",
  "node-safety": "[pkg]",
  cycles: "",
  order: "",
};

/**
 * Makes the command `name` from its positional arguments `args`. Throws on an unknown command,
 * a missing argument or an extra argument.
 */
function makeCommand(name: string, args: readonly string[]): QueryCommand {
  const usage = COMMAND_USAGE[name];
  if (usage === undefined) {
    throw new Error(`unknown command '${name}' (see repo-tools query --help)`);
  }
  const [a, b] = args;
  const need = (count: number): void => {
    if (args.length < count) throw new Error(`${name} needs ${usage}`);
  };
  const atMost = (count: number): void => {
    if (args.length > count) {
      throw new Error(
        count === 0
          ? `${name} takes no more arguments; the root is a flag: --root=<dir>`
          : `${name} takes ${usage}, not more arguments`,
      );
    }
  };
  switch (name) {
    case "dependents":
      need(1);
      atMost(1);
      return { name, file: a as string };
    case "symbol-users":
      need(1);
      atMost(1);
      return { name, symbol: a as string };
    case "is-public":
      need(2);
      atMost(2);
      return { name, pkg: a as string, symbol: b as string };
    case "node-safety":
      atMost(1);
      return a === undefined ? { name } : { name, pkg: a };
    case "order":
      atMost(0);
      return { name, options: { units: false, format: "tsv" } };
    default:
      atMost(0);
      return { name: "cycles" };
  }
}

/** Splits a comma list. Throws on an empty item. */
function list(flag: string, value: string): string[] {
  const items = value.split(",");
  if (items.some((item) => item === "")) throw new Error(`flag ${flag} holds an empty item`);
  return items;
}

/**
 * Parses the query arguments. The first argument that is not a flag names the command; the next
 * ones are its arguments. Throws on any error of the command line.
 */
export function parseQueryArgs(argv: readonly string[], cwd: string): QueryOptions {
  let root: string | undefined;
  let config: string | undefined;
  let out: string | undefined;
  let nodeRuntimes: string[] | undefined;
  let mode: QueryCommand | undefined;
  let components = false;
  const orderOptions: OrderOptions = { units: false, format: "tsv" };
  let orderFlag: string | undefined;
  const words: string[] = [];
  for (const arg of argv) {
    if (!arg.startsWith("-")) {
      words.push(arg);
      continue;
    }
    const eq = arg.indexOf("=");
    const name = eq === -1 ? arg : arg.slice(0, eq);
    const value = eq === -1 ? undefined : arg.slice(eq + 1);
    if (name === "--components") {
      if (value !== undefined) throw new Error("flag --components takes no value");
      components = true;
      continue;
    }
    if (name === "--units") {
      if (value !== undefined) throw new Error("flag --units takes no value");
      orderOptions.units = true;
      orderFlag ??= name;
      continue;
    }
    const modeCommand = MODE_FLAGS[name];
    if (modeCommand !== undefined) {
      if (value !== undefined) throw new Error(`flag ${name} takes no value`);
      if (mode !== undefined) throw new Error("use one command or mode in a run");
      mode = modeCommand;
      continue;
    }
    const setOrder = ORDER_FLAGS[name];
    if (!VALUE_FLAGS.has(name) && setOrder === undefined) {
      throw new Error(`unknown flag '${name}' (see repo-tools query --help)`);
    }
    if (value === undefined || value === "") {
      throw new Error(`flag ${name} needs a value: ${name}=<value>`);
    }
    if (setOrder !== undefined) {
      setOrder(orderOptions, value);
      orderFlag ??= name;
    } else if (name === "--root") {
      if (root !== undefined) throw new Error("the root is set twice");
      root = value;
    } else if (name === "--config") {
      if (isAbsolutePath(value)) throw new Error(`flag --config ${ABSOLUTE_PATH_TEXT}`);
      config = value;
    } else if (name === "--out") {
      if (isAbsolutePath(value)) throw new Error(`flag --out ${ABSOLUTE_PATH_TEXT}`);
      out = value;
    } else {
      nodeRuntimes = list(name, value);
    }
  }
  const [first, ...rest] = words;
  let command: QueryCommand;
  if (mode !== undefined) {
    if (first !== undefined) {
      if (COMMAND_USAGE[first] !== undefined) throw new Error("use one command or mode in a run");
      throw new Error(`unknown command '${first}' (see repo-tools query --help)`);
    }
    command = mode;
  } else {
    if (first === undefined) {
      throw new Error("a command is missing (see repo-tools query --help)");
    }
    command = makeCommand(first, rest);
  }
  if (components) {
    if (command.name !== "cycles") throw new Error("flag --components applies to cycles only");
    command = { name: "cycles", components: true };
  }
  if (orderFlag !== undefined && command.name !== "order") {
    throw new Error(`flag ${orderFlag} applies to order only`);
  }
  if (orderOptions.sort === "headers" && !orderOptions.units) {
    throw new Error("flag --sort=headers applies with --units only");
  }
  if (orderOptions.done !== undefined && orderOptions.status === undefined) {
    throw new Error("flag --done applies with --status only");
  }
  if (command.name === "order") command = { name: "order", options: orderOptions };
  return {
    command,
    root: root ?? cwd,
    ...(config === undefined ? {} : { config }),
    ...(out === undefined ? {} : { out }),
    ...(nodeRuntimes === undefined ? {} : { nodeRuntimes }),
  };
}
