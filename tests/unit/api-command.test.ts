/** `repo-tools api` on a small repository: the pages, the check, the refusals and the HTML. */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { run } from "../../src/api/index.ts";
import { SLOW_TEST_TIMEOUT_MS } from "./slow-test.ts";
import { makeTempDir } from "./temp.ts";

const TYPESCRIPT = join(import.meta.dir, "../../node_modules/typescript");
const PAGES = "docs/reference/exports/demo";

/** A type text of more than 600 characters. Its last member shows a cut. */
const LONG = Array.from({ length: 90 }, (_, i) => `"m${i}"`).join(" | ");

const FILES: Record<string, string> = {
  "package.json": JSON.stringify({
    name: "@acme/demo",
    version: "1.2.3",
    repository: "git+https://github.com/acme/demo.git",
  }),
  "tsconfig.json": JSON.stringify({
    compilerOptions: { strict: true, lib: ["ES2022"], types: [] },
  }),
  "src/index.ts":
    'export * from "./shapes.js";\nexport { index, hidden } from "./more.js";\nexport type { Dep } from "@lib/dep";\n',
  "node_modules/@lib/dep/package.json": JSON.stringify({ name: "@lib/dep", types: "index.d.ts" }),
  "node_modules/@lib/dep/index.d.ts":
    "/** From a library. */\nexport interface Dep { a: number }\n",
  "src/shapes.ts": `/**
 * Adds two numbers. See {@link Shape}.
 *
 * - first rule
 * - second rule
 *
 * @param a the first
 * @throws {RangeError} on a bad input
 * @example <caption>Small</caption>
 * \`\`\`ts
 * add(1, 2)
 * \`\`\`
 */
export function add(a: number, b?: number) { return b === undefined ? undefined : a + b; }
export interface Shape<T> {
  /** The size. */
  size?: T | null;
  /** Draws. */
  draw?(x: number): string;
  (n: number): boolean;
  readonly [key: string]: unknown;
}
/** A box. */
export class Box<T> extends Error {
  static x = 1;
  /** Gets by number. */
  get(n: number): T;
  get(n: string): T[];
  get(_n: unknown): never { throw this; }
  X = 2;
  x = 3;
  private secret = 4;
}
/** A mode. */
export const Mode = { a: "a" } as const;
export type Mode = "a";
/** Long. */
export type Long = ${LONG};
/** Holds long types. */
export interface Wide {
  /** Long. */
  value: ${LONG};
}
/** A long value. */
export const wide = { value: null as unknown as ${LONG} };
`,
  "src/ns.ts":
    "/** Doubles. */\nexport const twice = (n: number) => n * 2;\nexport type Id = string;\n",
  "src/node.ts": 'export { add } from "./shapes.js";\nexport * as tools from "./ns.js";\n',
  "src/more.ts": `/** Has the name of the category page. */
export const index = 1;
/** @internal */
export const hidden = 2;
`,
  "docs/reference/content/demo/add.json": JSON.stringify({
    definition: "Sums. `0.5 * m * v` stays.\n\nSecond part [bad](javascript:alert(1)).",
    seeAlsoText: "See [`index`](index.md), [`Box.get`](Box.md#member-get) and [other](other.md).",
    seeAlso: [{ name: "Box", member: "get" }, "Missing"],
  }),
};

const root = makeTempDir("api");
const write = (path: string, text: string): void => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};
const read = (path: string): string => readFileSync(join(root, path), "utf8");

async function api(...args: string[]) {
  let out = "";
  let err = "";
  const code = await run([root, `--typescript=${TYPESCRIPT}`, ...args], {
    stdout: (s) => {
      out += s;
    },
    stderr: (s) => {
      err += s;
    },
  });
  return { code, out, err };
}

beforeAll(async () => {
  for (const [path, text] of Object.entries(FILES)) write(path, text);
  const r = await api("--html=site", "--source-ref=abc123", "--stats");
  expect(r.err).toBe("");
  expect(r.code).toBe(0);
  expect(r.out).toContain("9 exports, 8 documented, 1 unverified, 1 with hand-written content");
  expect(r.out).toContain("kinds: class=1 const=3 function=1 interface=3 type=1");
}, SLOW_TEST_TIMEOUT_MS);
afterAll(() => rmSync(root, { recursive: true, force: true }));

