/**
 * Tests of the baseline of a fork: a merge that is staged, and a push with a baseline remote.
 *
 * Every plant is built from fragments, so this file never holds a literal finding.
 */
import { afterAll, describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DEFAULT_PRIVACY_CONFIG, type PrivacyConfig } from "../../src/privacy/config.ts";
import { baselineRemotes, scanPush, scanStaged } from "../../src/privacy/scan.ts";
import { isolatedGitEnv } from "./git-env.ts";
import { SLOW_TEST_TIMEOUT_MS } from "./slow-test.ts";
import { makeTempDir } from "./temp.ts";

const j = (...parts: string[]) => parts.join("");
const HOME_PATH = j("/", "home", "/someone/project");
const OTHER_PATH = j("/", "home", "/another/place");
const NOREPLY = j("t", "@", "users.noreply.github.com");

const made: string[] = [];
const tempDir = (tag: string): string => {
  const dir = makeTempDir(tag);
  made.push(dir);
  return dir;
};
afterAll(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

const ENV = {
  ...isolatedGitEnv(),
  GIT_AUTHOR_NAME: "t",
  GIT_AUTHOR_EMAIL: NOREPLY,
  GIT_COMMITTER_NAME: "t",
  GIT_COMMITTER_EMAIL: NOREPLY,
};

/** Runs git in a scratch repository, with no machine config and no hook. */
function sh(dir: string, args: string[]): string {
  const r = spawnSync("git", args, { cwd: dir, env: ENV, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`git ${args.join(" ")}: ${r.stderr}`);
  return r.stdout.trim();
}

/** Writes the files, stages them and makes one commit. Returns the commit id. */
function commit(dir: string, files: Record<string, string>, message = "c"): string {
  for (const [path, text] of Object.entries(files)) writeFileSync(join(dir, path), text);
  sh(dir, ["add", "--", ...Object.keys(files)]);
  sh(dir, ["commit", "-q", "--no-verify", "-m", message]);
  return sh(dir, ["rev-parse", "HEAD"]);
}

/**
 * A repository with two branches. `main` holds a clean file. `side` adds `theirs.txt` with a
 * finding. The merge of `side` into `main` is staged and not committed.
 */
function stagedMerge(): string {
  const dir = tempDir("merge");
  sh(dir, ["init", "-q", "-b", "main"]);
  commit(dir, { "a.txt": "clean\n" });
  sh(dir, ["checkout", "-q", "-b", "side"]);
  commit(dir, { "theirs.txt": `at ${HOME_PATH}\n` });
  sh(dir, ["checkout", "-q", "main"]);
  commit(dir, { "b.txt": "clean too\n" });
  sh(dir, ["merge", "-q", "--no-commit", "--no-ff", "side"]);
  return dir;
}

const rules = (dir: string) =>
  scanStaged(dir, DEFAULT_PRIVACY_CONFIG, readFileSync).findings.map((f) => `${f.file}:${f.rule}`);

describe("check-staged in a merge", () => {
  test(
    "a line of the merged branch is not read again",
    () => {
      expect(rules(stagedMerge())).toEqual([]);
    },
    SLOW_TEST_TIMEOUT_MS,
  );

  test(
    "a line that is new against every parent is read",
    () => {
      const dir = stagedMerge();
      writeFileSync(join(dir, "theirs.txt"), `at ${HOME_PATH}\nand ${OTHER_PATH}\n`);
      writeFileSync(join(dir, "mine.txt"), `see ${OTHER_PATH}\n`);
      sh(dir, ["add", "--", "theirs.txt", "mine.txt"]);
      expect(rules(dir).sort()).toEqual(["mine.txt:posix-home-path", "theirs.txt:posix-home-path"]);
      const found = scanStaged(dir, DEFAULT_PRIVACY_CONFIG, readFileSync).findings;
      expect(found.find((f) => f.file === "theirs.txt")?.line).toBe(2);
    },
    SLOW_TEST_TIMEOUT_MS,
  );

  test(
    "without a merge, the staged line is read as before",
    () => {
      const dir = tempDir("plain");
      sh(dir, ["init", "-q", "-b", "main"]);
      commit(dir, { "a.txt": "clean\n" });
      writeFileSync(join(dir, "n.txt"), `at ${HOME_PATH}\n`);
      sh(dir, ["add", "--", "n.txt"]);
      expect(rules(dir)).toEqual(["n.txt:posix-home-path"]);
    },
    SLOW_TEST_TIMEOUT_MS,
  );
});

describe("the baseline remotes of a fork", () => {
  const push = (sha: string) => [
    {
      localRef: "refs/heads/main",
      localSha: sha,
      remoteRef: "refs/heads/main",
      remoteSha: "0".repeat(40),
    },
  ];
  const cfg = (v: "public" | "private"): PrivacyConfig => ({
    ...DEFAULT_PRIVACY_CONFIG,
    localRemoteVisibility: v,
  });

  /** A fork with one commit that the remote `upstream` holds and one commit of its own. */
  function fork(): { dir: string; theirs: string; mine: string } {
    const dir = tempDir("fork");
    sh(dir, ["init", "-q", "-b", "main"]);
    const theirs = commit(dir, { "u.txt": `at ${HOME_PATH}\n` });
    const mine = commit(dir, { "m.txt": "clean\n" });
    sh(dir, ["remote", "add", "upstream", join(dir, "..", "nowhere.git")]);
    sh(dir, ["update-ref", "refs/remotes/upstream/main", theirs]);
    return { dir, theirs, mine };
  }

  test(
    "no config key gives no baseline, and the upstream commit is read",
    () => {
      const { dir, mine } = fork();
      expect(baselineRemotes(dir, cfg("public"))).toEqual({ use: [], skipped: [] });
      const r = scanPush(dir, "origin", push(mine), cfg("public"), readFileSync);
      expect(r.commits).toBe(2);
      expect(r.findings.map((f) => f.rule)).toContain("posix-home-path");
    },
    SLOW_TEST_TIMEOUT_MS,
  );

  test(
    "a public baseline remote holds its commits, so the push reads the own commit only",
    () => {
      const { dir, mine } = fork();
      sh(dir, ["config", "--add", "repo-tools.privacyBaselineRemote", "upstream"]);
      const base = baselineRemotes(dir, cfg("public"));
      expect(base).toEqual({ use: ["upstream"], skipped: [] });
      const r = scanPush(dir, "origin", push(mine), cfg("public"), readFileSync, base.use);
      expect(r.commits).toBe(1);
      expect(r.findings).toEqual([]);
    },
    SLOW_TEST_TIMEOUT_MS,
  );

  test(
    "a baseline remote that is not public is not used",
    () => {
      const { dir } = fork();
      sh(dir, ["config", "--add", "repo-tools.privacyBaselineRemote", "upstream"]);
      const base = baselineRemotes(dir, cfg("private"));
      expect(base.use).toEqual([]);
      expect(base.skipped.map((s) => s.name)).toEqual(["upstream"]);
      expect(base.skipped[0]?.reason).toMatch(/private/);
    },
    SLOW_TEST_TIMEOUT_MS,
  );

  test(
    "a name that is not a remote, or not a plain name, is not used",
    () => {
      const { dir } = fork();
      sh(dir, ["config", "--add", "repo-tools.privacyBaselineRemote", "absent"]);
      sh(dir, ["config", "--add", "repo-tools.privacyBaselineRemote", "up*"]);
      const base = baselineRemotes(dir, cfg("public"));
      expect(base.use).toEqual([]);
      expect(base.skipped.map((s) => s.name)).toEqual(["absent", "up*"]);
    },
    SLOW_TEST_TIMEOUT_MS,
  );
});
