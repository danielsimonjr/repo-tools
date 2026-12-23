/**
 * `repo-tools query order` (design section 7.1): the files or the units of the core graph, sorted
 * by the files that depend on them. The first rows are the files that most of the repository needs.
 *
 * The members of a cycle reach the same files, so they share one count of transitive dependents.
 * In a report on units, the count through headers separates them: it follows include lines only
 * and does not go from a header to its source file.
 */
import { readFileSync } from "node:fs";
import { resolveUnderRoot } from "../config.ts";
import type { Io } from "../io-types.ts";
import { stronglyConnectedComponents } from "../map/cycles.ts";
import { unitEdges } from "../map/units.ts";
import { compareCodeUnits, sortCodeUnits } from "../sort.ts";
import { buildForward, fileEntriesOf } from "./graph.ts";
import type { QueryInput } from "./load.ts";

/** The forms of the report. */
export const ORDER_FORMATS = ["tsv", "json", "md"] as const;

/** The keys of the order: the first count that the rows sort by. */
export const ORDER_SORTS = ["transitive", "headers", "direct"] as const;

/** The options of `order`. */
export interface OrderOptions {
  /** True for one row for each unit. */
  units: boolean;
  format: (typeof ORDER_FORMATS)[number];
  /** The first key of the order. Absent: `transitive`. */
  sort?: (typeof ORDER_SORTS)[number];
  /** The most rows. Absent: every row. */
  limit?: number;
  /** A tab-separated table of path and state, relative to the root. */
  status?: string;
  /** The states of a finished file. Absent: `query.doneStates`, then `done`. */
  done?: readonly string[];
}

/** One row of the report. */
interface OrderRow {
  path: string;
  /** The files that import this one. */
  direct: number;
  /** The files that import this one, also over other files. */
  transitive: number;
  /** The units with a file that includes this unit over include lines only. Units only. */
  throughHeaders?: number;
  /** The files that this one imports, also over other files. */
  needs: number;
  /** The number of its cyclic component. 1 is the largest component. */
  cycle: number | null;
  cycleSize: number | null;
  /** The states that the table gives, joined by a comma. Empty for a path without a state. */
  status?: string;
  /** The needed files that are open. */
  openNeeds?: number;
}

/** The nodes that a node needs: the nodes below it, and the other members of its component. */
interface Needs {
  down: readonly number[];
  peers: readonly number[];
  self: number;
}

/** A graph with a number for each node, for a fast walk. */
class Walker {
  private readonly targets: number[][];
  private readonly seen: Uint32Array;
  private run = 0;

  constructor(edges: ReadonlyMap<string, Iterable<string>>, nodes: ReadonlyMap<string, number>) {
    this.targets = [...edges.values()].map((to) => [...to].map((t) => nodes.get(t) as number));
    this.seen = new Uint32Array(this.targets.length);
  }

  /** The nodes that `starts` reach, without the starts. */
  reach(starts: readonly number[]): number[] {
    this.run++;
    const found: number[] = [];
    const queue = [...starts];
    for (const start of starts) this.seen[start] = this.run;
    for (let node = queue.pop(); node !== undefined; node = queue.pop()) {
      for (const next of this.targets[node] as number[]) {
        if (this.seen[next] === this.run) continue;
        this.seen[next] = this.run;
        found.push(next);
        queue.push(next);
      }
    }
    return found;
  }
}

/** The reverse of `edges`: each node to the nodes that depend on it. The nodes keep their order. */
function reverse(edges: ReadonlyMap<string, ReadonlySet<string>>): Map<string, Set<string>> {
  const back = new Map([...edges.keys()].map((node) => [node, new Set<string>()] as const));
  for (const [node, targets] of edges) for (const t of targets) back.get(t)?.add(node);
  return back;
}

/** The number of each node of `edges`. */
const numbersOf = (edges: ReadonlyMap<string, unknown>): Map<string, number> =>
  new Map([...edges.keys()].map((node, i) => [node, i] as const));

