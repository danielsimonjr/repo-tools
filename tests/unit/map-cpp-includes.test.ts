/**
 * The includes and the units of C and C++ (design section 14.7): the source of the include folders,
 * the search order, the outcome of each include, and the pair of a header and its source file.
 */
import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { CppInclude } from "../../src/map/cpp.ts";
import {
  compileCommandDirs,
  type IncludeSettings,
  resolveIncludes,
} from "../../src/map/cpp-includes.ts";
import { folderNames } from "../../src/map/discovery.ts";
import { unitEdges, unitsOf } from "../../src/map/units.ts";
import { makeTempDir } from "./temp.ts";

const base = makeTempDir("map-cpp-includes");
afterAll(() => rmSync(base, { recursive: true, force: true }));
let counter = 0;
const tmp = (files: Record<string, string> = {}): string => {
  const root = join(base, `r${counter++}`);
  mkdirSync(root, { recursive: true });
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), text);
  }
  return root;
};

const include = (text: string): CppInclude => {
  const form = text.startsWith('"') ? "quote" : text.startsWith("<") ? "angle" : "macro";
  return { text, form, path: form === "macro" ? "" : text.slice(1, -1) };
};
const CONVENTIONAL = folderNames(["src", "include"]);

/** Resolves the includes of `files`; `extra` lists the repository files that no census holds. */
function run(
  files: Record<string, string[]>,
  options: { extra?: string[]; settings?: IncludeSettings; root?: string } = {},
) {
  const census = new Set(Object.keys(files));
  const {
    files: found,
    report,
    warnings,
  } = resolveIncludes(
    options.root ?? tmp(),
    new Map(Object.entries(files).map(([f, list]) => [f, list.map(include)])),
    census,
    new Set([...census, ...(options.extra ?? [])]),
    CONVENTIONAL,
    options.settings,
  );
  const of = (file: string): (string | undefined)[] =>
    (found.get(file) ?? []).map((r) => r.target ?? r.outcome);
  return { of, report, warnings };
}

describe("the include folders", () => {
  test("a quoted include reads the folder of the file first, and an angle include does not", () => {
    const { of } = run({
      "src/a/x.cpp": ['"y.h"', "<y.h>", '"../y.h"', '"b/z.h"'],
      "src/a/y.h": [],
      "src/y.h": [],
      "src/b/z.h": [],
    });
    expect(of("src/a/x.cpp")).toEqual(["src/a/y.h", "src/y.h", "src/y.h", "src/b/z.h"]);
  });

  test("the conventional folders are detected, and the report names them with their use", () => {
    const { of, report } = run({
      "app/main.cpp": ["<lib/api.h>", '"util/log.h"', '"app/main.h"'],
      "app/main.h": [],
      "lib/include/lib/api.h": [],
      "src/util/log.h": [],
    });
    expect(of("app/main.cpp")).toEqual(["lib/include/lib/api.h", "src/util/log.h", "app/main.h"]);
    expect(report.dirSource).toBe("detected");
    expect(report.includeDirs).toEqual([
      { dir: ".", includes: 1 },
      { dir: "lib/include", includes: 1 },
      { dir: "src", includes: 1 },
    ]);
  });

  test("another folder is detected when it alone resolves a quoted include", () => {
    const { of, report } = run({
      "a.cpp": ['"math/vec.h"', '"twice/t.h"', "<event.h>", "<gl/gl.h>", '"stub/s.h"'],
      "ext/bullet/math/vec.h": [],
      "ext/fake/gl/gl.h": [],
      "ext/.stubs/stub/s.h": [],
      "one/twice/t.h": [],
      "two/twice/t.h": [],
      "ext/ui/event.h": [],
    });
    expect(of("a.cpp")).toEqual([
      "ext/bullet/math/vec.h",
      "broken",
      "external",
      "external",
      "broken",
    ]);
    expect(report.includeDirs).toEqual([{ dir: "ext/bullet", includes: 1 }]);
    expect(report.broken).toEqual({ "a.cpp": ['"twice/t.h"', '"stub/s.h"'] });
  });

  test("of two detected folders, the one nearest to the file gives the header", () => {
    const { of } = run({
      "p/src/a.cpp": ['"cfg.h"'],
      "p/include/cfg.h": [],
      "q/src/b.cpp": ['"cfg.h"'],
      "q/include/cfg.h": [],
    });
    expect(of("p/src/a.cpp")).toEqual(["p/include/cfg.h"]);
    expect(of("q/src/b.cpp")).toEqual(["q/include/cfg.h"]);
  });

  test("the config names the folders in search order, and nothing else is searched", () => {
    const files = {
      "a.cpp": ['"x.h"', '"z.h"'],
      "one/x.h": [],
      "two/x.h": [],
      "src/z.h": [],
    };
    const { of, report } = run(files, { settings: { includeDirs: ["two", "./one"] } });
    expect(of("a.cpp")).toEqual(["two/x.h", "broken"]);
    expect(report.dirSource).toBe("config");
    expect(report.includeDirs).toEqual([
      { dir: "two", includes: 1 },
      { dir: "one", includes: 0 },
    ]);
  });

  test("a compile_commands.json gives the folders, from the root or from a build folder", () => {
    const root = tmp();
    const commands = [
      {
        directory: join(root, "out"),
        command: `cc -I../two -isystem "${join(root, "one")}" -I /usr/include -c ../a.cpp`,
        file: "../a.cpp",
      },
      { directory: root, arguments: ["cl", "/Isrc", "-I", "two", "-DX", "a.cpp"], file: "a.cpp" },
    ];
    mkdirSync(join(root, "out"));
    writeFileSync(join(root, "out", "compile_commands.json"), JSON.stringify(commands));
    expect(compileCommandDirs(root, [])).toBeNull();
    expect(compileCommandDirs(root, ["out"])?.dirs).toEqual(["two", "one", "src"]);
    const files = { "a.cpp": ["<x.h>"], "one/x.h": [], "two/x.h": [] };
    const { of, report } = run(files, { root, settings: { buildDirs: ["out"] } });
    expect(of("a.cpp")).toEqual(["two/x.h"]);
    expect(report.dirSource).toBe("compile_commands");
    writeFileSync(join(root, "compile_commands.json"), "{");
    expect(() => compileCommandDirs(root, ["out"])).toThrow(
      "<root>/compile_commands.json is not valid JSON",
    );
  });
});

