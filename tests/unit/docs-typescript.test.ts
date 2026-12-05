/**
 * The TypeScript and JavaScript analyser of `repo-tools docs` (design section 16). The cases port
 * `ts_lang.py` tests of the code-docs skill: the abstract property, `export type *`, the TSDoc
 * parameter names and the neutral dialect. Then they add the grammar choice for `.tsx` and the
 * single-line comment.
 */
import { describe, expect, test } from "bun:test";
import { STUB_MARKER } from "../../src/docs/model.ts";
import { analyseTypeScript, parsesAsTypeScript, sanitise } from "../../src/docs/typescript.ts";
import { only } from "./docs-helpers.ts";

/** The symbols of a TypeScript source. */
async function symbols(source: string, path = "a.ts") {
  return (await analyseTypeScript(path, source)).symbols;
}

const rulesOf = (sym: { issues: { rule: string }[] }): string[] => sym.issues.map((i) => i.rule);

describe("typescript: the public surface and rule M1", () => {
  test("an exported function with no doc comment is M1", async () => {
    const sym = only(await symbols("export function f() {}\n"));
    expect(sym.exported).toBe(true);
    expect(rulesOf(sym)).toEqual(["M1"]);
  });

  test("a function that is not exported is not gated", async () => {
    const sym = only(await symbols("function f() {}\n"));
    expect(sym.exported).toBe(false);
    expect(sym.issues).toEqual([]);
  });

  test("a method of an exported class is not itself exported", async () => {
    const found = await symbols("/** Doc. */\nexport class K {\n  go() {}\n}\n");
    expect(found.map((s) => `${s.name}:${s.kind}:${s.exported}`)).toEqual([
      "K:class:true",
      "go:method:false",
    ]);
  });

  test("the kinds: function, generator, class, abstract class, interface, type alias", async () => {
    const src = [
      "export function a() {}",
      "export function* b() {}",
      "export class C {}",
      "export abstract class D {}",
      "export interface E {}",
      "export type F = string;",
      "",
    ].join("\n");
    const found = await symbols(src);
    expect(found.map((s) => `${s.name}:${s.kind}`)).toEqual([
      "a:function",
      "b:function",
      "C:class",
      "D:class",
      "E:interface",
      "F:type",
    ]);
    expect(found.every((s) => rulesOf(s).join() === "M1")).toBe(true);
  });

  test("the symbols come in document order", async () => {
    const src = "export class K {\n  b() {}\n  a() {}\n}\nexport function z() {}\n";
    expect((await symbols(src)).map((s) => s.name)).toEqual(["K", "b", "a", "z"]);
  });

  test("a test file is exempt from M1 and not from M3", async () => {
    const path = "tests/unit/x.test.ts";
    expect(only(await symbols("export function t() {}\n", path)).issues).toEqual([]);
    const stale =
      "/**\n * Do it.\n * @param gone - Not a parameter.\n */\nexport function t() {}\n";
    expect(rulesOf(only(await symbols(stale, path)))).toContain("M3");
  });
});

