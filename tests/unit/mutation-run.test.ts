/**
 * The mutation runner (`scripts/mutation-run.ts`): the list format, the verdicts, one small run
 * on a toy repository, and the validity of the mutant list of `src/privacy`. The mutation run
 * itself, which starts the privacy tests once for each mutant, is not part of this suite. The
 * validity check of the list (`bun run mutants:privacy -- --check`) is also a step of CI.
 */
import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { auditMutations } from "../../scripts/fix-ledger-audit.ts";
import {
  allTests,
  checkList,
  judgeRows,
  type MutantList,
  MutantListError,
  parseMutantList,
  passes,
  renderOutcomes,
  splitByPlatform,
  toMutations,
} from "../../scripts/mutation-run.ts";
import { SLOW_TEST_TIMEOUT_MS } from "./slow-test.ts";
import { makeTempDir } from "./temp.ts";

const root = join(import.meta.dir, "../..");
const made: string[] = [];
afterAll(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

/** The smallest valid list, with changes. */
const listText = (over: Record<string, unknown> = {}, mutantOver: Record<string, unknown> = {}) =>
  JSON.stringify({
    name: "toy",
    tests: ["tests/unit/a.test.ts"],
    mutants: [
      {
        id: "T1",
        class: "one class",
        defect: "one returns zero again",
        edits: [{ file: "src/a.ts", find: "=> 1;", replace: "=> 0;" }],
        ...mutantOver,
      },
    ],
    ...over,
  });

describe("parseMutantList", () => {
  test("reads a valid list", () => {
    const list = parseMutantList(listText());
    expect(list.name).toBe("toy");
    expect(list.mutants.map((m) => m.id)).toEqual(["T1"]);
    expect(allTests(list)).toEqual(["tests/unit/a.test.ts"]);
  });

  test("names the mutant in each error", () => {
    const bad = (mutantOver: Record<string, unknown>, message: RegExp) =>
      expect(() => parseMutantList(listText({}, mutantOver))).toThrow(message);
    bad({ defect: "short" }, /T1: defect/);
    bad({ edits: [] }, /T1: edits/);
    bad({ edits: [{ file: "../a.ts", find: "a", replace: "b" }] }, /T1: edit 1: file/);
    bad({ edits: [{ file: "/a.ts", find: "a", replace: "b" }] }, /T1: edit 1: file/);
    bad({ edits: [{ file: "src\\a.ts", find: "a", replace: "b" }] }, /T1: edit 1: file/);
    bad({ edits: [{ file: "a.ts", find: "", replace: "b" }] }, /T1: edit 1: find/);
    bad({ edits: [{ file: "a.ts", find: "a" }] }, /T1: edit 1: replace/);
    bad({ edits: [{ file: "a.ts", find: "a", replace: "b", extra: 1 }] }, /unknown key 'extra'/);
    bad({ equivalent: "too short" }, /T1: equivalent/);
    bad({ platforms: ["plan9"] }, /T1: platforms/);
    bad({ tets: ["a"] }, /T1: unknown key 'tets'/);
    bad({ tests: [] }, /T1: tests/);
  });

  test("refuses a list that is not valid", () => {
    expect(() => parseMutantList("{ nope")).toThrow(MutantListError);
    expect(() => parseMutantList("[]")).toThrow(/must be an object/);
    expect(() => parseMutantList(listText({ name: "" }))).toThrow(/needs a name/);
    expect(() => parseMutantList(listText({ mutants: [] }))).toThrow(/no mutants/);
    expect(() => parseMutantList(listText({ tests: [] }))).toThrow(/tests/);
    expect(() => parseMutantList(listText({ extra: 1 }))).toThrow(/unknown key 'extra'/);
  });

  test("refuses two mutants with one id", () => {
    const one = JSON.parse(listText()).mutants[0];
    expect(() => parseMutantList(listText({ mutants: [one, one] }))).toThrow(
      /T1: the id occurs twice/,
    );
  });
});

describe("the platform split and the test files", () => {
  const list = parseMutantList(
    listText(
      {},
      {
        platforms: ["linux"],
        tests: ["tests/unit/b.test.ts"],
      },
    ),
  );
  test("a mutant runs only on its platforms", () => {
    expect(splitByPlatform(list.mutants, "linux").run).toHaveLength(1);
    const off = splitByPlatform(list.mutants, "win32");
    expect(off.run).toHaveLength(0);
    expect(off.skipped.map((m) => m.id)).toEqual(["T1"]);
  });

  test("the baseline holds the files of the list and of each mutant, once each", () => {
    expect(allTests(list)).toEqual(["tests/unit/a.test.ts", "tests/unit/b.test.ts"]);
    expect(toMutations(list, list.mutants)[0]?.own).toEqual(["tests/unit/b.test.ts"]);
  });
});

describe("judging the rows", () => {
  const list: MutantList = parseMutantList(
    JSON.stringify({
      name: "toy",
      tests: ["tests/unit/a.test.ts"],
      mutants: ["K", "S", "E", "B", "X", "P"].map((id) => ({
        id,
        class: "c",
        defect: "a defect of ten letters",
        edits: [{ file: "src/a.ts", find: "a", replace: "b" }],
        ...(id === "E" || id === "B" ? { equivalent: "the behavior does not change at all" } : {}),
        ...(id === "P" ? { platforms: ["aix"] } : {}),
      })),
    }),
  );
  const row = (fix: string, verdict: "caught-by-own" | "uncaught" | "error") => ({
    fix,
    defect: "d",
    verdict,
    failing: verdict === "caught-by-own" ? ["a > t"] : [],
    ...(verdict === "error" ? { reason: "no failing test failed an assertion" } : {}),
  });

  test("tells a kill, a survivor, an equivalent mutant, a stale claim, an error and a skip apart", () => {
    const ran = splitByPlatform(list.mutants, "linux");
    const outcomes = judgeRows(
      list,
      [
        row("K", "caught-by-own"),
        row("S", "uncaught"),
        row("E", "uncaught"),
        row("B", "caught-by-own"),
        row("X", "error"),
      ],
      ran.skipped,
    );
    expect(outcomes.map((o) => [o.id, o.result])).toEqual([
      ["K", "killed"],
      ["S", "survived"],
      ["E", "equivalent"],
      ["B", "equivalent-but-killed"],
      ["X", "error"],
      ["P", "skipped"],
    ]);
    expect(passes(outcomes)).toBe(false);
    // Each of the failing results alone fails the run.
    for (const bad of ["survived", "equivalent-but-killed", "error"]) {
      expect(passes(outcomes.filter((o) => o.result === "killed" || o.result === bad))).toBe(false);
    }
    expect(
      passes(outcomes.filter((o) => ["killed", "equivalent", "skipped"].includes(o.result))),
    ).toBe(true);
  });

  test("the record holds the counts, and no date", () => {
    const outcomes = judgeRows(list, [row("K", "caught-by-own"), row("S", "uncaught")], []);
    const text = renderOutcomes(list, outcomes);
    expect(text).toContain("| K | c | killed | `a > t` |");
    expect(text).toContain("| S | c | SURVIVED |");
    expect(text).toContain("2 mutants: 1 killed, 0 equivalent, 0 skipped, 1 survived");
    expect(text).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(text.endsWith("\n")).toBe(true);
  });
});

describe("a run on a toy repository: only an assertion is a kill", () => {
  function toy(): string {
    const dir = makeTempDir("mutation-toy");
    made.push(dir);
    const files: Record<string, string> = {
      "package.json": '{"name": "toy", "type": "module"}\n',
      "bunfig.toml": '[test]\nroot = "./tests/unit"\n',
      "src/a.ts": [
        "export const one = (): number => 1;",
        "export const two = (): number => 2;",
        "export const three = (): number => 3;",
        "// a comment",
        "",
      ].join("\n"),
      "tests/unit/a.test.ts": [
        'import { expect, test } from "bun:test";',
        'import { one, three, two } from "../../src/a.ts";',
        "test('one', () => expect(one()).toBe(1));",
        // This test calls two() and never asserts: a throw is a crash, not a check.
        "test('two', () => { two(); });",
        "test('three', () => expect(three()).toBe(3));",
        "",
      ].join("\n"),
    };
    for (const [rel, text] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, rel)), { recursive: true });
      writeFileSync(join(dir, rel), text);
    }
    return dir;
  }

  test("a failed assertion kills, a crash is an error, no failure survives", async () => {
    const repo = toy();
    const scratch = makeTempDir("mutation-scratch");
    made.push(scratch);
    const edit = (find: string, replace: string) => ({ file: "src/a.ts", find, replace });
    const list = parseMutantList(
      JSON.stringify({
        name: "toy",
        tests: ["tests/unit/a.test.ts"],
        mutants: [
          {
            id: "A",
            class: "c",
            defect: "one returns zero again",
            edits: [edit("=> 1;", "=> 0;")],
          },
          {
            id: "B",
            class: "c",
            defect: "two throws when it is called",
            edits: [edit("=> 2;", "=> { throw new Error('boom'); };")],
          },
          {
            id: "C",
            class: "c",
            defect: "a comment changes only",
            edits: [edit("// a comment", "// another")],
          },
          {
            id: "D",
            class: "c",
            defect: "a comment changes only, and says so",
            edits: [edit("// a comment", "// a note")],
            equivalent: "a comment has no effect on the code",
          },
          {
            id: "E",
            class: "c",
            defect: "three returns zero, but it is marked equivalent",
            edits: [edit("=> 3;", "=> 0;")],
            equivalent: "this claim is wrong, and the run must say so",
          },
        ],
      }),
    );
    const rows = await auditMutations(repo, toMutations(list, list.mutants), {
      scratch,
      jobs: 2,
      timeoutMs: 120_000,
      log: () => {},
      useGit: false,
      baselineFiles: allTests(list),
      mode: { assertionOnly: true, fullSuite: false },
    });
    const outcomes = judgeRows(list, rows, []);
    expect(outcomes.map((o) => [o.id, o.result])).toEqual([
      ["A", "killed"],
      ["B", "error"],
      ["C", "survived"],
      ["D", "equivalent"],
      ["E", "equivalent-but-killed"],
    ]);
    expect(outcomes.find((o) => o.id === "B")).toMatchObject({
      reason: expect.stringContaining("crash"),
    });
    expect(passes(outcomes)).toBe(false);
    // The source of the toy repository is unchanged: the run works on a copy.
    expect(readFileSync(join(repo, "src/a.ts"), "utf8")).toContain("one = (): number => 1;");
  }, 180_000);
});

