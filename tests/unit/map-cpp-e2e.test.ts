/**
 * `repo-tools map` on a C project and on a header-only C++ project (design section 14.7): the
 * graph, every report, and `repo-tools check` on the same settings.
 */
import { afterAll, describe, expect, test } from "bun:test";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { run as runCheck } from "../../src/check/index.ts";
import { runMap } from "../../src/map/command.ts";
import { buildGraph } from "../../src/map/graph.ts";
import { makeTempDir } from "./temp.ts";

const FIXTURES = join(import.meta.dir, "..", "fixtures", "map");
const made: string[] = [];
afterAll(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

/** A copy of the fixture `name` outside this repository, with the files `extra`. */
function repo(name: string | null, extra: Record<string, string> = {}): string {
  const root = makeTempDir("map-cpp");
  made.push(root);
  if (name !== null) cpSync(join(FIXTURES, name), root, { recursive: true });
  for (const [rel, text] of Object.entries(extra)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), text);
  }
  return root;
}

/** Runs map on `root` and returns the exit code, the output and a reader of its reports. */
async function map(root: string, ...flags: string[]) {
  let out = "";
  let err = "";
  const code = await runMap([`--root=${root}`, "--out=out", ...flags], {
    stdout: (t) => {
      out += t;
    },
    stderr: (t) => {
      err += t;
    },
  });
  const text = (name: string): string => readFileSync(join(root, "out", name), "utf8");
  // biome-ignore lint/suspicious/noExplicitAny: the tests read untyped JSON.
  const json = (name: string): any => JSON.parse(text(name));
  return { code, out, err, text, json };
}

/** One run of map on the C fixture, for the tests that only read its reports. */
let cRun: ReturnType<typeof map> | undefined;
function cProject(): ReturnType<typeof map> {
  cRun ??= map(repo("c-repo"));
  return cRun;
}