/** The page file of an export, from the category page. Two names can differ only by case. */
const pageFile = (name: string): string =>
  new RegExp(`\\[\`${name}\`\\]\\(([^)]+)\\)`).exec(read(`${PAGES}/shapes/index.md`))?.[1] ?? "";

describe("the pages", () => {
  test("a function: inferred type, parameters, list items, throws and example", () => {
    const page = read(`${PAGES}/shapes/add.md`);
    expect(page).toContain("function add(a: number, b?: number): number | undefined");
    expect(page).toContain("add(a, b?)");
    expect(page).toContain("- first rule\n- second rule\n- **Param:** a the first");
    expect(page).toContain("- **Throws:** RangeError on a bad input");
    expect(page).toContain("### Small\n\n**In[1]:=**\n```ts\nadd(1, 2)\n```");
    expect(page).toContain("import { add } from '@acme/demo';");
    expect(page).toContain("https://github.com/acme/demo/blob/abc123/src/shapes.ts#L14");
    expect(page).toContain("[`Box.get`](Box.md#member-get) · `Missing`");
  });

  test("an interface: null stays, and the optional method, call and index lines are there", () => {
    const page = read(`${PAGES}/shapes/Shape.md`);
    expect(page).toContain("interface Shape<T>");
    expect(page).toContain("`size?: T | null` — The size.");
    expect(page).toContain("`draw?(x: number): string` — Draws.");
    expect(page).toContain("`(n: number): boolean`");
    expect(page).toContain("`readonly [key: string]: unknown`");
    expect(page).toContain("import type { Shape }");
    expect(page).toContain("**Unverified:**");
  });

  test("a class: overloads, unique anchors, no private and no inherited library member", () => {
    const page = read(`${PAGES}/shapes/Box.md`);
    expect(page).toContain("class Box<T>");
    expect(page).toContain(
      "`get(n: number): T` — Gets by number.\n- `get(n: string): T[]` — *Overload*",
    );
    const ids = [...page.matchAll(/<a id="([^"]+)">/g)].map((m) => m[1]);
    expect(ids.sort()).toEqual(["member-get", "member-static-x", "member-x", "member-x-2"]);
    expect(page).not.toContain("secret");
  });

  test("a value and a type with one name show both and import the value", () => {
    const page = read(`${PAGES}/shapes/Mode.md`);
    expect(page).toContain('const Mode: { readonly a: "a"; }\ntype Mode = "a";');
    expect(page).toContain("import { Mode }");
  });

  test("an export with the name `index` does not replace the category page; @internal is out", () => {
    expect(read(`${PAGES}/more/index.md`)).toContain("| [`index`](index-const-2.md) |");
    expect(existsSync(join(root, PAGES, "more/hidden.md"))).toBe(false);
  });

  test("a page never cuts the text of a type", () => {
    for (const name of ["Long", "Wide", "wide"]) {
      const page = read(`${PAGES}/shapes/${pageFile(name)}`);
      expect(page).toContain('"m89"');
      expect(page).not.toContain("...");
    }
  });

  test("a link in the hand-written text goes to the folder of the export", () => {
    const page = read(`${PAGES}/shapes/add.md`);
    expect(page).toContain(
      "See [`index`](../more/index-const-2.md), [`Box.get`](Box.md#member-get) and [other](other.md).",
    );
  });

  test("an export of a library links to its package and not to a file of the repository", () => {
    const page = read(`${PAGES}/root/Dep.md`);
    expect(page).toContain("[`@lib/dep/index.d.ts:2`](https://www.npmjs.com/package/@lib/dep)");
    expect(page).not.toContain("node_modules");
    const html = read("site/exports/demo/root/Dep.html");
    expect(html).toContain(
      '<a href="https://www.npmjs.com/package/@lib/dep"><code>@lib/dep/index.d.ts:2',
    );
    expect(html).not.toContain("node_modules");
  });

  test("the HTML keeps each paragraph and arithmetic, and drops an unsafe link", () => {
    const page = read("site/exports/demo/shapes/add.html");
    expect(page).toContain("<code>0.5 * m * v</code>");
    expect(page).toContain("Second part");
    expect(page).not.toContain("javascript:");
    expect(page).toContain('href="Box.html#member-get"');
  });
});

