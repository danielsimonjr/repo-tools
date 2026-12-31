/** The parts of `repo-tools api` that need no compiler. */
import { describe, expect, test } from "bun:test";
import { categoryOf, cleanType, compareNames, trimOptional } from "../../src/api/extract.ts";
import { inline, prose } from "../../src/api/html.ts";
import { parseExample } from "../../src/api/jsdoc.ts";
import { codeSpan, fenced } from "../../src/api/markdown.ts";
import { parseJsonOverlay, parseMarkdownOverlay } from "../../src/api/overlays.ts";
import { checkApiSection, mergeApiConfig } from "../../src/api/settings.ts";

const fail = (message: string): Error => new Error(message);

describe("settings", () => {
  test("refuses an unknown key, no entries, a repeated id and a path outside the root", () => {
    const entry = { id: "a", entryFile: "src/index.ts" };
    for (const [value, text] of [
      [{ nam: "x" }, "unknown key 'api.nam'"],
      [{ entries: [] }, "at least one entry"],
      [{ entries: [entry, { ...entry, id: "A" }] }, "repeats the id"],
      [{ entries: [{ id: "../a", entryFile: "x.ts" }] }, "must be a folder name"],
      [{ markdownOut: "../docs" }, "must stay below the root"],
      [{ markdownOut: "C:\\docs" }, "relative to the root"],
    ] as const) {
      expect(() => checkApiSection(value, fail)).toThrow(text);
    }
  });

  test("a flag wins over the file, and the file over the default", () => {
    const config = mergeApiConfig({ htmlOut: "a" }, { htmlOut: "b", name: "N" }, "@x/pkg");
    expect(config).toMatchObject({
      htmlOut: "a",
      name: "N",
      markdownOut: "docs/reference/exports",
    });
    expect(config.entries).toMatchObject([{ id: "pkg", entryFile: "src/index.ts" }]);
  });
});

describe("text", () => {
  test("a type text holds no local path", () => {
    expect(cleanType('Map<import("C:/x/y").A, typeof import("/z")>')).toBe(
      'Map<A, typeof import("...")>',
    );
  });

  test("an optional parameter loses its redundant undefined, and no other type does", () => {
    expect(trimOptional("f(a?: A | undefined, b?: 'x' | undefined): R | undefined")).toBe(
      "f(a?: A, b?: 'x'): R | undefined",
    );
    for (const same of ["f(cb?: () => A | undefined)", "f(a: A | undefined)"]) {
      expect(trimOptional(same)).toBe(same);
    }
  });

  test("names sort without regard to case, lower case first", () => {
    expect(["b", "A", "a", "B"].sort(compareNames)).toEqual(["a", "A", "b", "B"]);
  });

  test("the category is the first rule, else the source folder, else the file", () => {
    expect(categoryOf("core/src/x/a.ts", { "src/x/": "X" })).toBe("X");
    expect(categoryOf("core/src/x/a.ts", {})).toBe("x");
    expect(categoryOf("src/index.ts", {})).toBe("root");
    expect(categoryOf("src/box-draw.ts", {})).toBe("box");
  });

  test("a fence and a code span are longer than the marks in the code", () => {
    expect(fenced("```\na\n```", "ts")[0]).toBe("````ts");
    expect(codeSpan("a `b`")).toBe("`` a `b` ``");
  });

  test("an example with text and two fences gives two examples", () => {
    expect(parseExample("First:\n```ts\na()\n```\nThen:\n```ts\nb()\n```")).toMatchObject([
      { description: "First:", input: "a()" },
      { description: "Then:", input: "b()" },
    ]);
  });

  test("inline HTML escapes text and refuses a hidden unsafe scheme", () => {
    expect(inline("<b> *x* 2 * 3 * 4")).toBe("&lt;b&gt; <em>x</em> 2 * 3 * 4");
    expect(inline("[a](java\u0001script:x)")).toBe("a");
    expect(inline("[a](b.md)", (h) => h.replace(".md", ".html"))).toBe('<a href="b.html">a</a>');
    expect(prose("a\n\n- b\n- c")).toBe("<p>a</p>\n<ul><li>b</li>\n<li>c</li></ul>");
  });
});

describe("hand-written content", () => {
  test("JSON: refuses an unknown key and a wrong type", () => {
    expect(() => parseJsonOverlay('{"defnition":"x"}', "f")).toThrow("f: unknown key 'defnition'");
    expect(() => parseJsonOverlay('{"details":"x"}', "f")).toThrow("'details' has the wrong type");
  });

  test("Markdown: usage in a fence, a `##` line in code, and an example with its output", () => {
    const text =
      "## Usage\n```ts\nf(x)\n```\n## Examples\n### One\nRun it.\n```ts\n## not a heading\nf(1)\n```\n```text\n1\n```\n## See Also\n- Box#get\n";
    expect(parseMarkdownOverlay(text, "f")).toEqual({
      usage: "f(x)",
      examples: [
        {
          section: "One",
          description: "Run it.",
          input: "## not a heading\nf(1)",
          output: "1",
          executed: true,
        },
      ],
      seeAlso: [{ name: "Box", member: "get" }],
    });
    expect(() => parseMarkdownOverlay("## Usge\nx\n", "f")).toThrow("unknown heading '## Usge'");
  });
});
