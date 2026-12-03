/**
 * The overwrite guard of the report writer: a generated Markdown report never replaces a file
 * that lacks the generated banner. `--skip-report` and `map.skipReports` name the reports to skip.
 */
import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { main } from "../../src/cli.ts";
import { writeReport } from "../../src/io.ts";
import { makeTempDir } from "./temp.ts";

const made: string[] = [];
afterAll(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

const TS = {
  "package.json": '{"name": "demo", "version": "1.0.0", "main": "src/index.ts"}\n',
  "src/index.ts": 'export { a } from "./a.js";\n',
  "src/a.ts": "export function a() { return 1; }\n",
  "tests/a.test.ts": 'import { a } from "../src/a.js";\nexport const t = a;\n',
};
const HAND = "# Test coverage\n\nWritten by a person.\n";
const OUT = "docs/architecture";

function repo(files: Record<string, string>): string {
  const base = makeTempDir("map-guard");
  made.push(base);
  const root = join(base, "repo");
  mkdirSync(root, { recursive: true });
  for (const [rel, text] of Object.entries({ ...TS, ...files })) {
    const p = join(root, rel);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, text);
  }
  return root;
}

async function cli(argv: string[]) {
  let out = "";
  let err = "";
  const code = await main(argv, {
    stdout: (s) => {
      out += s;
    },
    stderr: (s) => {
      err += s;
    },
  });
  return { code, out, err };
}

const read = (root: string, rel: string): string => readFileSync(join(root, rel), "utf8");

describe("map overwrite guard", () => {
  setDefaultTimeout(30_000);
  test("a hand-written TEST_COVERAGE.md stops the run, unchanged, with the way out", async () => {
    const root = repo({ [`${OUT}/TEST_COVERAGE.md`]: HAND });
    const r = await cli(["map", root]);
    expect(r.code).toBe(1);
    expect(r.err).toContain("TEST_COVERAGE.md");
    expect(r.err).toContain("--skip-report");
    expect(r.err).toContain("skipReports");
    expect(read(root, `${OUT}/TEST_COVERAGE.md`)).toBe(HAND);
  });

  test("the guard covers every report through the shared writer", async () => {
    const root = repo({ [`${OUT}/FILE_INVENTORY.md`]: HAND, [`${OUT}/unused-analysis.md`]: HAND });
    const r = await cli(["map", root]);
    expect(r.code).toBe(1);
    expect(r.err).toMatch(/FILE_INVENTORY\.md|unused-analysis\.md/);
    expect(read(root, `${OUT}/FILE_INVENTORY.md`)).toBe(HAND);
    expect(read(root, `${OUT}/unused-analysis.md`)).toBe(HAND);
  });

  test("a file with the banner is overwritten; a missing file is written", async () => {
    const root = repo({});
    expect((await cli(["map", root])).code).toBe(0);
    const first = read(root, `${OUT}/TEST_COVERAGE.md`);
    expect(first).toContain("GENERATED FILE");
    writeFileSync(join(root, `${OUT}/TEST_COVERAGE.md`), first.replace("Regenerate", "Stale"));
    expect((await cli(["map", root])).code).toBe(0);
    expect(read(root, `${OUT}/TEST_COVERAGE.md`)).toBe(first);
  });

  test("--skip-report leaves the named reports alone and does not list them as written", async () => {
    const root = repo({ [`${OUT}/TEST_COVERAGE.md`]: HAND });
    const r = await cli(["map", root, "--skip-report=TEST_COVERAGE.md,test-coverage.json"]);
    expect(r.code).toBe(0);
    expect(read(root, `${OUT}/TEST_COVERAGE.md`)).toBe(HAND);
    expect(existsSync(join(root, `${OUT}/test-coverage.json`))).toBe(false);
    expect(r.out).not.toContain("Written: docs/architecture/TEST_COVERAGE.md");
    expect(r.out).toContain("Skipped: TEST_COVERAGE.md");
    expect(existsSync(join(root, `${OUT}/FILE_INVENTORY.md`))).toBe(true);
  });

  test("map.skipReports in the config file does the same", async () => {
    const root = repo({
      [`${OUT}/TEST_COVERAGE.md`]: HAND,
      "repo-tools.config.json": JSON.stringify({
        map: { skipReports: ["TEST_COVERAGE.md", "test-coverage.json"] },
      }),
    });
    const r = await cli(["map", root]);
    expect(r.code).toBe(0);
    expect(read(root, `${OUT}/TEST_COVERAGE.md`)).toBe(HAND);
  });

  test("--skip-report with an empty item is an error", async () => {
    const root = repo({});
    const r = await cli(["map", root, "--skip-report=a,,b"]);
    expect(r.code).toBe(1);
    expect(r.err).toContain("--skip-report");
  });
});

describe("writeReport guard", () => {
  test("refuses a banner-less existing file only when the new text has the banner", () => {
    const dir = makeTempDir("io-guard");
    made.push(dir);
    const path = join(dir, "X.md");
    writeFileSync(path, HAND);
    expect(() =>
      writeReport(path, "<!-- GENERATED FILE -- do not edit by hand.\n-->\nbody"),
    ).toThrow(/X\.md/);
    expect(readFileSync(path, "utf8")).toBe(HAND);
    writeReport(path, '{"a":1}');
    expect(readFileSync(path, "utf8")).toBe('{"a":1}\n');
  });

  test("overwrites an empty file", () => {
    const dir = makeTempDir("io-guard");
    made.push(dir);
    const path = join(dir, "E.md");
    writeFileSync(path, "");
    writeReport(path, "<!-- GENERATED FILE -- do not edit by hand.\n-->\nbody");
    expect(readFileSync(path, "utf8")).toContain("body");
  });
});
