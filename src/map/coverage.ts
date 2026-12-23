/**
 * Test coverage on the map engine's graph (design decision D5), for every language:
 * TEST_COVERAGE.md and test-coverage.json. depgraph's analyzer runs on the `src` files against the
 * `tests` files of the graph, through the adapter. A test covers each file it imports, the files a
 * barrel re-exports, and the bare side-effect imports behind them.
 *
 * The coverage policy is an input, so it never comes from the output folder (D9). The TypeScript
 * report keeps depgraph's "Expected test" hint when the repository keeps its tests in
 * `tests/unit/`. For another language or another layout that hint would name a file that does not
 * fit, so the report lists the untested files only.
 *
 * A C# `using` names a namespace, so a test covers every file of that namespace. The percentage
 * stays the raw figure, and the Markdown and the JSON both state that basis and its limit.
 */
import { join } from "node:path";
import { analyzeTestCoverage } from "../depgraph/coverage.ts";
import { type BannerOptions, withBanner } from "../depgraph/reporters/banner.ts";
import {
  generateTestCoverageJson,
  generateTestCoverageMarkdown,
} from "../depgraph/reporters/coverage.ts";
import { writeReport } from "../io.ts";
import { toParsedFiles } from "./adapter.ts";
import { MAP_REGENERATE_COMMAND } from "./reports.ts";
import type { FileNode, RepoGraph } from "./schema.ts";

/**
 * True when `path` is a test file by the convention of `language`. A fixture or a helper in a
 * tests folder is no test: it is data or code that a test reads.
 * - TypeScript and JavaScript: a `*.test.*` or `*.spec.*` file in any area, as in depgraph 1.x.
 * - Python: pytest's `test_*.py` or `*_test.py`.
 * - C# and Rust: a file in the `tests` area, because neither has a test-file name rule.
 * - C and C++: a source file in the `tests` area. A header there is a helper of a test.
 */
export function isTestFile(path: string, language: string, node: FileNode | undefined): boolean {
  const name = path.slice(path.lastIndexOf("/") + 1);
  if (language === "typescript") return /\.(test|spec)\.[cm]?[jt]sx?$/.test(name);
  if (language === "python") return /^test_.*\.py$/.test(name) || /_test\.py$/.test(name);
  return node?.area === "tests" && node.header !== true;
}

/** The options of `emitTestCoverage`. */
export interface TestCoverageOptions {
  /** The coverage policy. Default: `<root>/docs/architecture/coverage-policy.json` (D9). */
  policyPath?: string;
  /** The policy path as the report names it. Default: `docs/architecture/coverage-policy.json`. */
  policyNote?: string;
  banner?: BannerOptions;
}

/** Writes TEST_COVERAGE.md and test-coverage.json into `outDir`; returns their paths. */
export function emitTestCoverage(
  graph: RepoGraph,
  root: string,
  outDir: string,
  options: TestCoverageOptions = {},
): [string, string] {
  const sources = toParsedFiles(graph, root);
  const tests = toParsedFiles(graph, root, { allAreas: true, loadEdges: true }).filter((r) =>
    isTestFile(r.path, graph.language, graph.files.get(r.path)),
  );
  const coverage = analyzeTestCoverage(
    sources,
    tests,
    root,
    options.policyPath ?? join(root, "docs", "architecture", "coverage-policy.json"),
  );
  const mdPath = join(outDir, "TEST_COVERAGE.md");
  const jsonPath = join(outDir, "test-coverage.json");
  const { language } = graph;
  const basis = language === "csharp" ? "namespace" : language === "cpp" ? "include" : undefined;
  // The Markdown first: the JSON reporter sorts the file lists in place.
  const markdown = generateTestCoverageMarkdown(coverage, {
    // The hint names `tests/unit/<module>/`, so it applies only where the tests are kept there.
    expectedTestHint:
      graph.language === "typescript" && tests.some((t) => t.path.startsWith("tests/unit/")),
    policyPath: options.policyNote ?? "docs/architecture/coverage-policy.json",
    basis,
  });
  writeReport(mdPath, withBanner(markdown, { command: MAP_REGENERATE_COMMAND, ...options.banner }));
  writeReport(jsonPath, JSON.stringify(generateTestCoverageJson(coverage, { basis }), null, 2));
  return [mdPath, jsonPath];
}
