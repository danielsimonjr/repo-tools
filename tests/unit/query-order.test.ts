/**
 * `repo-tools query order` (design section 7.1): the files or the units of a graph, sorted by the
 * files that depend on them, with the groups of a cycle and the join of a state table.
 */
import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { run } from "../../src/query/index.ts";
import { makeTempDir } from "./temp.ts";

const made: string[] = [];
afterAll(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

type Files = Record<string, { to?: string[]; unit?: string }>;

/** A root with a graph of `files`, and the files `extra`. */
function root(files: Files, extra: Record<string, string> = {}): string {
  const dir = makeTempDir("query-order");
  made.push(dir);
  mkdirSync(join(dir, "docs", "architecture"), { recursive: true });
  const entries = Object.entries(files).map(([path, { to = [], unit }]) => [
    path,
    { internalDependencies: to.map((file) => ({ file, imports: [] })), ...(unit ? { unit } : {}) },
  ]);
  writeFileSync(
    join(dir, "docs", "architecture", "dependency-graph.json"),
    JSON.stringify({
      metadata: { schemaVersion: "2.0.0", language: "cpp" },
      modules: { src: Object.fromEntries(entries) },
    }),
  );
  for (const [rel, text] of Object.entries(extra)) writeFileSync(join(dir, rel), text);
  return dir;
}

async function order(dir: string, ...flags: string[]) {
  let out = "";
  let err = "";
  const code = await run(["order", `--root=${dir}`, ...flags], {
    stdout: (t) => {
      out += t;
    },
    stderr: (t) => {
      err += t;
    },
  });
  return { code, out, err, lines: out.replace(/\n$/, "").split("\n") };
}

/** base <- mid <- (top, two); lone. */
const CHAIN: Files = {
  "lone.ts": {},
  "top.ts": { to: ["mid.ts", "mid.ts"] },
  "two.ts": { to: ["mid.ts", "gone.ts"] },
  "mid.ts": { to: ["base.ts"] },
  "base.ts": {},
};

describe("the files of a graph", () => {
  test("the rows sort by transitive dependents, then direct, then path", async () => {
    const { code, lines } = await order(root(CHAIN));
    expect(code).toBe(0);
    expect(lines).toEqual([
      "path\tdirect\ttransitive\tneeds\tcycle\tcycleSize",
      "base.ts\t1\t3\t0\t\t",
      "mid.ts\t2\t2\t1\t\t",
      "lone.ts\t0\t0\t0\t\t",
      "top.ts\t0\t0\t2\t\t",
      "two.ts\t0\t0\t2\t\t",
    ]);
  });

  test("the members of a cycle have one group, and direct dependents separate them", async () => {
    const dir = root({
      "a.ts": { to: ["b.ts"] },
      "b.ts": { to: ["c.ts"] },
      "c.ts": { to: ["a.ts", "b.ts"] },
      "x.ts": { to: ["y.ts", "a.ts"] },
      "y.ts": { to: ["x.ts"] },
      "self.ts": { to: ["self.ts"] },
    });
    expect((await order(dir)).lines.slice(1)).toEqual([
      "a.ts\t2\t4\t2\t1\t3",
      "b.ts\t2\t4\t2\t1\t3",
      "c.ts\t1\t4\t2\t1\t3",
      "x.ts\t1\t1\t4\t2\t2",
      "y.ts\t1\t1\t4\t2\t2",
      "self.ts\t0\t0\t0\t3\t1",
    ]);
  });

  test("--limit and the formats", async () => {
    const dir = root(CHAIN);
    const json = JSON.parse((await order(dir, "--format=json", "--limit=1")).out);
    expect(json).toEqual({
      kind: "files",
      total: 5,
      cycles: [],
      rows: [{ path: "base.ts", direct: 1, transitive: 3, needs: 0, cycle: null, cycleSize: null }],
    });
    expect((await order(dir, "--format=md", "--limit=1")).lines).toEqual([
      "| path | direct | transitive | needs | cycle | cycleSize |",
      "| --- | --: | --: | --: | --: | --: |",
      "| `base.ts` | 1 | 3 | 0 |  |  |",
      "",
      "1 of 5 files.",
    ]);
  });
});

/**
 * Three units in one cycle: a.cpp uses c.h, b.cpp uses a.h, c.cpp uses b.h. Each header stands alone,
 * except that b.h includes a.h.
 */
const UNITS: Files = {
  "a.h": { unit: "a" },
  "a.cpp": { unit: "a", to: ["a.h", "c.h"] },
  "b.h": { unit: "b", to: ["a.h"] },
  "b.cpp": { unit: "b", to: ["b.h"] },
  "c.h": { unit: "c" },
  "c.cpp": { unit: "c", to: ["c.h", "b.h"] },
  "main.cpp": { unit: "main", to: ["b.h"] },
};

describe("the units of a graph", () => {
  test("a cycle gives one transitive count, and the count through headers separates its members", async () => {
    const { lines } = await order(root(UNITS), "--units");
    expect(lines).toEqual([
      "path\tdirect\ttransitive\tthroughHeaders\tneeds\tcycle\tcycleSize",
      "b\t2\t3\t2\t2\t1\t3",
      "a\t1\t3\t3\t2\t1\t3",
      "c\t1\t3\t1\t2\t1\t3",
      "main\t0\t0\t0\t3\t\t",
    ]);
  });

  test("a graph without units says that each file is a unit", async () => {
    const { err, lines } = await order(root(CHAIN), "--units");
    expect(err).toContain("this graph has no units");
    expect(lines[0]).toBe("path\tdirect\ttransitive\tneeds\tcycle\tcycleSize");
  });
});

describe("the join of a state table", () => {
  test("the open files come first, with the number of open files that they need", async () => {
    const dir = root(CHAIN, { "state.tsv": "base.ts\tdone\nmid.ts\tpartial\textra\n" });
    const { lines, err } = await order(dir, "--status=state.tsv");
    expect(lines).toEqual([
      "path\tdirect\ttransitive\tneeds\tcycle\tcycleSize\tstatus\topenNeeds",
      "mid.ts\t2\t2\t1\t\t\tpartial\t0",
      "lone.ts\t0\t0\t0\t\t\t\t0",
      "top.ts\t0\t0\t2\t\t\t\t1",
      "two.ts\t0\t0\t2\t\t\t\t1",
      "base.ts\t1\t3\t0\t\t\tdone\t0",
    ]);
    expect(err).toBe("");
  });

  test("a header line names the columns, --done names the states, and an unknown path is a warning", async () => {
    const table = "note\tstate\tfile\nx\tok\tbase.ts\ny\tskip\tmid.ts\nz\tok\told/gone.ts\n";
    const dir = root(CHAIN, { "state.tsv": table });
    const { lines, err } = await order(dir, "--status=state.tsv", "--done=ok,skip");
    expect(lines.slice(1).map((l) => l.split("\t")[0])).toEqual([
      "lone.ts",
      "top.ts",
      "two.ts",
      "base.ts",
      "mid.ts",
    ]);
    expect(err).toContain("1 path(s) of the state table are not in the graph: old/gone.ts");
    writeFileSync(join(dir, "repo-tools.config.json"), '{"query":{"doneStates":["ok","skip"]}}');
    expect((await order(dir, "--status=state.tsv")).lines).toEqual(lines);
  });

  test("a unit takes the state of its files, and it is open while one of them is open", async () => {
    const table = "a.h\tdone\na.cpp\tpartial\nb\tdone\nc.h\tdone\n";
    const { lines } = await order(root(UNITS, { "s.tsv": table }), "--units", "--status=s.tsv");
    expect(lines.slice(1).map((l) => l.split("\t").filter((_, i) => i === 0 || i > 6))).toEqual([
      ["a", "done, partial", "0"],
      ["main", "", "1"],
      ["b", "done", "1"],
      ["c", "done", "1"],
    ]);
  });
});

describe("the errors", () => {
  test("each bad command line exits 1 with its reason", async () => {
    const dir = root(CHAIN);
    const cases: [string[], string][] = [
      [["--limit=0"], "flag --limit needs a whole number of 1 or more"],
      [["--format=csv"], "flag --format needs one of: tsv, json, md"],
      [["--status=none.tsv"], "the state table <root>/none.tsv cannot be read"],
      [["--done=ok"], "flag --done applies with --status only"],
      [["--units=yes"], "flag --units takes no value"],
      [["extra"], "order takes no more arguments"],
    ];
    for (const [flags, message] of cases) {
      const { code, err } = await order(dir, ...flags);
      expect([flags, code, err]).toEqual([flags, 1, expect.stringContaining(message)]);
    }
    let err = "";
    const io = {
      stdout: () => {},
      stderr: (t: string) => {
        err += t;
      },
    };
    expect(await run(["cycles", `--root=${dir}`, "--units"], io)).toBe(1);
    expect(err).toContain("flag --units applies to order only");
  });
});

describe("the text of a cell", () => {
  const ODD: Files = {
    "base.h": {},
    "a\tb.h": { to: ["base.h"] },
    "c|d.h": { to: ["base.h"] },
  };

  test("tsv writes a tab and a line end in a path as \\t and \\n", async () => {
    const dir = root({ ...ODD, "e\nf.h": { to: ["base.h"] } });
    const { lines } = await order(dir);
    expect(lines).toHaveLength(5);
    for (const line of lines) expect(line.split("\t")).toHaveLength(6);
    expect(lines.map((l) => l.split("\t")[0])).toEqual([
      "path",
      "base.h",
      "a\\tb.h",
      "c|d.h",
      "e\\nf.h",
    ]);
  });

  test("md escapes the pipe in a path and in a state", async () => {
    const dir = root(ODD, { "s.tsv": "base.h\tdone | review\nc|d.h\topen\n" });
    const { lines } = await order(dir, "--format=md", "--status=s.tsv");
    expect(lines.find((l) => l.includes("base.h"))).toContain(
      "`base.h` | 2 | 2 | 0 |  |  | done \\| review | 0 |",
    );
    expect(lines.find((l) => l.includes("d.h"))).toContain("`c\\|d.h`");
    // Every row of the table has the cells of the head.
    const cells = (line: string): number => line.split(/(?<!\\)\|/).length;
    for (const line of lines.filter((l) => l.startsWith("|"))) expect(cells(line)).toBe(10);
  });
});

describe("a path that the state table lists twice", () => {
  test("two states for one path are an error that names the path", async () => {
    const dir = root(CHAIN, { "s.tsv": "base.ts\tdone\nmid.ts\topen\nbase.ts\topen\n" });
    const { code, err, out } = await order(dir, "--status=s.tsv");
    expect(code).toBe(1);
    expect(out).toBe("");
    expect(err).toContain("base.ts");
    expect(err).toContain('"done"');
    expect(err).toContain('"open"');
  });

  test("the same path with a backslash is the same path", async () => {
    const dir = root(
      { "src/a.h": {}, "src/b.h": { to: ["src/a.h"] } },
      { "s.tsv": "src/a.h\tdone\nsrc\\a.h\topen\n" },
    );
    expect((await order(dir, "--status=s.tsv")).code).toBe(1);
  });

  test("the same state twice is no error", async () => {
    const dir = root(CHAIN, { "s.tsv": "base.ts\tdone\nbase.ts\tdone\n" });
    const { code, lines } = await order(dir, "--status=s.tsv");
    expect(code).toBe(0);
    expect(lines.find((l) => l.startsWith("base.ts"))).toContain("done");
  });
});

describe("the key of the order", () => {
  const paths = (lines: string[]): string[] =>
    lines.slice(1).map((l) => l.split("\t")[0] as string);

  test("--sort=transitive is the default order, and --sort=direct puts the direct dependents first", async () => {
    const dir = root(CHAIN);
    const plain = await order(dir);
    expect((await order(dir, "--sort=transitive")).lines).toEqual(plain.lines);
    expect(paths(plain.lines)).toEqual(["base.ts", "mid.ts", "lone.ts", "top.ts", "two.ts"]);
    expect(paths((await order(dir, "--sort=direct")).lines)).toEqual([
      "mid.ts",
      "base.ts",
      "lone.ts",
      "top.ts",
      "two.ts",
    ]);
  });

  test("--sort=headers orders the units of a cycle by the count through headers", async () => {
    const dir = root(UNITS);
    expect(paths((await order(dir, "--units")).lines)).toEqual(["b", "a", "c", "main"]);
    expect(paths((await order(dir, "--units", "--sort=headers")).lines)).toEqual([
      "a",
      "b",
      "c",
      "main",
    ]);
  });

  test("a tie goes to the other counts, and then to the path", async () => {
    // zc: 3 dependents, 1 through headers. q: 2 dependents, 2 through headers.
    const dir = root({
      "zc.h": { unit: "zc" },
      "ma.h": { unit: "ma" },
      "ma.cpp": { unit: "ma", to: ["zc.h"] },
      "mb.h": { unit: "mb" },
      "mb.cpp": { unit: "mb", to: ["ma.h"] },
      "mc.cpp": { unit: "mc", to: ["mb.h"] },
      "q.h": { unit: "q" },
      "p1.cpp": { unit: "p1", to: ["q.h"] },
      "p2.cpp": { unit: "p2", to: ["q.h"] },
    });
    expect(paths((await order(dir, "--units")).lines)).toEqual([
      "zc",
      "q",
      "ma",
      "mb",
      "mc",
      "p1",
      "p2",
    ]);
    expect(paths((await order(dir, "--units", "--sort=headers")).lines)).toEqual([
      "q",
      "zc",
      "ma",
      "mb",
      "mc",
      "p1",
      "p2",
    ]);
  });

  test("--sort=headers needs --units, and units in the graph", async () => {
    const dir = root(CHAIN);
    const flat = await order(dir, "--sort=headers");
    expect(flat.code).toBe(1);
    expect(flat.err).toContain("--sort=headers");
    expect(flat.err).toContain("--units");
    const noUnits = await order(dir, "--units", "--sort=headers");
    expect(noUnits.code).toBe(1);
    expect(noUnits.err).toContain("throughHeaders");
    expect(noUnits.out).toBe("");
    const bad = await order(dir, "--sort=size");
    expect(bad.code).toBe(1);
    expect(bad.err).toContain("flag --sort needs one of: transitive, headers, direct");
  });

  test("the open rows still come first", async () => {
    const dir = root(CHAIN, { "s.tsv": "mid.ts\tdone\nbase.ts\topen\n" });
    const { lines } = await order(dir, "--status=s.tsv", "--sort=direct");
    expect(paths(lines)).toEqual(["base.ts", "lone.ts", "top.ts", "two.ts", "mid.ts"]);
  });

  test("a stray argument says where the root goes", async () => {
    const { code, err } = await order(root(CHAIN), "src");
    expect(code).toBe(1);
    expect(err).toContain("order takes no more arguments");
    expect(err).toContain("--root=<dir>");
  });
});

describe("a large cycle", () => {
  test("the open needs of the members of a cycle count the other members and the files below", async () => {
    const dir = root(
      {
        "a.h": { to: ["b.h", "low.h"] },
        "b.h": { to: ["c.h"] },
        "c.h": { to: ["a.h"] },
        "x.h": { to: ["a.h"] },
        "low.h": {},
      },
      { "s.tsv": "a.h\tdone\nb.h\topen\nc.h\tdone\nlow.h\topen\n" },
    );
    const { lines } = await order(dir, "--status=s.tsv", "--format=json");
    const rows = JSON.parse(lines.join("\n")).rows as { path: string; openNeeds: number }[];
    const open = Object.fromEntries(rows.map((r) => [r.path, r.openNeeds]));
    // a needs b and low (open); b needs low; c needs b and low; x needs b and low.
    expect(open).toEqual({ "a.h": 2, "b.h": 1, "c.h": 2, "x.h": 2, "low.h": 0 });
  });

  test("four times the files need about four times the time", async () => {
    const ring = (n: number): Files =>
      Object.fromEntries(
        Array.from({ length: n }, (_, i) => [`f${i}.h`, { to: [`f${(i + 1) % n}.h`] }]),
      );
    const best = async (n: number): Promise<number> => {
      const dir = root(ring(n));
      let least = Number.POSITIVE_INFINITY;
      for (let run = 0; run < 3; run++) {
        const start = performance.now();
        await order(dir, "--limit=1");
        least = Math.min(least, performance.now() - start);
      }
      return Math.max(least, 1);
    };
    // The count of each member comes from one walk of the component, so the time is not a square.
    expect((await best(2400)) / (await best(600))).toBeLessThan(10);
  });
});
