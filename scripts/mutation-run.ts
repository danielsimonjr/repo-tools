/**
 * The mutation runner. A mutant list (a JSON file) names exact source edits that bring back a
 * defect, and the test files that must catch each one. The runner applies one mutant at a time in
 * a scratch copy of the repository, runs only the named test files, and records whether a test
 * FAILS AN ASSERTION. A crash of the code under test is not a catch.
 *
 *   bun scripts/mutation-run.ts --list scripts/mutants/privacy.json
 *   bun scripts/mutation-run.ts --list <file> --only P01,P02   run some mutants
 *   bun scripts/mutation-run.ts --list <file> --check          validity check only: run no test
 *
 * The copy, the run, the time limits and the verdicts come from `scripts/fix-ledger-audit.ts`.
 * This file adds the list format, its checks and the exit code. Nothing about one code area is
 * fixed here: another list is another JSON file.
 *
 * The exit code is 0 when every mutant that is not marked equivalent is killed, and every mutant
 * that is marked equivalent survives. A mutant marked equivalent that a test kills is a stale
 * claim, and it fails the run. A mutant that does not run on this platform is listed, not run.
 */
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { cpus, tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import {
  AuditError,
  type AuditRow,
  auditMutations,
  checkMutations,
  type Edit,
  type Mutation,
} from "./fix-ledger-audit.ts";

/** One mutant: the edits that bring back one defect, and the tests that must catch it. */
export interface Mutant {
  /** A short name that is unique in the list, such as `P01`. */
  id: string;
  /** The class of defect, such as `fail-open: unknown visibility`. A class groups mutants. */
  class: string;
  /** One sentence: what the edits break. */
  defect: string;
  /** The edits. Each anchor must occur once in its file. */
  edits: Edit[];
  /** The test files that must catch the mutant. Default: the `tests` of the list. */
  tests?: string[];
  /**
   * The reason why no test can tell the mutant from the original: the behavior does not change.
   * The runner runs the mutant, and it must survive.
   */
  equivalent?: string;
  /** The values of `process.platform` where the mutant can be caught. Default: every platform. */
  platforms?: string[];
}

/** A mutant list. */
export interface MutantList {
  /** The name of the list, for the report. */
  name: string;
  /** The test files that the baseline runs, and the default tests of a mutant. */
  tests: string[];
  mutants: Mutant[];
}

/** A mutant list that is not valid. The message names the mutant. */
export class MutantListError extends AuditError {}

const MUTANT_KEYS = new Set(["id", "class", "defect", "edits", "tests", "equivalent", "platforms"]);
const LIST_KEYS = new Set(["name", "tests", "mutants"]);
const PLATFORMS = new Set(["aix", "darwin", "freebsd", "linux", "openbsd", "sunos", "win32"]);

/** The defaults of the command line. One place for each value. */
export const DEFAULTS = {
  /** The seconds that one test run may take. */
  timeoutSeconds: 900,
  /** The seconds that one test may take. */
  testTimeoutSeconds: 30,
  /** The most copies that run at the same time, and the number of CPUs for each copy. */
  maxJobs: 3,
  cpusPerJob: 8,
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === "string" && value !== "";

/** True for a path inside the repository: relative, with `/` separators, and no `..` part. */
function isRepoPath(path: string): boolean {
  return (
    !isAbsolute(path) &&
    !/^[A-Za-z]:/.test(path) &&
    !path.includes("\\") &&
    !path.includes("//") &&
    !path.split("/").some((part) => part === ".." || part === "." || part === "")
  );
}

function textList(value: unknown, where: string): string[] {
  if (!Array.isArray(value) || value.length === 0 || !value.every(isText)) {
    throw new MutantListError(`${where}: must be a list of text, and not empty`);
  }
  for (const path of value as string[]) {
    if (!isRepoPath(path))
      throw new MutantListError(`${where}: not a path inside the repository: ${path}`);
  }
  return value as string[];
}

function parseEdits(value: unknown, where: string): Edit[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new MutantListError(`${where}: edits must be a list, and not empty`);
  }
  return value.map((edit, index): Edit => {
    const at = `${where}: edit ${index + 1}`;
    if (!isObject(edit)) throw new MutantListError(`${at}: must be an object`);
    for (const key of Object.keys(edit)) {
      if (!["file", "find", "replace"].includes(key)) {
        throw new MutantListError(`${at}: unknown key '${key}'`);
      }
    }
    const { file, find, replace } = edit;
    if (!isText(file) || !isRepoPath(file)) {
      throw new MutantListError(`${at}: file must be a path inside the repository`);
    }
    if (!isText(find)) throw new MutantListError(`${at}: find must be text, and not empty`);
    if (typeof replace !== "string") throw new MutantListError(`${at}: replace must be text`);
    return { file, find, replace };
  });
}

/** Parses and checks the text of a mutant list. Throws `MutantListError` with the mutant id. */
export function parseMutantList(text: string): MutantList {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    throw new MutantListError(`the mutant list is not valid JSON: ${(error as Error).message}`);
  }
  if (!isObject(raw)) throw new MutantListError("the mutant list must be an object");
  for (const key of Object.keys(raw)) {
    if (!LIST_KEYS.has(key))
      throw new MutantListError(`the mutant list has an unknown key '${key}'`);
  }
  if (!isText(raw.name)) throw new MutantListError("the mutant list needs a name");
  const tests = textList(raw.tests, "tests");
  if (!Array.isArray(raw.mutants) || raw.mutants.length === 0) {
    throw new MutantListError("the mutant list has no mutants");
  }
  const seen = new Set<string>();
  const mutants = raw.mutants.map((item, index): Mutant => {
    if (!isObject(item)) throw new MutantListError(`mutant ${index + 1}: must be an object`);
    const id = isText(item.id) && /^[A-Za-z0-9._-]+$/.test(item.id) ? item.id : "";
    if (id === "") throw new MutantListError(`mutant ${index + 1}: id must be a short name`);
    if (seen.has(id)) throw new MutantListError(`${id}: the id occurs twice`);
    seen.add(id);
    for (const key of Object.keys(item)) {
      if (!MUTANT_KEYS.has(key)) throw new MutantListError(`${id}: unknown key '${key}'`);
    }
    if (!isText(item.class)) throw new MutantListError(`${id}: class must be text`);
    if (!isText(item.defect) || item.defect.trim().length < 10) {
      throw new MutantListError(`${id}: defect must say what the edits break`);
    }
    const mutant: Mutant = {
      id,
      class: item.class,
      defect: item.defect,
      edits: parseEdits(item.edits, id),
    };
    if (item.tests !== undefined) mutant.tests = textList(item.tests, `${id}: tests`);
    if (item.equivalent !== undefined) {
      if (!isText(item.equivalent) || item.equivalent.trim().length < 20) {
        throw new MutantListError(`${id}: equivalent must give the reason`);
      }
      mutant.equivalent = item.equivalent;
    }
    if (item.platforms !== undefined) {
      const names = item.platforms;
      if (!Array.isArray(names) || names.length === 0 || !names.every((n) => PLATFORMS.has(n))) {
        throw new MutantListError(`${id}: platforms must be names of process.platform`);
      }
      mutant.platforms = names as string[];
    }
    return mutant;
  });
  return { name: raw.name, tests, mutants };
}

