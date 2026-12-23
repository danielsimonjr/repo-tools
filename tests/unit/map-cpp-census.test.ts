/**
 * The census of C and C++ (design section 14.7): one language for both, the suffixes, the vendored
 * folders, the area of a test file, and the settings that extend each list.
 */
import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { loadConfigFile, mergeDepgraphConfig, parseConfig } from "../../src/config.ts";
import {
  classifyArea,
  countLanguages,
  detectLanguage,
  discover,
  languageScans,
  walkedSourceFiles,
} from "../../src/map/discovery.ts";
import { makeTempDir } from "./temp.ts";

const base = makeTempDir("map-cpp-census");
afterAll(() => rmSync(base, { recursive: true, force: true }));
let counter = 0;
const tmp = (): string => {
  const dir = join(base, `r${counter++}`);
  mkdirSync(dir, { recursive: true });
  return dir;
};
const write = (root: string, rel: string, text = "int x;\n"): void => {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), text);
};
const paths = (root: string, settings = {}): string[] =>
  discover(root, "cpp", undefined, languageScans(settings)).map((f) => f.path);

const SUFFIXES = [
  ".c",
  ".cc",
  ".cpp",
  ".cu",
  ".cuh",
  ".cxx",
  ".h",
  ".hh",
  ".hpp",
  ".hxx",
  ".inl",
  ".ipp",
  ".tpp",
];

describe("the C and C++ census", () => {
  test("C and C++ are one language, and every suffix is in the census", () => {
    const root = tmp();
    for (const s of SUFFIXES) write(root, `src/a${s}`);
    write(root, "src/b.txt");
    expect(countLanguages(root)).toEqual({ cpp: SUFFIXES.length });
    expect(detectLanguage(root)).toBe("cpp");
    expect(paths(root)).toEqual(SUFFIXES.map((s) => `src/a${s}`));
  });

  test("the language with the most files wins, and a tie keeps the older language", () => {
    const root = tmp();
    write(root, "src/a.ts");
    write(root, "src/a.cpp");
    expect(detectLanguage(root)).toBe("typescript");
    write(root, "src/a.h");
    expect(detectLanguage(root)).toBe("cpp");
  });

  test("a vendored folder is not in the census and does not count for the language", () => {
    const root = tmp();
    write(root, "src/a.cpp");
    for (const dir of ["thirdparty", "third_party", "ThirdParty", "3rdparty", "vendor"]) {
      write(root, `${dir}/lib/v.h`);
    }
    write(root, "src/app_thirdparty/v.h");
    write(root, "src/vendors.h");
    expect(paths(root)).toEqual(["src/a.cpp", "src/vendors.h"]);
    expect(countLanguages(root)).toEqual({ cpp: 2 });
  });

  test("the vendored names do not skip a folder of another language", () => {
    const root = tmp();
    write(root, "vendor/a.ts", "export const a = 1;\n");
    expect(discover(root).map((f) => f.path)).toEqual(["vendor/a.ts"]);
  });

  test("the settings add suffixes and replace the vendored names", () => {
    const root = tmp();
    write(root, "src/a.ino");
    write(root, "src/a.txx");
    write(root, "vendor/v.h");
    write(root, "deps/zlib/z.h");
    write(root, "deps-extra/z.h");
    const settings = {
      headerSuffixes: [".txx"],
      sourceSuffixes: [".ino"],
      vendorDirs: ["deps*"],
    };
    expect(paths(root)).toEqual(["deps/zlib/z.h", "deps-extra/z.h"]);
    expect(paths(root, settings)).toEqual(["src/a.ino", "src/a.txx", "vendor/v.h"]);
    const scans = languageScans(settings);
    expect(countLanguages(root, scans)).toEqual({ cpp: 3 });
    expect(walkedSourceFiles(root, "cpp", scans)).toEqual(["src/a.ino", "src/a.txx", "vendor/v.h"]);
  });

  test("a file with the name form of a C++ test is a test, in any folder", () => {
    for (const p of [
      "src/list_test.cc",
      "src/list_unittest.cc",
      "src/list_tests.cpp",
      "src/test_list.c",
      "src/tests/a.cpp",
      "src/unittests/a.cpp",
    ]) {
      expect([p, classifyArea(p)]).toEqual([p, "tests"]);
    }
    expect(classifyArea("src/latest.cc")).toBe("src");
    expect(classifyArea("src/contest_list.cc")).toBe("src");
    expect(classifyArea("src/test_list.py")).toBe("src");
  });
});

describe("the config of the census", () => {
  test("the four keys are read, and the defaults hold no value", () => {
    const parsed = parseConfig(
      {
        map: {
          language: "cpp",
          headerSuffixes: [".txx"],
          sourceSuffixes: [".ino"],
          vendorDirs: ["deps"],
        },
      },
      "x",
    );
    const merged = mergeDepgraphConfig({}, parsed);
    expect(merged.language).toBe("cpp");
    expect(merged.headerSuffixes).toEqual([".txx"]);
    expect(merged.sourceSuffixes).toEqual([".ino"]);
    expect(merged.vendorDirs).toEqual(["deps"]);
    const none = mergeDepgraphConfig({}, loadConfigFile(tmp()));
    expect([none.language, none.headerSuffixes, none.sourceSuffixes]).toEqual([null, [], []]);
    expect(none.vendorDirs).toContain("third_party");
  });

  test("a language that map does not read and a suffix with no dot are refused", () => {
    expect(() => parseConfig({ map: { language: "go" } }, "x")).toThrow("'map.language' must be");
    expect(() => parseConfig({ map: { headerSuffixes: ["txx"] } }, "x")).toThrow(
      "'map.headerSuffixes' must be a list of file suffixes",
    );
  });
});