describe("the mutant list of src/privacy", () => {
  const file = "scripts/mutants/privacy.json";
  const list = parseMutantList(readFileSync(join(root, file), "utf8"));

  test(
    "every edit still applies once to the real sources, and every test file exists",
    () => {
      expect(checkList(root, list)).toEqual([]);
    },
    SLOW_TEST_TIMEOUT_MS,
  );

  test("the list holds the fail-open classes that the design names", () => {
    const classes = new Set(list.mutants.map((m) => m.class));
    for (const needed of [
      "unknown visibility",
      "size limit",
      "cache that keeps private",
      "accept-list match",
      "hook that exits 0",
    ]) {
      expect(
        [...classes].some((c) => c.includes(needed)),
        needed,
      ).toBe(true);
    }
  });

  test("each module of src/privacy that decides a result has a mutant", () => {
    const touched = new Set(list.mutants.flatMap((m) => m.edits.map((e) => e.file)));
    for (const module of ["policy", "rules", "scan", "hooks", "accept", "config", "git", "index"]) {
      expect(touched.has(`src/privacy/${module}.ts`), module).toBe(true);
    }
  });

  test("a mutant that is marked equivalent is rare, and each one gives its reason", () => {
    const equivalent = list.mutants.filter((m) => m.equivalent !== undefined);
    expect(equivalent.length).toBeGreaterThan(0);
    expect(equivalent.length).toBeLessThan(list.mutants.length / 10);
  });

  test("a mutant of a source that needs a POSIX file mode names its platforms", () => {
    const mode = list.mutants.find((m) => m.edits.some((e) => e.replace.includes("0o644")));
    expect(mode?.platforms).toBeDefined();
    expect(mode?.platforms).not.toContain("win32");
  });
});
