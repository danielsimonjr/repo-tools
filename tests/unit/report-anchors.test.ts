/**
 * The in-file anchors of the Markdown reports. The invariant: every link of the table of contents
 * of a generated report points to a heading, or to an id, that the same file holds. The table is
 * built from the sections that the report writes.
 */
import { afterAll, describe, expect, test } from "bun:test";
import { cpSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import {
  buildDependencyMatrix,
  categorizeFiles,
  detectUnused,
  generateStatistics,
} from "../../src/depgraph/analysis.ts";
import { detectCyclicComponents } from "../../src/depgraph/cycles.ts";
import {
  generateMarkdown,
  generatePackageDependencySection,
} from "../../src/depgraph/reporters/markdown.ts";
import type { ModuleMap, WorkspacePackage } from "../../src/depgraph/types.ts";
import { toParsedFiles } from "../../src/map/adapter.ts";
import { runMap } from "../../src/map/command.ts";
import { buildGraph } from "../../src/map/graph.ts";
import { anchorLinks, deadAnchors, definedAnchors, slugOfHeading } from "./anchors.ts";
import { makeTempDir } from "./temp.ts";
import { makeTree, removeTrees } from "./tree.ts";

const REPO = join(import.meta.dir, "../..");
const made: string[] = [];
afterAll(() => {
  removeTrees();
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

describe("the anchor checker can fail", () => {
  test("a link with no heading and no id is dead", () => {
    expect(deadAnchors("[A](#a)\n\n## B\n")).toEqual(["a"]);
  });

  test("a heading slug, an html id and a repeated heading answer a link", () => {
    const doc = [
      "[1](#intro) [2](#my-id) [3](#intro-1) [4](#a-b--c) [5](#under_score)",
      "",
      "## Intro",
      '<a id="my-id"></a>',
      "## Intro",
      "## A `b` & (c)",
      "## under_score",
    ].join("\n");
    expect(deadAnchors(doc)).toEqual([]);
    expect(definedAnchors(doc).has("intro-2")).toBe(false);
  });

  test("a fenced code block holds no link and no heading", () => {
    const doc = "```md\n[A](#a)\n## B\n```\n\n[B](#b)\n";
    expect(anchorLinks(doc)).toEqual(["b"]);
    expect(deadAnchors(doc)).toEqual(["b"]);
  });

  test("the slug drops the punctuation and keeps the digits", () => {
    expect(slugOfHeading("3. Map engine (`src/map/`)")).toBe("3-map-engine-srcmap");
  });
});

const none = new Map<string, WorkspacePackage>();
const root = makeTree({
  "package.json": JSON.stringify({ name: "demo", version: "1.2.3" }),
  "src/index.ts": "export { a } from './a.js';\n",
  "src/a.ts": "export function a() { return 1; }\n",
  "src/lib/c.ts": "export interface C { x: number }\n",
  "tests/a.test.ts": "import { a } from '../src/a.js';\n",
});
const records = toParsedFiles(await buildGraph(root), root, { allAreas: true });
const files = records.filter((r) => r.path.startsWith("src/"));
const tests = records.filter((r) => r.path.startsWith("tests/"));
const cycles = detectCyclicComponents(files);
const stats = generateStatistics(
  files,
  categorizeFiles(files, false, none),
  cycles,
  detectUnused(files, tests, root, none),
  root,
);
const matrix = buildDependencyMatrix(files);
const workspaces = new Map<string, WorkspacePackage>([
  ["@s/a", { name: "@s/a", directory: "pa", srcDir: "pa/src", extraEntries: [] }],
]);

/** The module map with each category name in `names` holding the same files. */
function modulesNamed(names: string[]): ModuleMap {
  const modules: ModuleMap = {};
  for (const name of names) modules[name] = Object.fromEntries(files.map((f) => [f.path, f]));
  return modules;
}

/** The titles of the table of contents, in order, with the numbers and the targets. */
function tocOf(markdown: string): string[] {
  const start = markdown.indexOf("## Table of Contents");
  const end = markdown.indexOf("\n---\n", start);
  return markdown
    .slice(start, end)
    .split("\n")
    .filter((line) => /^\d+\. \[/.test(line));
}

describe("the table of contents of DEPENDENCY_GRAPH.md", () => {
  test("a document with no package section has no link to one", () => {
    const md = generateMarkdown(files, modulesNamed(["src", "lib"]), stats, cycles, matrix, {
      name: "demo",
      version: "1",
    });
    expect(deadAnchors(md)).toEqual([]);
    expect(md).not.toContain("package-dependencies");
    expect(tocOf(md).map((l) => l.replace(/\].*/, "]"))).toEqual([
      "1. [Overview]",
      "2. [Src Dependencies]",
      "3. [Lib Dependencies]",
      "4. [Dependency Matrix]",
      "5. [Circular Dependency Analysis]",
      "6. [Visual Dependency Graph]",
      "7. [Summary Statistics]",
    ]);
  });

  test("a document with a package section links to it, after the overview", () => {
    const section = generatePackageDependencySection(files, workspaces);
    const md = generateMarkdown(
      files,
      modulesNamed(["src"]),
      stats,
      cycles,
      matrix,
      { name: "demo", version: "1" },
      undefined,
      section,
    );
    expect(deadAnchors(md)).toEqual([]);
    expect(tocOf(md)[1]).toBe("2. [Package Dependencies](#package-dependencies)");
    expect(md.indexOf('<a id="overview"></a>')).toBeLessThan(
      md.indexOf('<a id="package-dependencies"></a>'),
    );
    expect(md.indexOf('<a id="package-dependencies"></a>')).toBeLessThan(
      md.indexOf('<a id="src-dependencies"></a>'),
    );
    expect(md).toContain("| `@s/a` (`pa/`) | (none) | 0 | 0 |");
  });

  test("two categories with one slug, and a category named package, keep one id each", () => {
    const section = generatePackageDependencySection(files, workspaces);
    const md = generateMarkdown(
      files,
      modulesNamed(["a/b", "a-b", "package"]),
      stats,
      cycles,
      matrix,
      { name: "demo", version: "1" },
      undefined,
      section,
    );
    const ids = [...md.matchAll(/<a id="([^"]+)"><\/a>/g)].map((m) => m[1] as string);
    expect(new Set(ids).size).toBe(ids.length);
    expect(deadAnchors(md)).toEqual([]);
    const links = anchorLinks(md);
    expect(new Set(links).size).toBe(links.length);
  });
});

/** The fixture repositories that `map` reads. */
const FIXTURES = ["mini-repo", "mono-repo", "cs-repo", "rs-repo", "pnpm-repo"];

describe("every Markdown report that map writes", () => {
  for (const fixture of FIXTURES) {
    test(`${fixture}: no link points to a missing anchor`, async () => {
      const base = makeTempDir("anchors");
      made.push(base);
      const dir = join(base, fixture);
      cpSync(join(REPO, "tests/fixtures/depgraph", fixture), dir, { recursive: true });
      const code = await runMap([`--root=${dir}`, "--no-extensions"], {
        stdout: () => {},
        stderr: () => {},
      });
      expect(code).toBe(0);
      const out = join(dir, "docs/architecture");
      const reports = readdirSync(out).filter((name) => name.endsWith(".md"));
      expect(reports).toContain("DEPENDENCY_GRAPH.md");
      let links = 0;
      for (const name of reports) {
        const text = readFileSync(join(out, name), "utf8");
        links += anchorLinks(text).length;
        expect({ name, dead: deadAnchors(text) }).toEqual({ name, dead: [] });
      }
      // The report holds links, so a pass is not an empty pass.
      expect(links).toBeGreaterThan(4);
    });
  }
});