/** Each member of a cyclic component to the number and the size of the component. */
function cycleGroups(edges: ReadonlyMap<string, ReadonlySet<string>>): {
  sizes: number[];
  of: Map<string, number>;
  components: string[][];
} {
  const lists = new Map([...edges].map(([node, targets]) => [node, [...targets]] as const));
  const components = stronglyConnectedComponents(lists).sort(
    (a, b) => b.length - a.length || compareCodeUnits(a[0] as string, b[0] as string),
  );
  return {
    sizes: components.map((c) => c.length),
    components,
    of: new Map(components.flatMap((c, i) => c.map((node) => [node, i + 1] as const))),
  };
}

/** The rows of the graph `edges`, in graph order. */
function rowsOf(edges: ReadonlyMap<string, ReadonlySet<string>>): {
  rows: OrderRow[];
  sizes: number[];
  needs: Map<string, Needs>;
} {
  const numbers = numbersOf(edges);
  const back = reverse(edges);
  const users = new Walker(back, numbers);
  const targets = new Walker(edges, numbers);
  const { sizes, of, components } = cycleGroups(edges);
  const needs = new Map<string, Needs>();
  // The members of a cyclic component reach each other and the same outer nodes, so one walk of
  // the component gives the counts of all of its members.
  const groups = new Map<number, { members: number[]; down: number[]; up: number }>();
  const rows = [...numbers].map(([path, i]): OrderRow => {
    const cycle = of.get(path) ?? null;
    let transitive: number;
    let needed: number;
    if (cycle === null) {
      const down = targets.reach([i]);
      needs.set(path, { down, peers: [], self: i });
      [transitive, needed] = [users.reach([i]).length, down.length];
    } else {
      let group = groups.get(cycle);
      if (!group) {
        const members = (components[cycle - 1] as string[]).map(
          (node) => numbers.get(node) as number,
        );
        group = { members, down: targets.reach(members), up: users.reach(members).length };
        groups.set(cycle, group);
      }
      needs.set(path, { down: group.down, peers: group.members, self: i });
      const others = group.members.length - 1;
      [transitive, needed] = [group.up + others, group.down.length + others];
    }
    const importers = back.get(path) as Set<string>;
    return {
      path,
      direct: importers.size - (importers.has(path) ? 1 : 0),
      transitive,
      needs: needed,
      cycle,
      cycleSize: cycle === null ? null : (sizes[cycle - 1] as number),
    };
  });
  return { rows, sizes, needs };
}

/** Each unit to the number of other units with a file that reaches it over include lines only. */
function throughHeaders(
  files: ReadonlyMap<string, ReadonlySet<string>>,
  unitOf: ReadonlyMap<string, string>,
): Map<string, number> {
  const numbers = numbersOf(files);
  const units = [...files.keys()].map((path) => unitOf.get(path) as string);
  const members = new Map<string, number[]>();
  units.forEach((unit, i) => {
    members.set(unit, [...(members.get(unit) ?? []), i]);
  });
  const users = new Walker(reverse(files), numbers);
  return new Map(
    [...members].map(([unit, own]) => [unit, new Set(users.reach(own).map((i) => units[i])).size]),
  );
}

/** The path columns and the state columns that a header line can name. */
const PATH_COLUMNS = new Set(["path", "file", "unit"]);
const STATE_COLUMNS = new Set(["state", "status"]);

/**
 * Reads a table of path and state. A header line that names both columns sets their places.
 * Without it, the path is the first column and the state is the second one.
 */