describe("typescript: which comment is a doc comment", () => {
  test("a block comment of two stars documents the next declaration", async () => {
    const sym = only(await symbols("/** Returns one. */\nexport function f() {}\n"));
    expect(sym.hasDoc).toBe(true);
    expect(sym.summary).toBe("Returns one.");
    expect(sym.issues).toEqual([]);
  });

  test("a plain block comment and a line comment are not docs", async () => {
    expect(rulesOf(only(await symbols("/* Not doc. */\nexport function f() {}\n")))).toEqual([
      "M1",
    ]);
    expect(rulesOf(only(await symbols("// Not doc.\nexport function f() {}\n")))).toEqual(["M1"]);
  });

  test("a doc comment that another statement separates from the symbol is not its doc", async () => {
    const sym = only(await symbols("/** Doc. */\nconst x = 1;\nexport function f() {}\n"));
    expect(sym.hasDoc).toBe(false);
  });

  test("a line comment between the doc comment and the symbol hides the doc", async () => {
    const sym = only(await symbols("/** Doc. */\n// note\nexport function f() {}\n"));
    expect(sym.hasDoc).toBe(false);
  });

  test("a tool directive between the doc comment and the symbol does not hide the doc", async () => {
    const directives = [
      "// eslint-disable-next-line react-refresh/only-export-components -- hook next to its provider",
      "// @ts-expect-error the typings lag",
      "// prettier-ignore",
      "// biome-ignore lint/suspicious/noExplicitAny: reason",
    ];
    for (const directive of directives) {
      const sym = only(await symbols(`/** Doc. */\n${directive}\nexport function f() {}\n`));
      expect(sym.hasDoc).toBe(true);
      expect(sym.line).toBe(3);
    }
  });

  test("several directives and a decorator between the doc comment and the symbol keep the doc", async () => {
    const src =
      "/** The class. */\n// eslint-disable-next-line x\n// prettier-ignore\n@Dec()\nexport class K {}\n";
    expect(only(await symbols(src)).hasDoc).toBe(true);
  });

  test("a plain line comment before a directive still hides the doc", async () => {
    const src = "/** Doc. */\n// note\n// eslint-disable-next-line x\nexport function f() {}\n";
    expect(only(await symbols(src)).hasDoc).toBe(false);
  });

  test("a directive never documents a symbol by itself", async () => {
    const sym = only(await symbols("// eslint-disable-next-line x\nexport function f() {}\n"));
    expect(rulesOf(sym)).toEqual(["M1"]);
  });

  test("the doc above a directive is read for the parameters, so M3 still runs", async () => {
    const src =
      "/**\n * Adds.\n * @param nope - not a parameter\n */\n// eslint-disable-next-line x\nexport function f(a: number) {}\n";
    expect(rulesOf(only(await symbols(src)))).toContain("M3");
  });

  test("the anchor of an undocumented symbol is the first directive line above it", async () => {
    const two = only(
      await symbols("// eslint-disable-next-line x\n// prettier-ignore\nexport function f() {}\n"),
    );
    expect(two.anchorLine).toBe(1);
    expect(two.line).toBe(3);
    const deco = only(await symbols("// eslint-disable-next-line x\n@Dec()\nexport class K {}\n"));
    expect(deco.anchorLine).toBe(1);
  });

  test("the anchor stays on the symbol when the directive shares a line, a blank line follows it, or the comment is plain", async () => {
    const shared = only(
      await symbols("const a = 1; // eslint-disable-line\nexport function f() {}\n"),
    );
    expect(shared.anchorLine).toBe(2);
    const blank = only(await symbols("// eslint-disable-next-line x\n\nexport function f() {}\n"));
    expect(blank.anchorLine).toBe(3);
    const plain = only(await symbols("// note\nexport function f() {}\n"));
    expect(plain.anchorLine).toBe(2);
  });

  test("a doc comment before a decorator documents the decorated class", async () => {
    const src = "/** The class. */\n@Dec()\nexport class K {}\n";
    const sym = only(await symbols(src));
    expect(sym.hasDoc).toBe(true);
    expect(sym.line).toBe(3);
    expect(sym.anchorLine).toBe(2);
  });

  test("the anchor of an undocumented exported class is its first line, the decorator", async () => {
    const sym = only(await symbols("@Dec()\nexport class K {}\n"));
    expect(sym.anchorLine).toBe(1);
    expect(sym.line).toBe(2);
  });
});