/** The test files that must catch a mutant. */
export function testsOf(list: MutantList, mutant: Mutant): string[] {
  return mutant.tests ?? list.tests;
}

/** Every test file that the list names, once each. The baseline run uses them all. */
export function allTests(list: MutantList): string[] {
  return [...new Set([...list.tests, ...list.mutants.flatMap((m) => m.tests ?? [])])];
}

/** Splits the mutants into those that run on `platform` and those that do not. */
export function splitByPlatform(
  mutants: readonly Mutant[],
  platform: string = process.platform,
): { run: Mutant[]; skipped: Mutant[] } {
  const run: Mutant[] = [];
  const skipped: Mutant[] = [];
  for (const mutant of mutants) {
    (mutant.platforms === undefined || mutant.platforms.includes(platform) ? run : skipped).push(
      mutant,
    );
  }
  return { run, skipped };
}

/** Turns mutants into the mutations of the audit engine. */
export function toMutations(list: MutantList, mutants: readonly Mutant[]): Mutation[] {
  return mutants.map((m) => ({
    fix: m.id,
    defect: m.defect,
    edits: m.edits,
    own: testsOf(list, m),
  }));
}

/** One problem of the validity check. */
export interface Problem {
  id: string;
  problem: string;
}

/**
 * The validity check, with no test run. Every edit must apply once to the real sources and leave
 * a file that parses, and every test file that the list names must exist.
 */
export function checkList(root: string, list: MutantList): Problem[] {
  const problems: Problem[] = [];
  for (const file of list.tests) {
    if (!existsSync(join(root, file)))
      problems.push({ id: "(list)", problem: `no such test file: ${file}` });
  }
  for (const mutant of list.mutants) {
    for (const file of mutant.tests ?? []) {
      if (!existsSync(join(root, file)))
        problems.push({ id: mutant.id, problem: `no such test file: ${file}` });
    }
  }
  for (const result of checkMutations(root, toMutations(list, list.mutants))) {
    if (result.problem !== "") problems.push({ id: result.fix, problem: result.problem });
  }
  return problems;
}