function readStates(input: QueryInput, rel: string): Map<string, string> {
  let text: string;
  try {
    text = readFileSync(resolveUnderRoot(input.root, rel), "utf8");
  } catch {
    throw new Error(`the state table <root>/${rel.replace(/\\/g, "/")} cannot be read`);
  }
  const lines = text.split(/\r?\n/).filter((line) => line.trim() !== "");
  const head = (lines[0] ?? "").split("\t").map((cell) => cell.trim().toLowerCase());
  const named = [PATH_COLUMNS, STATE_COLUMNS].map((names) => head.findIndex((c) => names.has(c)));
  const hasHead = named.every((column) => column !== -1);
  const [pathColumn, stateColumn] = (hasHead ? named : [0, 1]) as [number, number];
  const states = new Map<string, string>();
  for (const line of hasHead ? lines.slice(1) : lines) {
    const cells = line.split("\t").map((cell) => cell.trim());
    const path = (cells[pathColumn] ?? "").replace(/\\/g, "/");
    if (path === "") continue;
    const state = cells[stateColumn] ?? "";
    const before = states.get(path);
    if (before !== undefined && before !== state) {
      throw new Error(
        `the state table <root>/${rel.replace(/\\/g, "/")} lists the path ${path} twice, with the states "${before}" and "${state}"`,
      );
    }
    states.set(path, state);
  }
  return states;
}

/** The most unknown paths of a state table that the warning names. */
const UNKNOWN_PATHS = 5;

/**
 * Adds the states of the table to `rows`, which are in graph order. Also returns the paths of the
 * open rows: a row is open when it has no state, or a state that is not in `done`.
 */
function joinStates(
  input: QueryInput,
  table: string,
  done: ReadonlySet<string>,
  rows: OrderRow[],
  needs: ReadonlyMap<string, Needs>,
  unitOf: ReadonlyMap<string, string> | null,
  io: Io,
): { rows: OrderRow[]; open: Set<string> } {
  const numbers = new Map(rows.map((row, i) => [row.path, i] as const));
  const found = rows.map(() => new Set<string>());
  const unknown: string[] = [];
  for (const [path, state] of readStates(input, table)) {
    const at = numbers.get(path) ?? numbers.get(unitOf?.get(path) ?? "");
    if (at === undefined) unknown.push(path);
    else found[at]?.add(state);
  }
  if (unknown.length > 0) {
    const rest = unknown.length - UNKNOWN_PATHS;
    io.stderr(
      `Warning: ${unknown.length} path(s) of the state table are not in the graph: ` +
        `${unknown.slice(0, UNKNOWN_PATHS).join(", ")}${rest > 0 ? ` and ${rest} more` : ""}\n`,
    );
  }
  const isOpen = found.map((states) => states.size === 0 || [...states].some((s) => !done.has(s)));
  // The lists of a component are shared, so each one is counted once.
  const counted = new Map<readonly number[], number>();
  const openIn = (list: readonly number[]): number => {
    let count = counted.get(list);
    if (count === undefined) {
      count = list.filter((n) => isOpen[n]).length;
      counted.set(list, count);
    }
    return count;
  };
  const openNeeds = (path: string): number => {
    const need = needs.get(path);
    if (!need) return 0;
    const peers = need.peers.length === 0 ? 0 : openIn(need.peers) - (isOpen[need.self] ? 1 : 0);
    return openIn(need.down) + peers;
  };
  return {
    rows: rows.map((row, i) => ({
      ...row,
      status: sortCodeUnits([...(found[i] as Set<string>)]).join(", "),
      openNeeds: openNeeds(row.path),
    })),
    open: new Set(rows.filter((_, i) => isOpen[i]).map((row) => row.path)),
  };
}

/** How a control character shows in a cell. A table has one row on one line. */
const ESCAPES: Readonly<Record<string, string>> = { "\t": "\\t", "\n": "\\n", "\r": "\\r" };

/** The text of a cell. An absent value is empty. A tab and a line end are written as `\t` and `\n`. */
const cell = (value: string | number | null | undefined): string =>
  String(value ?? "").replace(/[\t\n\r]/g, (c) => ESCAPES[c] as string);

/** The text of a cell of a Markdown table: a pipe is escaped. */
const mdCell = (value: string | number | null | undefined): string =>
  cell(value).replaceAll("|", "\\|");