describe("typescript: an overload set has one documentation", () => {
  const overloaded = [
    "/** Doubles a value. */",
    "export function f(a: string): string;",
    "export function f(a: number): number;",
    "export function f(a: string | number): string | number {",
    "  return a;",
    "}",
    "",
  ].join("\n");

  test("the doc of the first overload covers the implementation signature", async () => {
    const sym = only(await symbols(overloaded));
    expect(sym.name).toBe("f");
    expect(sym.hasDoc).toBe(true);
    expect(sym.summary).toBe("Doubles a value.");
    expect(sym.issues).toEqual([]);
  });

  test("an overload set with no doc comment at all is still M1", async () => {
    const src = overloaded.replace("/** Doubles a value. */\n", "");
    expect(rulesOf(only(await symbols(src)))).toEqual(["M1"]);
  });

  test("a doc on a later overload only does not cover the first one's set", async () => {
    const src = [
      "export function f(a: string): string;",
      "/** Doubles a number. */",
      "export function f(a: number): number;",
      "export function f(a: string | number): string | number {",
      "  return a;",
      "}",
      "",
    ].join("\n");
    expect(rulesOf(only(await symbols(src)))).toEqual(["M1"]);
  });

  test("the implementation of another name does not borrow the doc", async () => {
    const src = [
      "/** Doubles a value. */",
      "export function f(a: string): string;",
      "export function g(a: string): string {",
      "  return a;",
      "}",
      "",
    ].join("\n");
    const found = await symbols(src);
    expect(found.map((s) => `${s.name}:${s.hasDoc}`)).toEqual(["g:false"]);
  });

  test("a statement between the overloads and the implementation ends the set", async () => {
    const src = [
      "/** Doubles a value. */",
      "export function f(a: string): string;",
      "const x = 1;",
      "export function f(a: string): string {",
      "  return a;",
      "}",
      "",
    ].join("\n");
    expect(rulesOf(only(await symbols(src)))).toEqual(["M1"]);
  });

  test("the own doc of the implementation wins over the doc of the first overload", async () => {
    const src = [
      "/** First. */",
      "export function f(a: string): string;",
      "/** Implementation. */",
      "export function f(a: string): string {",
      "  return a;",
      "}",
      "",
    ].join("\n");
    expect(only(await symbols(src)).summary).toBe("Implementation.");
  });

  test("an overload set that is not exported takes the same doc and stays ungated", async () => {
    const src = [
      "/** Doubles a value. */",
      "function f(a: string): string;",
      "function f(a: number): number;",
      "function f(a: string | number): string | number {",
      "  return a;",
      "}",
      "",
    ].join("\n");
    const sym = only(await symbols(src));
    expect(sym.exported).toBe(false);
    expect(sym.hasDoc).toBe(true);
  });

  test("the overloads of a class member set give the implementation the first doc", async () => {
    const src = [
      "/** The class. */",
      "export class K {",
      "  /** Doubles a value. */",
      "  go(a: string): string;",
      "  go(a: number): number;",
      "  go(a: string | number): string | number {",
      "    return a;",
      "  }",
      "}",
      "",
    ].join("\n");
    const found = await symbols(src);
    const go = found.find((s) => s.name === "go");
    expect(go?.hasDoc).toBe(true);
    expect(go?.summary).toBe("Doubles a value.");
  });

  test("a documented parameter is checked against the implementation (M3 still runs)", async () => {
    const src = [
      "/**",
      " * Doubles a value.",
      " * @param gone - A parameter that no signature has.",
      " */",
      "export function f(a: string): string;",
      "export function f(a: string | number): string | number {",
      "  return a;",
      "}",
      "",
    ].join("\n");
    expect(rulesOf(only(await symbols(src)))).toEqual(["M3"]);
  });
});