describe("a C project", () => {
  test("the core graph holds the edges, the units and the outcome of each include", async () => {
    const { code, out, err, json } = await cProject();
    expect(code).toBe(0);
    const graph = json("dependency-graph.json");
    expect(graph.metadata).toMatchObject({ language: "cpp", totalFiles: 9 });
    const circle = graph.modules.src["src/circle.c"];
    expect(circle.internalDependencies.map((d: { file: string }) => d.file)).toEqual([
      "include/shapes/circle.h",
      "src/area.h",
    ]);
    expect(circle.nodeDependencies).toEqual(["math.h"]);
    expect(circle.unit).toBe("include/shapes/circle");
    expect(graph.modules.src["include/shapes/circle.h"].pairedSources).toEqual(["src/circle.c"]);
    expect(graph.modules.src["src/main.c"].externalDependencies).toEqual(["curl/curl.h"]);
    expect(graph.modules.src["include/shapes/circle.h"].exports).toEqual([
      "circle",
      "circle_t",
      "circle_area",
      "circle_unused",
    ]);
    expect(graph.includes).toEqual({
      dirSource: "detected",
      includeDirs: [
        { dir: "include", includes: 4 },
        { dir: "third_party", includes: 1 },
      ],
      counts: {
        internal: 6,
        outsideCensus: 1,
        standard: 3,
        external: 1,
        generated: 1,
        broken: 1,
        macro: 1,
      },
      broken: { "src/lost.h": ['"missing.h"'] },
      macros: { "src/lost.h": ["CONFIG_HEADER"] },
      generated: { "version.h": 1 },
      vendored: { third_party: 1 },
    });
    expect(graph.statistics).toMatchObject({
      units: 7,
      unitEdges: 4,
      unitCyclicComponents: 0,
      largestUnitCycle: 0,
      brokenIncludes: 1,
      generatedIncludes: 1,
      macroIncludes: 1,
    });
    expect(out).toContain("Include folders (detected from the includes)");
    expect(out).toContain("Vendored folder outside the census: third_party (1 files)");
    expect(err).toContain('1 quoted include(s) in 1 file(s) resolve to no file: "missing.h".');
    expect(err).toContain("1 include(s) name a macro");
    expect(err).not.toContain("package.json");
  });

  test("a source file and a public header are roots; a header that nothing includes is an orphan", async () => {
    const { json } = await cProject();
    const files = json("file-inventory.json").files as { file: string; disposition: string }[];
    expect(Object.fromEntries(files.map((f) => [f.file, f.disposition]))).toEqual({
      "include/shapes/circle.h": "build-entry",
      "include/shapes/legacy.h": "build-entry",
      "include/shapes/point.h": "build-entry",
      "src/area.c": "build-entry",
      "src/area.h": "reachable",
      "src/circle.c": "build-entry",
      "src/lost.h": "orphan",
      "src/main.c": "build-entry",
      "tests/test_circle.c": "test",
    });
  });

  test("the unused analysis reads the code of the other units, and lists no source file", async () => {
    const { json, text } = await cProject();
    const unused = json("unused-analysis.json");
    expect(unused.unreferencedAnywhere).toEqual({
      "include/shapes/circle.h": ["circle_unused"],
      "include/shapes/legacy.h": ["legacy_total"],
      "include/shapes/point.h": ["point_kind"],
      "src/lost.h": ["lost"],
    });
    expect(unused.noImporterFiles).toEqual(["src/lost.h"]);
    expect(unused.unreferencedAnywhereNotes).toEqual({});
    expect(text("unused-analysis.md")).not.toContain("import(");
  });

  test("a header that only its own source file includes has no importer", async () => {
    const root = repo(null, {
      "src/a.h": "int a(void);\n",
      "src/a.c": '#include "a.h"\nint a(void) { return b(); }\nint b(void) { return 1; }\n',
      "src/b.c": "int c(void) { return 1; }\nstatic int d(void) { return 1; }\n",
    });
    const unused = (await map(root)).json("unused-analysis.json");
    expect(unused.noImporterFiles).toEqual(["src/a.h"]);
    expect(unused.unreferencedAnywhere).toEqual({ "src/a.h": ["a"], "src/b.c": ["c"] });
    expect(unused.referencedInModule).toEqual({ "src/a.c": ["b"] });
  });

  test("a test covers the headers that it includes and their source files", async () => {
    const { json, text } = await cProject();
    const coverage = json("test-coverage.json");
    expect(coverage.testToSourceMap).toEqual({
      "tests/test_circle.c": ["include/shapes/circle.h", "src/circle.c"],
    });
    expect(coverage.metadata.coverageBasis).toBe("include");
    expect(text("TEST_COVERAGE.md")).toContain("Coverage is counted by include.");
    expect(text("TEST_COVERAGE.md")).not.toContain("C#");
  });

  test("the layers name the programs, and the Markdown has the section of the includes", async () => {
    const { out, json, text } = await cProject();
    const layers = json("dependency-layers.json");
    expect(layers.entryPoints).toEqual([
      { file: "src/main.c", type: "main", description: "Program" },
    ]);
    expect(layers.unitCyclicComponents).toEqual([]);
    const md = text("DEPENDENCY_GRAPH.md");
    expect(md).toContain("[Includes and Units](#includes-and-units)");
    expect(md).toContain('- `src/lost.h`: `"missing.h"`');
    expect(md).toContain("| A macro (the graph has no edge for it) | 1 |");
    expect(() => text("package-export-surfaces.json")).toThrow("ENOENT");
    expect(out).toContain("package-export-surfaces.json is not written for C and C++");
  });

  test("the config changes the graph, and check builds the same graph", async () => {
    const root = repo("c-repo", {
      "repo-tools.config.json": JSON.stringify({
        map: { vendorDirs: [], generatedHeaders: ["missing.h"], includeDirs: ["include"] },
      }),
      "docs/A.md":
        "# A\n\n## Verification\n\n| Claim | Value | Source |\n|---|---|---|\n" +
        "| totalFiles | 10 | file-inventory.json |\n| brokenIncludes | 1 | dependency-graph.json |\n",
    });
    const graph = (await map(root)).json("dependency-graph.json");
    expect(graph.metadata.totalFiles).toBe(10);
    // `third_party` is no include folder of this config, so its header is not found.
    expect(graph.includes.broken).toEqual({ "src/area.c": ['"zlib/zlib.h"'] });
    let output = "";
    const io = {
      stdout: (t: string) => {
        output += t;
      },
      stderr: (t: string) => {
        output += t;
      },
    };
    expect([await runCheck([`--root=${root}`, "--docs=docs"], io), output]).toEqual([
      0,
      expect.stringContaining("check passed"),
    ]);
  });
});

