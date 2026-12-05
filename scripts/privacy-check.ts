/**
 * Privacy check of this repository (design section 10).
 *
 * The logic is the shipped command `repo-tools privacy` (`src/privacy/`). This file runs that
 * command with the config of this repository (`scripts/privacy-config.json`), and gives the
 * tests the functions of that command bound to the same config.
 *
 * Usage:
 *   bun scripts/privacy-check.ts                    self-test, then scan the repository
 *   bun scripts/privacy-check.ts --commit-msg <f>   scan one commit message file (git hook)
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type Accepted, applyAccepted as applyCore } from "../src/privacy/accept.ts";
import { mergeConfig, type PrivacyConfig } from "../src/privacy/config.ts";
import { run } from "../src/privacy/index.ts";
import type { Denylist, Finding } from "../src/privacy/rules.ts";
import * as rules from "../src/privacy/rules.ts";
import { collect as collectCore, selfTest as selfTestCore } from "../src/privacy/scan.ts";

export type { AcceptedFinding } from "../src/privacy/accept.ts";
export { findingKind, parseAccepted } from "../src/privacy/accept.ts";
export type { Category, Denylist, Finding, Rule } from "../src/privacy/rules.ts";
export {
  assertDenylistFloor,
  decodeForScan,
  formatFinding,
  hashToken,
  memoByToken,
  parseDenylist,
  tokenCandidates,
} from "../src/privacy/rules.ts";
export type { CheckResult } from "../src/privacy/scan.ts";
export type { Accepted };

/** The config file of this repository. */
export const CONFIG_FILE = join(import.meta.dir, "privacy-config.json");
/** The config of this repository. */
export const CONFIG: PrivacyConfig = mergeConfig(JSON.parse(readFileSync(CONFIG_FILE, "utf8")));
/** The tracked file that holds the accepted findings of the history. */
export const ACCEPTED_FILE = CONFIG.acceptedHistoryFile;
/** The floor of the denylist size. */
export const DENYLIST_FLOOR = CONFIG.denylistFloor;

const readDisk = (p: string) => readFileSync(p);

/** Scans the text of one tracked file with the rules of this repository. */
export const scanText = (file: string, text: string, deny: Denylist): Finding[] =>
  rules.scanText(file, text, deny, CONFIG.rules);
/** Scans one commit message with the rules of this repository. */
export const scanCommitMessage = (sha: string, message: string, deny: Denylist): Finding[] =>
  rules.scanCommitMessage(sha, message, deny, CONFIG.rules);
/** Checks one tracked path for the binary rule. */
export const scanTrackedFile = (file: string, size: number): Finding[] =>
  rules.scanTrackedFile(file, size, CONFIG.maxFileBytes);
/** Removes the accepted findings of the history; a stale entry is a finding. */
export const applyAccepted = (findings: Finding[], accepted: Accepted[]) =>
  applyCore(findings, accepted, ACCEPTED_FILE);
/** Returns the rules that do not fire on their plant. */
export const selfTest = () => selfTestCore(CONFIG);
/** Scans the repository at `root` with the config of this repository. */
export const collect = async (root: string) => collectCore(root, CONFIG, readDisk);
/** Returns the findings for the repository at `root`. */
export const runCheck = async (root: string): Promise<Finding[]> => (await collect(root)).findings;

if (import.meta.main) {
  const argv = process.argv.slice(2);
  const io = {
    stdout: (t: string) => process.stdout.write(t),
    stderr: (t: string) => process.stderr.write(t),
  };
  const args =
    argv[0] === "--commit-msg"
      ? ["check-msg", argv[1] ?? "", `--config=${CONFIG_FILE}`]
      : ["scan", ".", `--config=${CONFIG_FILE}`];
  process.exitCode = await run(args, io);
}