describe("typescript: the summary", () => {
  test("a one-line comment has its closing delimiter removed", async () => {
    const sym = only(await symbols("/** Returns one. */\nexport function f() {}\n"));
    expect(sym.summary).toBe("Returns one.");
    expect(rulesOf(sym)).not.toContain("S2");
  });

  test("the first prose line is the summary, and a tag line is not prose", async () => {
    const src = "/**\n * @internal\n *\n * Does a thing.\n * More.\n */\nexport function f() {}\n";
    expect(only(await symbols(src)).summary).toBe("Does a thing.");
  });

  test("a comment of only tags has no summary: M2", async () => {
    const src = "/**\n * @param x - A thing.\n */\nexport function f(x: number) {}\n";
    expect(rulesOf(only(await symbols(src)))).toContain("M2");
  });

  test("an empty comment is M2", async () => {
    expect(rulesOf(only(await symbols("/** */\nexport function f() {}\n")))).toEqual(["M2"]);
  });

  test("S2 flags a summary with no full stop", async () => {
    const sym = only(await symbols("/** Returns one */\nexport function f() {}\n"));
    expect(rulesOf(sym)).toEqual(["S2"]);
    expect(sym.issues[0]?.tier).toBe("SHOULD");
  });

  // The Python tool counted the opening delimiter as the 21st word of this 20-word sentence.
  test("the comment delimiters are not words: a sentence of 20 words passes", async () => {
    const src =
      "/** True when a walk can start at `dir`: it exists and it is not a link (a link is recorded). */\nexport function f() {}\n";
    expect(only(await symbols(src)).issues).toEqual([]);
  });

  test("the first sentence is checked for Simplified Technical English", async () => {
    const sym = only(
      await symbols("/** Call it in order to reset the state. */\nexport function f() {}\n"),
    );
    expect(rulesOf(sym)).toEqual(["S6/STE-WORD"]);
  });

  test("a surviving stub marker is M4", async () => {
    const src = `/**\n * ${STUB_MARKER} state what this does.\n */\nexport function f() {}\n`;
    expect(rulesOf(only(await symbols(src)))).toContain("M4");
  });
});

describe("typescript: parameters", () => {
  const params = async (signature: string) =>
    only((await symbols(`export function f(${signature}) {}\n`)).filter((s) => s.name === "f"))
      .params;

  test("plain, optional, defaulted and typed parameters", async () => {
    expect(await params("a: number, b?: string, c = 1, d: boolean = true")).toEqual([
      "a",
      "b",
      "c",
      "d",
    ]);
  });

  test("a destructured parameter gives the names that it binds", async () => {
    expect(await params("{ a, b }: { a: number; b: number }")).toEqual(["a", "b"]);
    expect(await params("[p, q]: number[]")).toEqual(["p", "q"]);
    expect(await params("{ a: renamed }: { a: number }")).toEqual(["renamed"]);
  });

  test("a rest parameter gives its name", async () => {
    expect(await params("first: number, ...rest: number[]")).toEqual(["first", "rest"]);
  });

  test("a class and an interface have no parameters", async () => {
    const found = await symbols(
      "export class K { constructor(x: number) {} }\nexport interface I {}\n",
    );
    expect(found.filter((s) => s.kind !== "method").every((s) => s.params.length === 0)).toBe(true);
  });

  test("an untyped TSDoc @param keeps its whole name", async () => {
    const src =
      "/**\n * Do it.\n * @param alpha - First.\n * @param beta - Second.\n */\nexport function f(alpha: number, beta: number) {}\n";
    const sym = only(await symbols(src));
    expect(sym.docParams).toEqual(["alpha", "beta"]);
    expect(sym.issues).toEqual([]);
  });

  test("a typed JSDoc @param gives the name after the brace", async () => {
    const src = "/**\n * Do it.\n * @param {string} x - A thing.\n */\nexport function f(x) {}\n";
    expect(only(await symbols(src, "a.js")).docParams).toEqual(["x"]);
  });

  test("a stale documented parameter is M3", async () => {
    const src =
      "/**\n * Do it.\n * @param gone - Not here.\n */\nexport function f(x: number) {}\n";
    const m3 = only(await symbols(src)).issues.filter((i) => i.rule === "M3");
    expect(m3.map((i) => i.detail)).toEqual([
      "documents parameter 'gone' which is not in the signature",
    ]);
  });
});