/** What the run found for one mutant. */
export type Outcome =
  | { id: string; result: "killed"; by: string }
  | { id: string; result: "equivalent" }
  | { id: string; result: "survived" }
  | { id: string; result: "equivalent-but-killed"; by: string }
  | { id: string; result: "error"; reason: string }
  | { id: string; result: "skipped"; platforms: string[] };

/** Reads the audit rows of the mutants that ran, and the mutants that did not run. */
export function judgeRows(
  list: MutantList,
  rows: readonly AuditRow[],
  skipped: readonly Mutant[],
): Outcome[] {
  const byId = new Map(rows.map((row) => [row.fix, row]));
  const outcomes: Outcome[] = [];
  for (const mutant of list.mutants) {
    const { id } = mutant;
    if (skipped.includes(mutant)) {
      outcomes.push({ id, result: "skipped", platforms: mutant.platforms ?? [] });
      continue;
    }
    const row = byId.get(id);
    if (row === undefined) continue;
    if (row.verdict === "error") {
      outcomes.push({ id, result: "error", reason: row.reason ?? "unknown" });
    } else if (row.verdict === "uncaught") {
      outcomes.push(
        mutant.equivalent === undefined ? { id, result: "survived" } : { id, result: "equivalent" },
      );
    } else {
      const by = row.failing[0] ?? "";
      outcomes.push(
        mutant.equivalent === undefined
          ? { id, result: "killed", by }
          : { id, result: "equivalent-but-killed", by },
      );
    }
  }
  return outcomes;
}

/** True when the run passes: no survivor, no stale equivalence claim and no error. */
export function passes(outcomes: readonly Outcome[]): boolean {
  return outcomes.every(
    (o) => o.result === "killed" || o.result === "equivalent" || o.result === "skipped",
  );
}

/** Renders the outcomes as Markdown. The text holds no date and no commit id. */
export function renderOutcomes(list: MutantList, outcomes: readonly Outcome[]): string {
  const cell = (text: string): string => text.replace(/\|/g, "\\|").replace(/\s+/g, " ").trim();
  const count = (result: Outcome["result"]): number =>
    outcomes.filter((o) => o.result === result).length;
  const lines = [
    `# Mutation run: ${list.name}`,
    "",
    "| Mutant | Class | Result | Caught by, or the note |",
    "| --- | --- | --- | --- |",
  ];
  for (const outcome of outcomes) {
    const mutant = list.mutants.find((m) => m.id === outcome.id) as Mutant;
    let note = "";
    if (outcome.result === "killed" || outcome.result === "equivalent-but-killed") {
      note = `\`${cell(outcome.by)}\``;
    } else if (outcome.result === "equivalent") note = cell(mutant.equivalent ?? "");
    else if (outcome.result === "error") note = cell(outcome.reason);
    else if (outcome.result === "skipped") note = `runs on ${outcome.platforms.join(", ")} only`;
    const shown = outcome.result === "survived" ? "SURVIVED" : outcome.result;
    lines.push(`| ${outcome.id} | ${cell(mutant.class)} | ${shown} | ${note} |`);
  }
  lines.push(
    "",
    `${outcomes.length} mutants: ${count("killed")} killed, ${count("equivalent")} equivalent, ` +
      `${count("skipped")} skipped, ${count("survived")} survived, ` +
      `${count("equivalent-but-killed")} equivalent but killed, ${count("error")} error.`,
  );
  return `${lines.join("\n")}\n`;
}

/** The help text. */
const HELP = `Usage: bun scripts/mutation-run.ts --list <file> [options]

Applies each mutant of a list in a scratch copy of the repository, runs the test files that the
list names, and records whether a test fails an assertion.

Options:
  --list <file>       The mutant list (JSON). Required.
  --root <dir>        The repository. Default: the repository of this script.
  --only <ids>        Run the mutants in the list, such as P01,P02.
  --check             Check that every edit applies once and parses, and that every test file
                      exists. Run no test.
  --jobs <n>          Copies that run at the same time. Default: by the number of CPUs, at most ${DEFAULTS.maxJobs}.
  --timeout-s <n>     Seconds that one test run may take. Default: ${DEFAULTS.timeoutSeconds}.
  --test-timeout-s <n>  Seconds that one test may take. Default: ${DEFAULTS.testTimeoutSeconds}.
  --no-baseline       Skip the run of the unchanged copy (a suite that fails there catches everything).
  --scratch <dir>     A folder that does not exist yet. Default: a new folder in the temp folder.
  --out <file>        Write the Markdown record to <file>.
  -h, --help          Print this text.

Exit codes: 0 when every mutant is killed (or equivalent and alive), 1 for any other result,
2 for a bad option or a bad list.
`;