describe("a header-only C++ project", () => {
  test("the public headers are roots, and a cycle of units is one component", async () => {
    const { code, err, json, text } = await map(repo("header-only-repo"));
    expect(code).toBe(0);
    expect(err).toBe("");
    const graph = json("dependency-graph.json");
    expect(graph.reachability.roots).toEqual([
      "include/tiny/detail/config.hpp",
      "include/tiny/detail/vec.inl",
      "include/tiny/vec.hpp",
    ]);
    expect(graph.modules.src["include/tiny/vec.hpp"].exports).toEqual([
      "Vec",
      "Vec3",
      "EPS",
      "dot",
    ]);
    expect(graph.modules.src["include/tiny/detail/vec.inl"].exports).toEqual([]);
    expect(graph.modules.tests["tests/vec_test.cpp"].externalDependencies).toEqual([
      "gtest/gtest.h",
    ]);
    expect(json("dependency-layers.json").unitCyclicComponents).toEqual([
      {
        members: ["include/tiny/detail/vec", "include/tiny/vec"],
        cycle: ["include/tiny/detail/vec", "include/tiny/vec", "include/tiny/detail/vec"],
      },
    ]);
    expect(text("DEPENDENCY_GRAPH.md")).toContain("- 2 units: `include/tiny/detail/vec` -> ");
  });

  test("a header outside a public folder is a root for nobody: a test reaches it, or it is an orphan", async () => {
    const root = repo(null, {
      "tiny/a.hpp": "struct A {};\n",
      "tiny/b.hpp": "struct B {};\n",
      "tests/a_test.cpp": '#include "../tiny/a.hpp"\nint main() { A a; }\n',
    });
    const { err, json } = await map(root);
    const { reachability } = json("dependency-graph.json");
    expect(reachability).toMatchObject({
      roots: [],
      testOnly: ["tiny/a.hpp"],
      orphaned: ["tiny/b.hpp"],
    });
    expect(err).toContain("no entry root: the src area has no source file");
  });
});

describe("the duplicates of C and C++", () => {
  test("a name counts with its namespace, once for each unit, and a declaration does not count", async () => {
    const root = repo(null, {
      "src/a.h": "namespace a { struct Same {}; }\nstruct Twice {};\nint f(int);\n",
      "src/a.cpp": '#include "a.h"\nint f(int x) { return x; }\nstatic int g() { return 1; }\n',
      "src/b.h": "namespace b { struct Same {}; }\nstruct Twice {};\nint f(int);\n",
      "src/b.cpp": "static int g() { return 2; }\nint main() { return 0; }\n",
      "src/c.cpp": "int main() { return 0; }\n",
    });
    const { json, text } = await map(root);
    const report = json("duplicate-symbols.json");
    expect(report.duplicates).toEqual({ Twice: ["src/a.h", "src/b.h"] });
    expect(report.summary).toEqual({ duplicateCount: 1, totalSymbols: 4 });
    expect(text("duplicate-symbols.md")).toContain("one-definition rule");
  });
});

describe("the language of a mixed repository", () => {
  const files = {
    "a.ts": "export const a = 1;\n",
    "b.ts": "export const b = 1;\n",
    "src/a.cpp": '#include "a.h"\n',
    "src/a.h": "struct A {};\n",
    "src/b.h": "struct B {};\n",
  };

  test("the most files decide; the flag and the config choose another language", async () => {
    const root = repo(null, files);
    expect((await buildGraph(root)).language).toBe("cpp");
    const run = await map(root, "--language=typescript");
    expect([run.code, run.json("dependency-graph.json").metadata.language]).toEqual([
      0,
      "typescript",
    ]);
    const census = await map(root, "--language=typescript", "--check-census");
    expect([census.code, census.out]).toEqual([0, expect.stringContaining("2 files match")]);
    writeFileSync(join(root, "repo-tools.config.json"), '{"map":{"language":"typescript"}}');
    expect((await map(root)).json("dependency-graph.json").metadata.totalFiles).toBe(2);
    const bad = await map(root, "--language=go");
    expect([bad.code, bad.err]).toEqual([
      1,
      expect.stringContaining(
        "flag --language' must be one of: typescript, python, csharp, rust, cpp",
      ),
    ]);
  });
});

describe("a folder with files of more than one language", () => {
  const mixed = (): string => {
    const files: Record<string, string> = { "package.json": '{"name":"mixed","main":"web/m0.ts"}' };
    for (let i = 0; i < 3; i++) files[`web/m${i}.ts`] = `export const a${i} = ${i};\n`;
    for (let i = 0; i < 4; i++) files[`native/c${i}.c`] = `int f${i}(void) { return ${i}; }\n`;
    return repo(null, files);
  };

  test("one line gives the counts, the language that map reads and the way to choose another", async () => {
    const { code, out } = await map(mixed());
    expect(code).toBe(0);
    const line = out.split("\n").find((l) => l.startsWith("Languages in the folder"));
    expect(line).toContain("cpp 4, typescript 3");
    expect(line).toContain("reads cpp, the language with the most files");
    expect(line).toContain("--language=<name>");
    expect(out).toContain("Language: cpp;");
  });

  test("the flag chooses the other language, and the line says that it chose", async () => {
    const { code, out } = await map(mixed(), "--language=typescript");
    expect(code).toBe(0);
    expect(out).toContain("Language: typescript;");
    expect(out).toContain("reads typescript, the language of --language or map.language");
  });

  test("a folder with one language has no such line", async () => {
    const { out } = await cProject();
    expect(out).not.toContain("Languages in the folder");
  });
});