describe("typescript: the dialect", () => {
  const typed = "/**\n * Do it.\n * @param {string} x - A thing.\n */\nexport function f(x) {}\n";
  const tsdoc = "/**\n * Do it.\n * @param x - A thing.\n */\nexport function g(x: string) {}\n";

  test("a typed tag is JSDoc and a dashed @param is TSDoc", async () => {
    const js = await analyseTypeScript("a.js", typed);
    expect([...js.dialects]).toEqual(["jsdoc"]);
    const ts = await analyseTypeScript("a.ts", tsdoc);
    expect([...ts.dialects]).toEqual(["tsdoc"]);
  });

  test("a comment with neither is neutral and counts for no dialect", async () => {
    const report = await analyseTypeScript(
      "a.ts",
      "/** Plain. */\nexport function f() {}\n\n" +
        typed.replace("export function f(x)", "export function h(x: string)"),
    );
    expect([...report.dialects]).toEqual(["jsdoc"]);
  });

  test("a file with both dialects reports both", async () => {
    const report = await analyseTypeScript("a.ts", `${typed}\n${tsdoc}`);
    expect([...report.dialects].sort()).toEqual(["jsdoc", "tsdoc"]);
  });

  test("S5: a typed @param in a TypeScript file restates the annotation; in JavaScript it does not", async () => {
    const ts = only(await symbols(typed, "a.ts"));
    expect(rulesOf(ts)).toContain("S5");
    const js = only(await symbols(typed, "a.js"));
    expect(rulesOf(js)).not.toContain("S5");
  });
});

describe("typescript: syntax the grammar reads only after a rewrite", () => {
  test("a property named abstract parses, and the rewrite keeps the length", async () => {
    const src = "export interface E {\n  abstract: string;\n  abstract?: number;\n}\n";
    expect(sanitise(src)).toHaveLength(src.length);
    const report = await analyseTypeScript("a.ts", src);
    expect(report.error).toBe("");
    expect(report.symbols.map((s) => s.name)).toEqual(["E"]);
  });

  test("an abstract class is still an abstract class after the rewrite", async () => {
    const src = "export abstract class A {\n  abstract run(): void;\n}\n";
    expect(sanitise(src)).toBe(src);
    expect(only((await symbols(src)).filter((s) => s.kind === "class")).name).toBe("A");
  });

  test("export type * from parses, and the rewrite keeps the length", async () => {
    const src = 'export type * from "./m";\nexport function f() {}\n';
    expect(sanitise(src)).toHaveLength(src.length);
    const report = await analyseTypeScript("a.ts", src);
    expect(report.error).toBe("");
    expect(report.symbols.map((s) => s.name)).toEqual(["f"]);
  });

  test("a type-only named export is left alone", () => {
    const src = 'export type { T } from "./m";\n';
    expect(sanitise(src)).toBe(src);
  });

  // ES2018 allows an invalid escape in a tagged template: the raw text is the source, and the cooked
  // text is undefined. A LaTeX test writes `String.raw` with `\usepackage` and `\unit`.
  const BS = "\\";

  test("an invalid unicode or hex escape in a tagged template parses, and the rewrite keeps the length", async () => {
    const src = [
      "export function f() {",
      `  return String.raw\`${BS}usepackage{x}\` + tag\`a${BS}xyz\${1}${BS}u12 ${BS}u{zz} ${BS}x4\`;`,
      "}",
      "",
    ].join("\n");
    expect(src).toContain(`${BS}usepackage`);
    expect(sanitise(src)).toHaveLength(src.length);
    expect(sanitise(src)).not.toContain(`${BS}u`);
    expect(sanitise(src)).not.toContain(`${BS}x`);
    const report = await analyseTypeScript("a.ts", src);
    expect(report.error).toBe("");
    expect(report.symbols.map((s) => s.name)).toEqual(["f"]);
  });

  test("a valid escape and an escaped backslash stay as written", () => {
    const valid = [
      `${BS}u0041`,
      `${BS}u{1F600}`,
      `${BS}x41`,
      `${BS}n`,
      `${BS}${BS}usepackage`,
      `${BS}${BS}${BS}u0041`,
      `${BS}${BS}x`,
    ];
    for (const sequence of valid) {
      const src = `const a = tag\`${sequence}\`;\n`;
      expect(sanitise(src)).toBe(src);
    }
  });
});