describe("the website", () => {
  test("the home page has the counts and a card that finds each export of the category", () => {
    const page = read("site/index.html");
    expect(page).toContain('<div class="stat-value">9</div><div class="stat-label">Exports</div>');
    expect(page).toContain('<div class="stat-value">v1.2.3</div>');
    expect(page).toContain('data-search="shapes add box long mode shape wide wide"');
    expect(page).toContain('<a href="exports/demo/shapes/index.html">');
  });

  test("a category page groups the cards by kind and shows the syntax or the import line", () => {
    const page = read("site/exports/demo/shapes/index.html");
    const kinds = [...page.matchAll(/id="kind-(\w+)"/g)].map((m) => m[1]);
    expect(kinds).toEqual(["class", "function", "const", "interface", "type"]);
    expect(page).toContain('<div class="example">add(a, b?)</div>');
    expect(page).toContain("import type { Shape } from '@acme/demo';");
    expect(page).toContain("No doc comment in the source.");
  });

  test("an export page has the sections in the order of the MathTS reference", () => {
    const page = read("site/exports/demo/shapes/add.html");
    const sections = [...page.matchAll(/<h2 id="([^"]+)">/g)].map((m) => m[1]);
    expect(sections).toEqual(["import", "usage", "details", "examples", "see-also", "reference"]);
    expect(page).toContain('<a href="index.html#add">shapes</a> &rsaquo; function');
    expect(read("site/exports/demo/shapes/index.html")).toContain('id="add"');
  });
});

