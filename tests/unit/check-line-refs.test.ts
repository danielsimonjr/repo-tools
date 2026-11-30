/**
 * The line-reference rule of `repo-tools check`: a `path:N` reference in a document must point
 * at a line that exists, and at the named symbol when the reference carries one.
 */
import { describe, expect, test } from "bun:test";
import { NO_VERIFICATION_MARKER } from "../../src/check/claims.ts";
import { checkLineRefs, type LineSource } from "../../src/check/line-refs.ts";

const SOURCE_LINES = [
  "import x from 'y';",
  "",
  "export function handleAnalyze(input) {",
  "  return input;",
  "}",
];
const source: LineSource = (path) => (path === "src/index.ts" ? SOURCE_LINES : undefined);
const check = (text: string, markers = [NO_VERIFICATION_MARKER]) =>
  checkLineRefs([{ name: "DATAFLOW.md", text }], source, markers);

describe("checkLineRefs", () => {
  test("a reference past the end of the file fails", () => {
    const problems = check("The entry is `src/index.ts:99`.\n");
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("DATAFLOW.md:1");
    expect(problems[0]).toContain("past the end");
  });

  test("a named symbol that is not on the line fails", () => {
    const problems = check("`handleAnalyze` (`src/index.ts:1`) runs first.\n");
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("handleAnalyze");
  });

  test("the same reference with the symbol on the line passes", () => {
    expect(check("`handleAnalyze` (`src/index.ts:3`) runs first.\n")).toEqual([]);
    expect(check("`handleAnalyze()` in `src/index.ts:3` runs first.\n")).toEqual([]);
  });

  test("a range holds the symbol when any line of the range does", () => {
    expect(check("`handleAnalyze` (`src/index.ts:1`–`5`)\n")).toEqual([]);
    expect(check("`handleAnalyze` (`src/index.ts:4`–`5`)\n")).toHaveLength(1);
  });

  test("a bare line number with no symbol passes while the line exists", () => {
    expect(check("See `src/index.ts:2`.\n")).toEqual([]);
  });

  test("a range that ends past the end of the file fails", () => {
    expect(check("See `src/index.ts:3`–`40`.\n")).toHaveLength(1);
  });

  test("a path that does not resolve is not judged", () => {
    expect(check("Listens on example.com:8080 and `other/file.ts:7`.\n")).toEqual([]);
  });

  test("a document with the opt-out marker is not read", () => {
    expect(check(`${NO_VERIFICATION_MARKER}\n\`src/index.ts:99\`\n`)).toEqual([]);
  });

  test("line 0 fails", () => {
    expect(check("`src/index.ts:0`\n")).toHaveLength(1);
  });

  describe("strict mode", () => {
    const strict = (text: string) =>
      checkLineRefs([{ name: "DATAFLOW.md", text }], source, [NO_VERIFICATION_MARKER], true);

    test("a bare path:N fails", () => {
      const problems = strict("See `src/index.ts:2`.\n");
      expect(problems).toHaveLength(1);
      expect(problems[0]).toContain("names no symbol");
    });

    test("a bare range fails", () => {
      expect(strict("See `src/index.ts:2`–`3`.\n")).toHaveLength(1);
    });

    test("a reference with its symbol passes", () => {
      expect(strict("`handleAnalyze` (`src/index.ts:3`)\n")).toEqual([]);
    });

    test("a named but stale symbol still fails once", () => {
      expect(strict("`handleAnalyze` (`src/index.ts:1`)\n")).toHaveLength(1);
    });

    test("a path that does not resolve is still not judged", () => {
      expect(strict("`other/file.ts:7`\n")).toEqual([]);
    });

    test("the lenient default still passes a bare reference", () => {
      expect(check("See `src/index.ts:2`.\n")).toEqual([]);
    });
  });
});