describe("typescript: the grammar follows the extension", () => {
  const jsx = "export function View() {\n  return <div>hi</div>;\n}\n";

  test("a .tsx file with JSX parses and a .ts file with JSX does not", async () => {
    expect((await analyseTypeScript("a.tsx", jsx)).error).toBe("");
    expect((await analyseTypeScript("a.ts", jsx)).error).toContain("parse error");
  });

  test("a .jsx file uses the TSX grammar", async () => {
    const report = await analyseTypeScript("a.jsx", jsx);
    expect(report.error).toBe("");
    expect(only(report.symbols).name).toBe("View");
  });

  test.each(["a.js", "a.mjs", "a.cjs"])("%s that holds JSX parses and is read", async (path) => {
    const report = await analyseTypeScript(path, jsx);
    expect(report.error).toBe("");
    expect(only(report.symbols).name).toBe("View");
  });

  test("an angle-bracket type assertion parses in .ts and not in .tsx", async () => {
    const src = "export function f(x: unknown) {\n  return <string>x;\n}\n";
    expect((await analyseTypeScript("a.ts", src)).error).toBe("");
    expect((await analyseTypeScript("a.tsx", src)).error).toContain("parse error");
  });
});

describe("typescript: a bare ampersand in JSX text", () => {
  // React and tsc accept `Review & Start`. The grammar reads the `&` as an error node.
  const doc = "/** The view. */\n";

  test("a .tsx file with an ampersand in an element text parses, and its symbol is read", async () => {
    const src = `${doc}export function View() {\n  return <h3>Review & Start</h3>;\n}\n`;
    const report = await analyseTypeScript("a.tsx", src);
    expect(report.error).toBe("");
    const sym = only(report.symbols);
    expect(sym.name).toBe("View");
    expect(sym.line).toBe(2);
    expect(sym.hasDoc).toBe(true);
  });

  test("several ampersands in one text and in a fragment parse", async () => {
    const src = `${doc}export function View() {\n  return (\n    <>\n      <p>A & B & C</p>\n      Tips & Tricks\n    </>\n  );\n}\n`;
    const report = await analyseTypeScript("a.tsx", src);
    expect(report.error).toBe("");
    expect(only(report.symbols).name).toBe("View");
  });

  test("the positions after the repaired text are the positions of the source", async () => {
    const src = `${doc}export function View() {\n  return <h3>Review & Start</h3>;\n}\n\nexport function Other() {}\n`;
    const names = (await symbols(src, "a.tsx")).map((s) => `${s.name}:${s.line}`);
    expect(names).toEqual(["View:2", "Other:6"]);
  });

  test("an ampersand that is a real error outside JSX text stays an error", async () => {
    const report = await analyseTypeScript("a.tsx", "export const x = & 5;\n");
    expect(report.error).toContain("parse error");
    expect(report.symbols).toEqual([]);
  });

  test("a real error beside a repaired ampersand is still reported", async () => {
    const src = "export function View() {\n  return <h3>A & B</h3>;\n}\nexport function (\n";
    expect((await analyseTypeScript("a.tsx", src)).error).toContain("parse error");
  });

  test("parsesAsTypeScript accepts the same text, so the stub writer does not refuse the file", () => {
    return analyseTypeScript("a.tsx", "export const x = 1;\n").then(() => {
      expect(parsesAsTypeScript("a.tsx", "export const V = () => <b>A & B</b>;\n")).toBe(true);
      expect(parsesAsTypeScript("a.tsx", "export const x = & 5;\n")).toBe(false);
    });
  });
});