describe("a compile_commands.json from another machine", () => {
  const write = (root: string, commands: unknown): void =>
    writeFileSync(join(root, "compile_commands.json"), JSON.stringify(commands));

  test("an absolute folder of the build machine maps to the root by the path of its source file", () => {
    const root = tmp({ "include/x.h": "", "src/m.c": "" });
    write(root, [
      {
        directory: "/srv/ci/repo/build",
        command: "cc -I/srv/ci/repo/include -isystem /usr/include -c ../src/m.c",
        file: "../src/m.c",
      },
      {
        directory: "C:\\work\\repo\\build",
        arguments: ["cl", "/IC:\\work\\repo\\src", "/c", "..\\src\\m.c"],
        file: "..\\src\\m.c",
      },
    ]);
    expect(compileCommandDirs(root, [])).toEqual({
      dirs: ["include", "src"],
      entries: 2,
      unusable: 0,
    });
  });

  test("a response file gives its folders, and one that cannot be read makes the entry unusable", () => {
    const rsp = '-Iinc\n-I"inc two"\n';
    const root = tmp({ "inc/x.h": "", "inc two/y.h": "", "src/m.c": "", "flags.rsp": rsp });
    write(root, [
      { directory: root, command: "cc @flags.rsp -c src/m.c", file: "src/m.c" },
      { directory: root, command: "cc @missing.rsp -c src/m.c", file: "src/m.c" },
    ]);
    expect(compileCommandDirs(root, [])).toEqual({
      dirs: ["inc", "inc two"],
      entries: 2,
      unusable: 1,
    });
  });

  test("no usable folder: the folders are detected, and one warning counts the entries", () => {
    const root = tmp({ "include/x.h": "", "src/m.c": "" });
    write(root, [
      {
        directory: "/srv/ci/b",
        command: "cc -I/srv/ci/zzz/include -c /srv/ci/zzz/q.c",
        file: "/srv/ci/zzz/q.c",
      },
      {
        directory: "/srv/ci/b",
        command: "cc @a.rsp -c /srv/ci/zzz/r.c",
        file: "/srv/ci/zzz/r.c",
      },
    ]);
    const { report, warnings } = run(
      { "src/m.c": ["<x.h>"], "include/x.h": [] },
      { root, settings: {} },
    );
    expect(report.dirSource).toBe("detected");
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain("2 of 2 entries");
    expect(warnings[0]).toContain("compile_commands.json");
  });
});

