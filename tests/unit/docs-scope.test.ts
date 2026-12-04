/**
 * The scope of `repo-tools docs`: which exported declarations the gate counts, how many it does not
 * check, and the `--constants` option that puts exported constants in scope (design section 16.3).
 * Every run states its scope, so a PASS line never hides what the tool did not read.
 */
import { afterAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { analyseFile } from "../../src/docs/analyse.ts";
import { type FileReport, newReport, newSkipped } from "../../src/docs/model.ts";
import { scopeLines, scopeSuffix, summarise } from "../../src/docs/report.ts";
import { analyseTypeScript } from "../../src/docs/typescript.ts";
import { cli, only, removeTrees, trackAll, tree } from "./docs-helpers.ts";

// A removal of dozens of git work trees can pass the 5 s limit of a hook on a busy disk.
afterAll(removeTrees, 30_000);

const OFF = { constants: false };
const ON = { constants: true };

/** The report of a TypeScript source, with the option on or off. */
function analyse(source: string, on = false, path = "a.ts"): Promise<FileReport> {
  return analyseTypeScript(path, source, on ? ON : OFF);
}

/** A committed tree. */
function repo(files: Record<string, string>): string {
  const root = tree(files);
  trackAll(root);
  return root;
}

const DOC_FN = "/** Returns one. */\nexport function f() {}\n";

describe("typescript census: the exported constants (option off)", () => {
  test("a constant is counted, and it is not a symbol", async () => {
    const report = await analyse(
      "/** Returns one. */\nexport function f() {}\nexport const X = 1;\n",
    );
    expect(report.symbols.map((s) => s.name)).toEqual(["f"]);
    expect(report.skipped).toEqual({ ...newSkipped(), constants: 1, constantsMust: 1 });
  });

  test("a documented constant costs no MUST issue", async () => {
    const report = await analyse("/** The limit. */\nexport const MAX = 3;\n");
    expect(report.skipped).toEqual({ ...newSkipped(), constants: 1, constantsMust: 0 });
  });

  test("the cost counts the MUST issues that the option would add", async () => {
    // Undocumented (M1), and a documented constant with no summary line (M2).
    const report = await analyse(
      "export const A = 1;\n/** @type {number} */\nexport const B = 2;\n",
    );
    expect(report.skipped?.constants).toBe(2);
    expect(report.skipped?.constantsMust).toBe(2);
  });

  test("a constant in a test file costs no M1 issue", async () => {
    const report = await analyse("export const FIXTURE = 1;\n", false, "tests/a.test.ts");
    expect(report.skipped).toEqual({ ...newSkipped(), constants: 1, constantsMust: 0 });
  });

  test("a constant that is not exported is not counted", async () => {
    const report = await analyse("const A = 1;\nexport function f() { const b = 2; return b; }\n");
    expect(report.skipped?.constants).toBe(0);
  });

  test("let and var count as constants, as `map` counts them", async () => {
    const report = await analyse("export let a = 1;\nexport var b = 2;\nexport const c = 3;\n");
    expect(report.skipped?.constants).toBe(3);
  });

  test("each name of a destructuring or of a list is one constant", async () => {
    const report = await analyse(
      "export const { a, b: [c, d], ...rest } = obj;\nexport const m1 = 1, m2 = 2;\n",
    );
    expect(report.skipped?.constants).toBe(6);
  });

  test("an arrow function or a function expression held by a constant is a constant", async () => {
    const report = await analyse(
      "export const f = () => 1;\nexport const g = function () {};\nexport const h = x => x;\n",
    );
    expect(report.symbols).toEqual([]);
    expect(report.skipped?.constants).toBe(3);
  });

  test("an ambient constant is a constant", async () => {
    const report = await analyse("export declare const dc: number;\n");
    expect(report.skipped?.constants).toBe(1);
  });
});

describe("typescript census: the exported constants (option on)", () => {
  test("a constant is an exported symbol of kind const, gated by M1", async () => {
    const report = await analyse("export const X = 1;\n", true);
    const sym = only(report.symbols);
    expect(`${sym.name}:${sym.kind}:${sym.exported}:${sym.hasDoc}`).toBe("X:const:true:false");
    expect(sym.issues.map((i) => i.rule)).toEqual(["M1"]);
    expect(report.skipped?.constants).toBe(0);
    expect(report.skipped?.constantsMust).toBe(0);
  });

  test("a documented constant is documented, and one doc covers every name of the statement", async () => {
    const report = await analyse("/** The pair. */\nexport const a = 1, b = 2;\n", true);
    expect(report.symbols.map((s) => `${s.name}:${s.hasDoc}`)).toEqual(["a:true", "b:true"]);
    expect(report.symbols.every((s) => s.issues.length === 0)).toBe(true);
  });

  test("each name has the line of its declarator, and every name has one anchor", async () => {
    const report = await analyse("export const a = 1,\n  b = 2;\n", true);
    expect(report.symbols.map((s) => `${s.name}:${s.line}:${s.anchorLine}`)).toEqual([
      "a:1:1",
      "b:2:1",
    ]);
  });

  test("a doc comment above a decorator-free export statement is found", async () => {
    const report = await analyse(
      "/** The limit. */\n// eslint-disable-next-line no-var\nexport var LIMIT = 3;\n",
      true,
    );
    expect(only(report.symbols).hasDoc).toBe(true);
  });

  test("an arrow function that documents its parameters passes M3", async () => {
    const report = await analyse(
      "/**\n * Adds.\n * @param a - One.\n */\nexport const add = (a: number) => a;\n",
      true,
    );
    const sym = only(report.symbols);
    expect(sym.params).toEqual(["a"]);
    expect(sym.issues).toEqual([]);
  });

  test("an arrow function with a single bare parameter and a typed wrapper passes M3", async () => {
    const report = await analyse(
      "/**\n * Doubles.\n * @param x - One.\n */\nexport const twice = ((x: number) => x * 2) as (x: number) => number;\n",
      true,
    );
    expect(only(report.symbols).issues).toEqual([]);
    const bare = await analyse(
      "/**\n * Doubles.\n * @param x - One.\n */\nexport const t = x => x * 2;\n",
      true,
    );
    expect(only(bare.symbols).params).toEqual(["x"]);
    expect(only(bare.symbols).issues).toEqual([]);
  });

  test("a stale @param on an arrow function is M3", async () => {
    const report = await analyse(
      "/**\n * Adds.\n * @param z - Gone.\n */\nexport const add = (a: number) => a;\n",
      true,
    );
    expect(only(report.symbols).issues.map((i) => i.rule)).toEqual(["M3"]);
  });

  test("a constant that holds no function has no signature, so no @param is stale", async () => {
    const report = await analyse(
      "/**\n * The memo component.\n * @param props - The props.\n */\nexport const C = memo(function C(props: P) { return null; });\n",
      true,
    );
    expect(only(report.symbols).issues).toEqual([]);
  });

  test("a constant in a test file is exempt from M1", async () => {
    const report = await analyse("export const FIXTURE = 1;\n", true, "tests/a.test.ts");
    expect(only(report.symbols).issues).toEqual([]);
  });

  test("a stub marker in the doc of a constant is M4", async () => {
    const report = await analyse(
      "/**\n * TODO: state what this is.\n */\nexport const X = 1;\n",
      true,
    );
    expect(only(report.symbols).issues.map((i) => i.rule)).toEqual(["M4"]);
  });
});

describe("typescript census: the other forms, with the option in either value", () => {
  for (const on of [false, true]) {
    test(`enums, re-exports and other forms are counted (constants option ${on})`, async () => {
      const src = [
        "export enum E { A }",
        "export const enum CE { A }",
        "export declare enum DE { A }",
        "export { a1, b1 as c1 } from './m';",
        "export type { T1 } from './m';",
        "export { type T2, a2 };",
        "export * from './m';",
        "export * as ns from './m';",
        "export type * from './m';",
        "export namespace NS { }",
        "export default {};",
        "export = e;",
        "export import X = fs.promises;",
        "export declare function df(): void;",
        "",
      ].join("\n");
      const report = await analyse(src, on);
      expect(report.skipped).toEqual({
        ...newSkipped(),
        enums: 3,
        reExports: 8,
        other: 5,
      });
      expect(report.symbols).toEqual([]);
    });
  }

  test("a default export of a function or a class with a name is a counted symbol", async () => {
    const report = await analyse(
      "export default function g(): void {}\nexport default interface DI {}\n",
    );
    expect(report.symbols.map((s) => s.name).sort()).toEqual(["DI", "g"]);
    expect(report.skipped).toEqual(newSkipped());
  });

  test("an anonymous default function or class is another form", async () => {
    const report = await analyse("export default function () {}\n");
    expect(report.skipped?.other).toBe(1);
    const klass = await analyse("export default class {}\n");
    expect(klass.skipped?.other).toBe(1);
  });

  test("an overload signature belongs to its implementation and is not another form", async () => {
    const report = await analyse(
      "/** Does it. */\nexport function o(a: string): void;\nexport function o(a: number): void;\nexport function o(a: any): void {}\n",
    );
    expect(report.symbols.map((s) => s.name)).toEqual(["o"]);
    expect(report.skipped).toEqual(newSkipped());
  });

  test("a local declaration that an export list names is a name of that list", async () => {
    const report = await analyse("function h() {}\nexport { h };\n");
    expect(report.skipped?.reExports).toBe(1);
    expect(report.symbols.map((s) => `${s.name}:${s.exported}`)).toEqual(["h:false"]);
  });

  test("every export name of a file is counted once: counted + not checked = all", async () => {
    const src = [
      DOC_FN,
      "export class C {}",
      "export interface I {}",
      "export type T = number;",
      "export const a = 1, b = 2;",
      "export enum E { A }",
      "export { x, y as z } from './m';",
      "export * from './n';",
      "",
    ].join("\n");
    const off = await analyse(src);
    const on = await analyse(src, true);
    const total = (r: FileReport): number =>
      r.symbols.length +
      Object.entries(r.skipped ?? {})
        .filter(([key]) => key !== "constantsMust")
        .reduce((n, [, v]) => n + v, 0);
    expect(total(off)).toBe(10);
    expect(total(on)).toBe(10);
  });

  test("a file with a parse error has no census", async () => {
    const report = await analyse("export const = ;\n");
    expect(report.error).not.toBe("");
    expect(report.skipped).toBeNull();
  });

  test("a JavaScript file has the same census", async () => {
    const report = await analyseTypeScript(
      "a.js",
      "export const A = 1;\nexport { b } from './b.js';\n",
      OFF,
    );
    expect(report.skipped).toEqual({
      ...newSkipped(),
      constants: 1,
      constantsMust: 1,
      reExports: 1,
    });
  });
});

describe("the scope text", () => {
  /** The stats of the reports that analyse a source and a Python file with no census. */
  async function statsOf(source: string, on = false, extra: FileReport[] = []) {
    return summarise([await analyse(source, on), ...extra]);
  }

  test("the counted kinds come from the symbols, with their numbers", async () => {
    const stats = await statsOf(
      "/** A. */\nexport function a() {}\n/** B. */\nexport function b() {}\n/** C. */\nexport class C {}\n",
    );
    expect(stats.exportedByKind).toEqual({ function: 2, class: 1 });
    expect(scopeLines(stats)[0]).toBe("scope: counted 2 functions, 1 class");
  });

  test("with the option off the constants are listed, with their cost", async () => {
    const stats = await statsOf(`${DOC_FN}export const X = 1;\nexport { y } from './y';\n`);
    expect(scopeLines(stats)).toEqual([
      "scope: counted 1 function",
      "not checked (TypeScript, JavaScript): 1 constant (--constants adds 1 MUST issue(s)), " +
        "1 re-export (out of scope: the declaration site carries the comment)",
    ]);
    expect(scopeSuffix(stats)).toBe(" (not checked: 1 constant, 1 re-export)");
  });

  test("with the option on the constants are counted, and not listed as unchecked", async () => {
    const stats = await statsOf(
      `${DOC_FN}/** The limit. */\nexport const X = 1;\nexport { y } from './y';\n`,
      true,
    );
    expect(scopeLines(stats)).toEqual([
      "scope: counted 1 function, 1 constant",
      "not checked (TypeScript, JavaScript): 1 re-export (out of scope: the declaration site carries the comment)",
    ]);
    expect(scopeSuffix(stats)).toBe(" (not checked: 1 re-export)");
  });

  test("a census with nothing to report says so", async () => {
    const stats = await statsOf(DOC_FN);
    expect(scopeLines(stats)).toEqual([
      "scope: counted 1 function",
      "not checked (TypeScript, JavaScript): nothing found",
    ]);
    expect(scopeSuffix(stats)).toBe(" (not checked: nothing found)");
  });

  test("a language with no census is named as not counted", async () => {
    const py = newReport("a.py", "python");
    const stats = await statsOf(DOC_FN, false, [py]);
    expect(stats.notCounted).toEqual(["python"]);
    expect(scopeLines(stats).at(-1)).toBe("not counted: the skipped declarations of Python files");
    expect(scopeSuffix(stats)).toBe(" (not checked: nothing found; not counted: Python)");
    const only = summarise([py]);
    expect(scopeLines(only)).toEqual([
      "scope: counted nothing",
      "not counted: the skipped declarations of Python files",
    ]);
    expect(scopeSuffix(only)).toBe(" (not counted: Python)");
  });

  test("an unparsed file has no part in the scope", async () => {
    const bad = newReport("bad.ts", "typescript");
    bad.error = "parse error";
    expect(scopeLines(summarise([bad]))).toEqual(["scope: counted nothing"]);
    expect(scopeSuffix(summarise([bad]))).toBe("");
  });

  test("the census adds over files, and a plural is a plural", async () => {
    const a = await analyse("export const A = 1;\nexport enum E { X }\n");
    const b = await analyse(
      "export const B = 1;\nexport enum F { X }\nexport namespace N {}\nexport = e;\n",
    );
    const stats = summarise([a, b]);
    expect(stats.skipped).toEqual({
      ...newSkipped(),
      constants: 2,
      constantsMust: 2,
      enums: 2,
      other: 2,
    });
    expect(scopeLines(stats)[1]).toBe(
      "not checked (TypeScript, JavaScript): 2 constants (--constants adds 2 MUST issue(s)), 2 enums, " +
        "2 other exports (namespaces, ambient functions, default expressions, export =)",
    );
  });
});

describe("docs check: the scope line on every run", () => {
  const SRC = `${DOC_FN}export const X = 1;\nexport { y } from './y';\n`;

  test("a PASS names what it did not check, and the old text stays its prefix", async () => {
    const run = await cli(["docs", "check", repo({ "a.ts": SRC })]);
    expect(run.code).toBe(0);
    expect(run.out).toBe(
      [
        "checked 1 file(s) via git ls-files",
        "scope: counted 1 function",
        "not checked (TypeScript, JavaScript): 1 constant (--constants adds 1 MUST issue(s)), " +
          "1 re-export (out of scope: the declaration site carries the comment)",
        "PASS -- 1/1 exported symbols documented, 0 MUST issues (not checked: 1 constant, 1 re-export)",
        "",
      ].join("\n"),
    );
  });

  test("a FAIL states the scope before the list of issues", async () => {
    const run = await cli(["docs", "check", repo({ "a.ts": `export function g() {}\n${SRC}` })]);
    expect(run.code).toBe(1);
    expect(run.out).toBe(
      [
        "checked 1 file(s) via git ls-files",
        "scope: counted 2 functions",
        "not checked (TypeScript, JavaScript): 1 constant (--constants adds 1 MUST issue(s)), " +
          "1 re-export (out of scope: the declaration site carries the comment)",
        "FAIL -- 1 MUST issue(s):",
        "  a.ts:1 g: M1 exported symbol has no doc comment",
        "",
      ].join("\n"),
    );
  });

  test("--constants gates the constants: the same tree fails, with the M1 line of the constant", async () => {
    const root = repo({ "a.ts": SRC });
    const run = await cli(["docs", "check", root, "--constants"]);
    expect(run.code).toBe(1);
    expect(run.out).toContain("scope: counted 1 function, 1 constant\n");
    expect(run.out).toContain(
      "not checked (TypeScript, JavaScript): 1 re-export (out of scope: the declaration site carries the comment)\n",
    );
    expect(run.out).toContain(
      "FAIL -- 1 MUST issue(s):\n  a.ts:3 X: M1 exported symbol has no doc comment\n",
    );
    // The default is unchanged by the earlier call.
    expect((await cli(["docs", "check", root])).code).toBe(0);
  });

  test("the cost that the off mode prints is the count of new MUST issues", async () => {
    const files = {
      "a.ts": "export const A = 1;\n/** The limit. */\nexport const B = 2;\nexport const C = 3;\n",
    };
    const root = repo(files);
    const off = await cli(["docs", "check", root]);
    expect(off.out).toContain("3 constants (--constants adds 2 MUST issue(s))");
    const on = await cli(["docs", "check", root, "--constants"]);
    expect(on.out).toContain("FAIL -- 2 MUST issue(s):");
  });

  test("a documented constant passes with the option on", async () => {
    const run = await cli([
      "docs",
      "check",
      repo({ "a.ts": "/** The limit. */\nexport const X = 1;\n" }),
      "--constants",
    ]);
    expect(run.code).toBe(0);
    expect(run.out).toContain(
      "PASS -- 1/1 exported symbols documented, 0 MUST issues (not checked: nothing found)\n",
    );
  });

  test("a Python file is named as not counted, and a mixed tree has both lines", async () => {
    const run = await cli([
      "docs",
      "check",
      repo({ "a.ts": DOC_FN, "b.py": 'def b():\n    """Returns one."""\n' }),
    ]);
    expect(run.code).toBe(0);
    expect(run.out).toContain("scope: counted 2 functions\n");
    expect(run.out).toContain("not checked (TypeScript, JavaScript): nothing found\n");
    expect(run.out).toContain("not counted: the skipped declarations of Python files\n");
    expect(run.out).toContain("0 MUST issues (not checked: nothing found; not counted: Python)\n");
  });

  test("a Python repository has no census and says so", async () => {
    const run = await cli([
      "docs",
      "check",
      repo({ "b.py": 'def b():\n    """Returns one."""\n' }),
    ]);
    expect(run.out).toBe(
      [
        "checked 1 file(s) via git ls-files",
        "scope: counted 1 function",
        "not counted: the skipped declarations of Python files",
        "PASS -- 1/1 exported symbols documented, 0 MUST issues (not counted: Python)",
        "",
      ].join("\n"),
    );
  });
});

describe("docs check --paths: the ratchet with the option", () => {
  const files = {
    "a.ts": `${DOC_FN}export const X = 1;\n`,
    "b.ts": "export const Y = 2;\n",
  };

  test("the scope covers the changed files only, and the option is off", async () => {
    const run = await cli(["docs", "check", repo(files), "--paths", "a.ts"]);
    expect(run.code).toBe(0);
    expect(run.out).toContain("scope: counted 1 function\n");
    expect(run.out).toContain("1 constant (--constants adds 1 MUST issue(s))");
    expect(run.out).toContain(
      "PASS -- 0 MUST issue(s) in the changed files (not checked: 1 constant)\n",
    );
  });

  test("with the option on, a changed constant fails and an unchanged one does not", async () => {
    const root = repo(files);
    const changed = await cli(["docs", "check", root, "--constants", "--paths", "a.ts"]);
    expect(changed.code).toBe(1);
    expect(changed.out).toContain("a.ts:3 X: M1");
    expect(changed.out).not.toContain("b.ts");
    const other = await cli(["docs", "check", root, "--paths", "b.ts", "--constants"]);
    expect(other.out).toContain("b.ts:1 Y: M1");
    expect(other.out).not.toContain("a.ts:3");
  });

  test("--paths-from takes the option too", async () => {
    const root = repo({ ...files, "changed.txt": "a.ts\n" });
    const run = await cli([
      "docs",
      "check",
      root,
      "--paths-from",
      join(root, "changed.txt"),
      "--constants",
    ]);
    expect(run.code).toBe(1);
    expect(run.out).toContain("a.ts:3 X: M1");
  });

  test("no changed path gates nothing and counts nothing", async () => {
    const run = await cli(["docs", "check", repo(files), "--paths"]);
    expect(run.code).toBe(0);
    expect(run.out).toContain("scope: counted nothing\n");
    expect(run.out).toContain("PASS -- 0 MUST issue(s) in the changed files\n");
  });
});

describe("the option constants: flag and config key", () => {
  const files = { "a.ts": `${DOC_FN}export const X = 1;\n` };

  test("the default is off", async () => {
    expect((await cli(["docs", "check", repo(files)])).code).toBe(0);
  });

  test("the config key switches it on, and a flag wins over the key", async () => {
    const root = repo({ ...files, ".code-docs.json": '{ "constants": true }' });
    const byConfig = await cli(["docs", "check", root]);
    expect(byConfig.code).toBe(1);
    expect(byConfig.out).toContain("a.ts:3 X: M1");
    const flagOff = await cli(["docs", "check", root, "--no-constants"]);
    expect(flagOff.code).toBe(0);
    expect(flagOff.out).toContain("1 constant (--constants adds 1 MUST issue(s))");
  });

  test("the config key false is off, and --constants wins over it", async () => {
    const root = repo({ ...files, ".code-docs.json": '{ "constants": false }' });
    expect((await cli(["docs", "check", root])).code).toBe(0);
    expect((await cli(["docs", "check", root, "--constants"])).code).toBe(1);
  });

  test("the config key coexists with an exclusion", async () => {
    const root = repo({
      ...files,
      "gen/b.ts": "export const Z = 1;\n",
      ".code-docs.json":
        '{ "constants": true, "exclude": [ { "path": "gen/", "reason": "generated" } ] }',
    });
    const run = await cli(["docs", "check", root]);
    expect(run.code).toBe(1);
    expect(run.out).toContain("a.ts:3 X: M1");
    expect(run.out).not.toContain("gen/b.ts");
  });

  for (const bad of ['"yes"', "1", "null", "[]"]) {
    test(`the config value ${bad} is a config error and exits 2`, async () => {
      const run = await cli([
        "docs",
        "check",
        repo({ ...files, ".code-docs.json": `{ "constants": ${bad} }` }),
      ]);
      expect(run.code).toBe(2);
      expect(run.err).toContain(".code-docs.json: 'constants' must be true or false");
    });
  }

  test("--constants and --no-constants together are a usage error", async () => {
    const run = await cli(["docs", "check", repo(files), "--constants", "--no-constants"]);
    expect(run.code).toBe(2);
    expect(run.err).toContain("use --constants or --no-constants, not both");
  });

  test("a value on the flag is a usage error", async () => {
    const run = await cli(["docs", "check", repo(files), "--constants=yes"]);
    expect(run.code).toBe(2);
    expect(run.err).toContain("flag --constants takes no value");
  });

  test("the help names the flag and the config key", async () => {
    const run = await cli(["docs", "--help"]);
    expect(run.out).toContain("--constants");
    expect(run.out).toContain("--no-constants");
    expect(run.out).toContain('"constants": true');
    expect(run.out).toContain("re-exports");
  });
});

describe("docs scan and docs stub with the option", () => {
  test("scan states the scope, and writes it into both reports", async () => {
    const root = repo({ "a.ts": `${DOC_FN}export const X = 1;\nexport { y } from './y';\n` });
    const run = await cli(["docs", "scan", root]);
    expect(run.code).toBe(0);
    expect(run.out).toContain("  scope: counted 1 function\n");
    expect(run.out).toContain(
      "  not checked (TypeScript, JavaScript): 1 constant (--constants adds 1 MUST issue(s)), " +
        "1 re-export (out of scope: the declaration site carries the comment)\n",
    );
    const json = JSON.parse(readFileSync(join(root, "docs/code-docs/coverage.json"), "utf8"));
    expect(json.summary.exported_symbols).toBe(1);
    expect(json.summary.exported_by_kind).toEqual({ function: 1 });
    expect(json.summary.not_checked).toEqual({
      constants: 1,
      constants_must_issues: 1,
      enums: 0,
      re_exports: 1,
      other: 0,
    });
    expect(json.summary.not_counted_languages).toEqual([]);
    const md = readFileSync(join(root, "docs/code-docs/COVERAGE.md"), "utf8");
    expect(md).toContain("## Scope\n");
    expect(md).toContain("- scope: counted 1 function\n");
    expect(md).toContain("1 constant (--constants adds 1 MUST issue(s))");
  });

  test("scan with the option counts the constant as an exported symbol", async () => {
    const root = repo({ "a.ts": `${DOC_FN}export const X = 1;\n` });
    await cli(["docs", "scan", root, "--constants"]);
    const json = JSON.parse(readFileSync(join(root, "docs/code-docs/coverage.json"), "utf8"));
    expect(json.summary.exported_symbols).toBe(2);
    expect(json.summary.exported_by_kind).toEqual({ function: 1, const: 1 });
    expect(json.summary.not_checked.constants).toBe(0);
  });

  test("stub writes a stub for a constant only when the option is on", async () => {
    const root = repo({ "a.ts": "export const X = 1;\n" });
    const off = await cli(["docs", "stub", root]);
    expect(off.out).toContain("0 stub(s) planned");
    const on = await cli(["docs", "stub", root, "--constants", "--apply"]);
    expect(on.code).toBe(0);
    expect(on.out).toContain("wrote a.ts: inserted 1 stub(s)");
    const text = readFileSync(join(root, "a.ts"), "utf8");
    expect(text).toBe(
      "/**\n * TODO: state what this does, in one active-voice sentence.\n */\nexport const X = 1;\n",
    );
  });

  test("a stub for an arrow function constant lists its parameter, and writes no return line", async () => {
    const root = repo({ "a.ts": "export const add = (a: number, b: number) => a + b;\n" });
    await cli(["docs", "stub", root, "--constants", "--apply"]);
    const text = readFileSync(join(root, "a.ts"), "utf8");
    expect(text).toContain(" * @param a - TODO:");
    expect(text).toContain(" * @param b - TODO:");
    expect(text).not.toContain("@returns");
    expect(text.endsWith("export const add = (a: number, b: number) => a + b;\n")).toBe(true);
  });

  test("one statement with several names gets one stub", async () => {
    const root = repo({ "a.ts": "export const a = 1, b = 2;\n" });
    const run = await cli(["docs", "stub", root, "--constants", "--apply"]);
    expect(run.out).toContain("inserted 1 stub(s)");
    expect(readFileSync(join(root, "a.ts"), "utf8").match(/\/\*\*/g)?.length).toBe(1);
  });

  test("two statements on one line keep the rule of two declarations: the second is named", async () => {
    const root = repo({ "a.ts": "export const a = 1; export const b = 2;\n" });
    const run = await cli(["docs", "stub", root, "--constants", "--apply"]);
    expect(run.out).toContain("  wrote a.ts: inserted 1 stub(s)\n");
    expect(run.out).toContain(
      "  cannot place a stub for a.ts:1 b: another token precedes the declaration on its line\n",
    );
  });

  test("the stub of a constant fails the gate on M4 until a writer fills it", async () => {
    const root = repo({ "a.ts": "export const X = 1;\n" });
    await cli(["docs", "stub", root, "--constants", "--apply"]);
    const run = await cli(["docs", "check", root, "--constants"]);
    expect(run.code).toBe(1);
    expect(run.out).toContain("M4 unfilled stub marker");
  });
});

describe("analyseFile with the option", () => {
  test("the options reach the analyser of the language", async () => {
    const root = repo({ "a.ts": "export const X = 1;\n" });
    const off = await analyseFile(root, "a.ts");
    expect(off.symbols).toEqual([]);
    const on = await analyseFile(root, "a.ts", ON);
    expect(on.symbols.map((s) => s.name)).toEqual(["X"]);
  });
});