describe("typescript: an import() type expression", () => {
  // tsc accepts `import("fs").Dirent[]` and `typeof import("m")` in a type. The grammar reads the
  // import call as a member expression, so it cannot take `[]` after it, and it reads
  // `f<typeof import("m")>()` as a comparison. Both give error nodes.
  const doc = "/** The reader. */\n";

  test("an import type followed by [] parses, and its symbol is read", async () => {
    const src = `${doc}export function read(): number {\n  let items: import("fs").Dirent[];\n  return items.length;\n}\n`;
    const report = await analyseTypeScript("a.ts", src);
    expect(report.error).toBe("");
    const sym = only(report.symbols);
    expect(sym.name).toBe("read");
    expect(sym.line).toBe(2);
    expect(sym.hasDoc).toBe(true);
  });

  test("typeof import() as the type argument of a call parses", async () => {
    const src = `${doc}export async function load() {\n  return importOriginal<typeof import("../m")>();\n}\n`;
    const report = await analyseTypeScript("a.ts", src);
    expect(report.error).toBe("");
    expect(only(report.symbols).name).toBe("load");
  });

  test("an import call that spans lines keeps the line of every later symbol", async () => {
    const src = 'export function a(x: import(\n  "fs"\n).Dirent[]) {}\nexport function b() {}\n';
    const names = (await symbols(src)).map((s) => `${s.name}:${s.line}`);
    expect(names).toEqual(["a:1", "b:4"]);
  });

  test("a .tsx file reads the same import type", async () => {
    const src = `${doc}export function View() {\n  const xs: import("fs").Dirent[] = [];\n  return <b>{xs.length}</b>;\n}\n`;
    const report = await analyseTypeScript("a.tsx", src);
    expect(report.error).toBe("");
    expect(only(report.symbols).name).toBe("View");
  });

  test("a real error beside an import type is still reported", async () => {
    const src = 'let items: import("fs").Dirent[];\nexport function (\n';
    expect((await analyseTypeScript("a.ts", src)).error).toContain("parse error");
  });

  test("a file that parses without the repair is not rewritten", async () => {
    const src = `${doc}export async function lazy() {\n  return import("./x");\n}\n`;
    const report = await analyseTypeScript("a.ts", src);
    expect(report.error).toBe("");
    expect(only(report.symbols).name).toBe("lazy");
  });

  test("parsesAsTypeScript accepts the same text, so the stub writer does not refuse the file", () => {
    return analyseTypeScript("a.ts", "export const x = 1;\n").then(() => {
      expect(parsesAsTypeScript("a.ts", 'export let v: import("fs").Dirent[] = [];\n')).toBe(true);
      expect(parsesAsTypeScript("a.ts", 'let v: import("fs").Dirent[];\nexport function (\n')).toBe(
        false,
      );
    });
  });
});

describe("typescript: a parse error", () => {
  test("is reported on the file, not raised, and no symbol is guessed", async () => {
    const report = await analyseTypeScript("bad.ts", "export function (\n");
    expect(report.error).toBe("parse error (tree-sitter reported ERROR nodes)");
    expect(report.symbols).toEqual([]);
  });

  test("parsesAsTypeScript tells a valid text from an invalid one, and reads a BOM", async () => {
    await analyseTypeScript("a.ts", "export const x = 1;\n");
    expect(parsesAsTypeScript("a.ts", "export const x = 1;\n")).toBe(true);
    expect(parsesAsTypeScript("a.ts", "export function (\n")).toBe(false);
    expect(parsesAsTypeScript("a.ts", "\uFEFFexport const x = 1;\n")).toBe(true);
  });
});