describe("the outcome of an include", () => {
  test("standard, external, broken and macro", () => {
    const { of, report } = run({
      "a.c": ["<stdio.h>", '"math.h"', "<vector>", "<zlib.h>", '"gone.h"', "CONFIG_H"],
      "src/string.h": [],
      "b.c": ["<string.h>", '"string.h"'],
    });
    expect(of("a.c")).toEqual(["standard", "standard", "standard", "external", "broken", "macro"]);
    expect(of("b.c")).toEqual(["standard", "standard"]);
    expect(report.counts).toEqual({
      internal: 0,
      outsideCensus: 0,
      standard: 5,
      external: 1,
      generated: 0,
      broken: 1,
      macro: 1,
    });
    expect(report.broken).toEqual({ "a.c": ['"gone.h"'] });
    expect(report.macros).toEqual({ "a.c": ["CONFIG_H"] });
  });

  test("a generated header comes from the config or from a template of the repository", () => {
    const { of, report } = run(
      { "a.c": ['"proj/config.h"', '"msg.pb.h"', '"gen/tables.h"', '"other/tables.h"'] },
      {
        extra: ["cmake/config.h.in"],
        settings: { generatedHeaders: ["*.pb.h", "gen/*"] },
      },
    );
    expect(of("a.c")).toEqual(["generated", "generated", "generated", "broken"]);
    expect(report.generated).toEqual({ "proj/config.h": 1, "msg.pb.h": 1, "gen/tables.h": 1 });
  });

  test("a quoted header of another library is external when the config says so", () => {
    const { of } = run(
      { "a.c": ['"gtest/gtest.h"', '"mpi.h"'] },
      { settings: { externalHeaders: ["gtest/*", "mpi.h"] } },
    );
    expect(of("a.c")).toEqual(["external", "external"]);
  });

  test("a repository file outside the census is found, and it is not broken", () => {
    const { of, report } = run(
      { "src/a.c": ['"third_party/z/z.h"', '"table.inc"'] },
      { extra: ["src/third_party/z/z.h", "src/table.inc"] },
    );
    expect(of("src/a.c")).toEqual(["src/third_party/z/z.h", "src/table.inc"]);
    expect(report.counts.outsideCensus).toBe(2);
  });
});

describe("the units", () => {
  const folders = { headers: folderNames(["include"]), sources: folderNames(["src"]) };
  const units = (...paths: string[]): Record<string, string> =>
    Object.fromEntries(
      unitsOf(
        paths.map((path) => ({ path, header: /\.h(pp)?$/.test(path) })),
        folders,
      ),
    );

  test("the files with one name in one folder are one unit", () => {
    expect(units("a/x.h", "a/x.cpp", "b/x.cpp", "a/x_test.cpp", "a/Makefile.d/y.h")).toEqual({
      "a/x.h": "a/x",
      "a/x.cpp": "a/x",
      "b/x.cpp": "b/x",
      "a/x_test.cpp": "a/x_test",
      "a/Makefile.d/y.h": "a/Makefile.d/y",
    });
  });

  test("a header in include/ joins its source in src/, with or without the project folder", () => {
    expect(units("include/p/core/x.h", "src/core/x.cpp")["src/core/x.cpp"]).toBe(
      "include/p/core/x",
    );
    expect(units("lib/include/x.h", "lib/src/x.c")["lib/src/x.c"]).toBe("lib/include/x");
    expect(units("include/p/x.h", "x.c")["x.c"]).toBe("include/p/x");
    expect(units("one/include/x.h", "two/src/x.c")["two/src/x.c"]).toBe("two/src/x");
  });

  test("a source with its own header, or with two possible headers, joins no other unit", () => {
    expect(units("include/x.h", "src/x.h", "src/x.c")["src/x.c"]).toBe("src/x");
    expect(units("include/p/x.h", "include/q/x.h", "src/x.c")["src/x.c"]).toBe("src/x");
  });

  test("the edges of the units have no edge inside a unit", () => {
    const unitOf = unitsOf(
      [
        { path: "a.h", header: true },
        { path: "a.c", header: false },
        { path: "b.h", header: true },
      ],
      folders,
    );
    const edges = unitEdges(
      [
        ["a.h", []],
        ["a.c", ["a.h", "b.h"]],
        ["b.h", ["a.h"]],
      ],
      unitOf,
    );
    expect([...edges].map(([u, d]) => [u, [...d]])).toEqual([
      ["a", ["b"]],
      ["b", ["a"]],
    ]);
  });
});