describe("the check and the refusals", () => {
  const page = `${PAGES}/shapes/Mode.md`;

  test(
    "passes on current pages, also with CRLF; fails on a changed, an old and an orphan file",
    async () => {
      const good = read(page);
      write(page, good.replaceAll("\n", "\r\n"));
      expect(await api("--check", "--html=site")).toMatchObject({ code: 0, err: "" });

      write(page, good.replace("A mode.", "Another mode."));
      write(`${PAGES}/shapes/Gone.md`, "<!-- BEGIN GENERATED (api-docs-gen) -->\n");
      write(`${PAGES}/shapes/notes.md`, "my notes\n");
      write("docs/reference/content/demo/Gone.json", "{}");
      const r = await api("--check");
      expect(r.code).toBe(1);
      expect(r.err).toContain("0 missing, 1 stale, 1 extra, 1 content without an export");
      expect(read(page)).toContain("Another mode.");

      const w = await api();
      expect(w.code).toBe(0);
      expect(w.err).toContain("docs/reference/content/demo/Gone.json matches no export");
      expect(existsSync(join(root, PAGES, "shapes/Gone.md"))).toBe(false);
      expect(read(`${PAGES}/shapes/notes.md`)).toBe("my notes\n");
      expect(existsSync(join(root, "docs/reference/content/demo/Gone.json"))).toBe(true);
      rmSync(join(root, "docs/reference/content/demo/Gone.json"));
    },
    SLOW_TEST_TIMEOUT_MS,
  );

  test(
    "refuses to replace a hand-written file and changes nothing",
    async () => {
      const good = read(page);
      write(page, "mine\n");
      const r = await api();
      expect(r.code).toBe(2);
      expect(r.err).toContain(`refused to replace ${page}`);
      expect(read(page)).toBe("mine\n");
      write(page, good);
    },
    SLOW_TEST_TIMEOUT_MS,
  );

  test(
    "a re-export that does not resolve is an error, not a missing page",
    async () => {
      write("src/index.ts", `${FILES["src/index.ts"]}export * from "./nope.js";\n`);
      const r = await api("--check");
      write("src/index.ts", FILES["src/index.ts"] ?? "");
      expect(r.code).toBe(2);
      expect(r.err).toContain("src/index.ts: Cannot find module './nope.js'");
    },
    SLOW_TEST_TIMEOUT_MS,
  );

  test(
    "a missing package in a declaring file is an error, not the type any",
    async () => {
      const good = FILES["src/more.ts"] ?? "";
      write("src/more.ts", `import { x } from "not-there";\n${good}export const y = x;\n`);
      const r = await api("--check");
      write("src/more.ts", good);
      expect(r.code).toBe(2);
      expect(r.err).toContain("src/more.ts: Cannot find module 'not-there'");
    },
    SLOW_TEST_TIMEOUT_MS,
  );

  test(
    "two entries with a subpath and a namespace, and the installed compiler",
    async () => {
      mkdirSync(join(root, "node_modules"), { recursive: true });
      symlinkSync(TYPESCRIPT, join(root, "node_modules/typescript"), "junction");
      const entries = [
        { id: "demo", entryFile: "src/index.ts" },
        { id: "node", entryFile: "src/node.ts", subpath: "./node" },
      ];
      write(
        "two.json",
        JSON.stringify({ api: { entries, markdownOut: "two", apiIndexOut: "two.md" } }),
      );
      write("docs/reference/content/nod/add.json", "{}");
      write("two/guide.md", "Pages start with\n`<!-- BEGIN GENERATED (api-docs-gen) -->`.\n");
      write("two/late.md", `${"text\n".repeat(12)}<!-- BEGIN GENERATED (api-docs-gen) -->\n`);
      const errors: string[] = [];
      const io = { stdout: () => {}, stderr: (s: string) => errors.push(s) };
      expect(await run([root, "--config=two.json"], io)).toBe(0);
      expect(errors).toEqual(["warning: docs/reference/content/nod/ matches no export\n"]);
      rmSync(join(root, "docs/reference/content/nod"), { recursive: true });
      const page = read("two/node/ns/tools.md");
      expect(page).toContain(
        "namespace tools {\n  type Id;\n  function twice(n: number): number;\n}",
      );
      expect(page).toContain("import { tools } from '@acme/demo/node';");
      expect(page).toContain("[Public API index](../../../two.md)");
      expect(existsSync(join(root, "two/node/shapes/add.md"))).toBe(true);
      expect(existsSync(join(root, "two/guide.md"))).toBe(true);
      expect(existsSync(join(root, "two/late.md"))).toBe(true);
    },
    SLOW_TEST_TIMEOUT_MS,
  );

  test("a content folder inside the page folder exits 2", async () => {
    write("bad.json", JSON.stringify({ api: { markdownOut: "docs", contentDir: "docs/content" } }));
    const r = await api("--config=bad.json");
    expect(r.code).toBe(2);
    expect(r.err).toContain("must be outside 'api.markdownOut'");
  });

  test("an unknown flag, a value on --check and an unsafe output folder exit 2", async () => {
    for (const [flag, text] of [
      ["--chek", "unknown flag '--chek'"],
      ["--check=no", "takes no value"],
      ["--html=../out", "must stay below the root"],
    ] as const) {
      const r = await api(flag);
      expect(r.code).toBe(2);
      expect(r.err).toContain(text);
    }
  });

  test("an old compiler and a missing compiler exit 2 with the needed version", async () => {
    write(
      "old/package.json",
      JSON.stringify({ name: "typescript", version: "7.0.2", exports: {} }),
    );
    const io = { stdout: () => {}, stderr: (s: string) => errors.push(s) };
    const errors: string[] = [];
    expect(await run([root, `--typescript=${join(root, "old")}`], io)).toBe(2);
    expect(await run([root, `--typescript=${join(root, "none")}`], io)).toBe(2);
    expect(errors[0]).toContain("has TypeScript 7.0.2; this command needs TypeScript 7.1 or later");
    expect(errors[1]).toContain("no 'typescript' package found");
  });
});