/** Runs the command line and returns the exit code. */
export async function main(argv: string[]): Promise<number> {
  const flags = new Map<string, string | true>();
  const valued = new Set([
    "--list",
    "--root",
    "--only",
    "--jobs",
    "--timeout-s",
    "--test-timeout-s",
    "--scratch",
    "--out",
  ]);
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index] as string;
    if (valued.has(arg)) {
      const value = argv[++index];
      if (value === undefined) {
        console.error(`mutation-run: ${arg} needs a value`);
        return 2;
      }
      flags.set(arg, value);
    } else if (["--check", "--no-baseline", "-h", "--help"].includes(arg)) {
      flags.set(arg, true);
    } else {
      console.error(`mutation-run: unknown option ${arg}\n\n${HELP}`);
      return 2;
    }
  }
  if (flags.has("-h") || flags.has("--help")) {
    console.log(HELP);
    return 0;
  }
  const listFile = flags.get("--list");
  if (typeof listFile !== "string") {
    console.error(`mutation-run: --list is required\n\n${HELP}`);
    return 2;
  }
  const root =
    typeof flags.get("--root") === "string"
      ? (flags.get("--root") as string)
      : join(import.meta.dir, "..");
  let list: MutantList;
  try {
    list = parseMutantList(readFileSync(join(root, listFile), "utf8"));
  } catch (error) {
    if (!(error instanceof AuditError) && (error as NodeJS.ErrnoException).code !== "ENOENT")
      throw error;
    console.error(`mutation-run: ${(error as Error).message}`);
    return 2;
  }
  if (flags.has("--check")) {
    const problems = checkList(root, list);
    for (const { id, problem } of problems) console.log(`${id}\tERROR\t${problem}`);
    if (problems.length === 0)
      console.log(`${list.name}: ${list.mutants.length} mutants, every edit applies once.`);
    return problems.length === 0 ? 0 : 1;
  }
  let chosen = list.mutants;
  const only = flags.get("--only");
  if (typeof only === "string") {
    const wanted = new Set(only.split(",").map((id) => id.trim()));
    chosen = list.mutants.filter((m) => wanted.has(m.id));
    const missing = [...wanted].filter((id) => !chosen.some((m) => m.id === id));
    if (missing.length > 0) {
      console.error(`mutation-run: no mutant ${missing.join(", ")}`);
      return 2;
    }
  }
  const number = (flag: string, fallback: number): number => {
    const value = flags.get(flag);
    return typeof value === "string" ? Number(value) : fallback;
  };
  const jobs = number(
    "--jobs",
    Math.max(1, Math.min(DEFAULTS.maxJobs, Math.floor(cpus().length / DEFAULTS.cpusPerJob))),
  );
  const timeoutMs = number("--timeout-s", DEFAULTS.timeoutSeconds) * 1000;
  const testTimeoutMs = number("--test-timeout-s", DEFAULTS.testTimeoutSeconds) * 1000;
  if (!Number.isInteger(jobs) || jobs < 1 || !(timeoutMs > 0) || !(testTimeoutMs > 0)) {
    console.error(
      "mutation-run: --jobs, --timeout-s and --test-timeout-s must be positive numbers",
    );
    return 2;
  }
  const scratch =
    typeof flags.get("--scratch") === "string"
      ? (flags.get("--scratch") as string)
      : join(mkdtempSync(join(tmpdir(), "repo-tools-mutation-")), "run");
  const { run, skipped } = splitByPlatform(chosen);
  let rows: AuditRow[];
  try {
    rows = await auditMutations(root, toMutations(list, run), {
      scratch,
      jobs,
      timeoutMs,
      testTimeoutMs,
      baseline: !flags.has("--no-baseline"),
      baselineFiles: allTests(list),
      mode: { assertionOnly: true, fullSuite: false },
      log: (line) => console.error(line),
    });
  } catch (error) {
    if (!(error instanceof AuditError)) throw error;
    console.error(`mutation-run: ${error.message}`);
    return 1;
  }
  const outcomes = judgeRows({ ...list, mutants: chosen }, rows, skipped);
  const report = renderOutcomes({ ...list, mutants: chosen }, outcomes);
  if (typeof flags.get("--out") === "string")
    writeFileSync(join(root, flags.get("--out") as string), report);
  console.log(report);
  return passes(outcomes) ? 0 : 1;
}

if (import.meta.main) process.exit(await main(process.argv.slice(2)));
