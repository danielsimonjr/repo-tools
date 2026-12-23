/**
 * The metrics of `repo-tools check` (design section 15): the claim names that a document can
 * hold, with their values from a fresh graph of the repository.
 *
 * The values come from the same emitters that `repo-tools map` writes its reports with, into a
 * scratch folder that the run removes. So a metric can never disagree with the report of the same
 * run. The namespace is the `metadata` and `statistics` of `dependency-graph.json`, the
 * `totalFiles` of `file-inventory.json`, and the `summary` of `duplicate-symbols.json` and
 * `unused-analysis.json`, merged in that order. A value that is not a string, a number or a
 * boolean (a table of tags, for example) is not a metric.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  emitDependencyGraph,
  emitDuplicateSymbols,
  emitFileInventory,
  emitUnusedAnalysis,
} from "../map/artifacts.ts";
import { graphOf } from "../map/command.ts";
import type { GraphOptions } from "../map/graph.ts";
import { measureReports } from "./measure.ts";
import type { Measured } from "./verify.ts";

/** The options of `collectMetrics`. */
export interface MetricsOptions {
  /** The duplicate allowlist file. Default: `<root>/docs/architecture/duplicate-allowlist.json`. */
  allowlistPath?: string;
  /** The calls that register a typed-dispatch constant. Default: `DEFAULT_DISPATCH_CALLS`. */
  dispatchCalls?: readonly string[];
  /** The settings of the graph build, as `repo-tools map` reads them. */
  graph?: GraphOptions;
  /** The folder that holds the scratch folder. Default: the temp folder of the system. */
  scratchBase?: string;
}

/**
 * Builds the graph of `root` and returns its metrics and its warnings. The warnings are read
 * after all four emitters ran, because an emitter can add one (a package-derivation note). Throws
 * the error of `repo-tools map` when the repository has no source file or a language that the
 * engine cannot read.
 */
export async function collectMetrics(
  root: string,
  options: MetricsOptions = {},
): Promise<Measured> {
  const graph = await graphOf(root, options.graph);
  const scratch = mkdtempSync(join(options.scratchBase ?? tmpdir(), "repo-tools-check-"));
  try {
    const dep = emitDependencyGraph(graph, scratch);
    const inventory = emitFileInventory(graph, scratch);
    const duplicates = emitDuplicateSymbols(graph, scratch, {
      ...(options.allowlistPath === undefined ? {} : { allowlistPath: options.allowlistPath }),
      ...(options.dispatchCalls === undefined ? {} : { dispatchCalls: options.dispatchCalls }),
    });
    const unused = emitUnusedAnalysis(graph, scratch);
    return measureReports(
      {
        dependencyGraph: dep,
        fileInventory: inventory,
        duplicateSymbols: duplicates,
        unusedAnalysis: unused,
      },
      graph.warnings,
    );
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}