/** The order of the rows for each key: the counts to compare, in turn, and then the path. */
const SORT_COUNTS: Readonly<Record<(typeof ORDER_SORTS)[number], readonly (keyof OrderRow)[]>> = {
  transitive: ["transitive", "direct"],
  headers: ["throughHeaders", "transitive", "direct"],
  direct: ["direct", "transitive", "throughHeaders"],
};

/** Sorts by the key, then by the other counts, then by path. A larger count comes first. */
function byCounts(sort: (typeof ORDER_SORTS)[number]): (a: OrderRow, b: OrderRow) => number {
  const counts = SORT_COUNTS[sort];
  return (a, b) => {
    for (const count of counts) {
      const diff =
        ((b[count] as number | undefined) ?? 0) - ((a[count] as number | undefined) ?? 0);
      if (diff !== 0) return diff;
    }
    return compareCodeUnits(a.path, b.path);
  };
}

/** `order`: writes the report to standard output. */
export function order(
  input: QueryInput,
  options: OrderOptions,
  doneStates: readonly string[],
  io: Io,
): number {
  const entries = fileEntriesOf(input.graph);
  const files = buildForward(entries, new Set(entries.map(([path]) => path)));
  const hasUnits = entries.some(([, entry]) => entry.unit !== undefined);
  if (options.units && !hasUnits) {
    io.stderr("Note: this graph has no units, so each file is a unit.\n");
  }
  const unitOf =
    options.units && hasUnits
      ? new Map(entries.map(([path, entry]) => [path, entry.unit ?? path] as const))
      : null;
  const { sizes, needs, ...graph } = rowsOf(unitOf ? unitEdges(files, unitOf) : files);
  let { rows } = graph;
  const sort = options.sort ?? "transitive";
  if (sort === "headers" && !unitOf) {
    throw new Error(
      "--sort=headers needs the column throughHeaders, which only a unit report of a graph with units has: use --units on a C or C++ graph",
    );
  }
  if (unitOf) {
    const counts = throughHeaders(files, unitOf);
    rows = rows.map(({ path, direct, transitive, ...rest }) => {
      return { path, direct, transitive, throughHeaders: counts.get(path) ?? 0, ...rest };
    });
  }
  let open = new Set<string>();
  if (options.status !== undefined) {
    const done = new Set(options.done ?? doneStates);
    ({ rows, open } = joinStates(input, options.status, done, rows, needs, unitOf, io));
  }
  const byKey = byCounts(sort);
  rows.sort((a, b) => Number(open.has(b.path)) - Number(open.has(a.path)) || byKey(a, b));
  const shown = rows.slice(0, options.limit ?? rows.length);
  const kind = options.units ? "units" : "files";
  if (options.format === "json") {
    const cycles = sizes.map((size, i) => ({ cycle: i + 1, size }));
    io.stdout(`${JSON.stringify({ kind, total: rows.length, cycles, rows: shown }, null, 2)}\n`);
    return 0;
  }
  const columns = Object.keys(rows[0] ?? { path: "" }) as (keyof OrderRow)[];
  if (options.format === "tsv") {
    const lines = shown.map((row) => columns.map((c) => cell(row[c])).join("\t"));
    io.stdout(`${[columns.join("\t"), ...lines].join("\n")}\n`);
    return 0;
  }
  const isText = (column: string): boolean => column === "path" || column === "status";
  const lines = [
    `| ${columns.join(" | ")} |`,
    `| ${columns.map((c) => (isText(c) ? "---" : "--:")).join(" | ")} |`,
    ...shown.map(
      (row) =>
        `| ${columns.map((c) => (c === "path" ? `\`${mdCell(row.path)}\`` : mdCell(row[c]))).join(" | ")} |`,
    ),
    "",
    `${shown.length} of ${rows.length} ${kind}.`,
  ];
  io.stdout(`${lines.join("\n")}\n`);
  return 0;
}
