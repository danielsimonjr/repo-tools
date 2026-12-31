/**
 * Tests of the baseline of a fork: a merge that is staged, and a push with a baseline remote.
 *
 * Every plant is built from fragments, so this file never holds a literal finding.
 */
import { afterAll, describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DEFAULT_PRIVACY_CONFIG } from "../../src/privacy/config.ts";
import type { Visibility } from "../../src/privacy/policy.ts";
import {
  type BaselineDeps,
  baselineTips,
  parseDiff,
  scanPush,
  scanStaged,
} from "../../src/privacy/scan.ts";
import { isolatedGitEnv } from "./git-env.ts";
import { SLOW_TEST_TIMEOUT_MS } from "./slow-test.ts";
import { makeTempDir } from "./temp.ts";

const j = (...parts: string[]) => parts.join("");
const HOME_PATH = j("/", "home", "/someone/project");
const OTHER_PATH = j("/", "home", "/another/place");
const NOREPLY = j("t", "@", "users.noreply.github.com");
const EMAIL = j("preview", "@", "example.co");
const GH_URL = "https://github.com/someorg/somerepo.git";
const CONFIG = DEFAULT_PRIVACY_CONFIG;
const KEY = "repo-tools.privacyBaselineRemote";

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
function commit(dir: string, files: Record<string, string | Buffer>, message = "c"): string {
  for (const [path, body] of Object.entries(files)) writeFileSync(join(dir, path), body);
  sh(dir, ["add", "--", ...Object.keys(files)]);
  sh(dir, ["commit", "-q", "--no-verify", "-m", message]);
  return sh(dir, ["rev-parse", "HEAD"]);
}

/**
 * A repository with two branches. `main` holds clean files. `side` adds the files of `theirs`.
 * The merge of `side` into `main` is staged and not committed.
 */
function stagedMerge(theirs: Record<string, string | Buffer>): { dir: string; side: string } {
  const dir = tempDir("merge");
  sh(dir, ["init", "-q", "-b", "main"]);
  commit(dir, { "a.txt": "clean\n" });
  sh(dir, ["checkout", "-q", "-b", "side"]);
  const side = commit(dir, theirs);
  sh(dir, ["checkout", "-q", "main"]);
  commit(dir, { "b.txt": "clean too\n" });
  sh(dir, ["merge", "-q", "--no-commit", "--no-ff", "side"]);
  return { dir, side };
}

const staged = (dir: string, tips: string[] = []) =>
  scanStaged(dir, CONFIG, readFileSync, () => tips).findings;
const rules = (dir: string, tips: string[] = []) =>
  staged(dir, tips)
    .map((f) => `${f.file}:${f.rule}`)
    .sort();
const THEIRS = { "theirs.txt": `at ${HOME_PATH}\n` };

describe("check-staged in a merge", () => {
  test(
    "a line of a merged commit that the baseline holds is not read again",
    () => {
      const { dir, side } = stagedMerge(THEIRS);
      expect(rules(dir, [side])).toEqual([]);
    },
    SLOW_TEST_TIMEOUT_MS,
  );

  test(
    "a line of a merged commit is not read again, also when no baseline holds it",
    () => {
      const { dir } = stagedMerge(THEIRS);
      expect(rules(dir)).toEqual([]);
      // A tip that is not an ancestor of the merged commit changes nothing.
      const main = sh(dir, ["rev-parse", "HEAD"]);
      expect(rules(dir, [main])).toEqual([]);
    },
    SLOW_TEST_TIMEOUT_MS,
  );

  test(
    "a merge that brings in a line of the other parent is not flagged, also when the line moved",
    () => {
      // Like fourJS: the branch holds the line, and the merged main holds it again, lower down.
      const dir = tempDir("merge-moved");
      sh(dir, ["init", "-q", "-b", "main"]);
      commit(dir, { "tool.mjs": `head\nmail ${EMAIL}\ntail\n` });
      sh(dir, ["checkout", "-q", "-b", "stack"]);
      commit(dir, { "s.txt": "stack\n" });
      sh(dir, ["checkout", "-q", "main"]);
      commit(dir, { "tool.mjs": `head\nadded one\nadded two\nmail ${EMAIL}\ntail\n` });
      sh(dir, ["checkout", "-q", "stack"]);
      sh(dir, ["merge", "-q", "--no-commit", "--no-ff", "main"]);
      expect(sh(dir, ["show", ":tool.mjs"])).toContain("added two");
      expect(rules(dir)).toEqual([]);
    },
    SLOW_TEST_TIMEOUT_MS,
  );

  test(
    "a secret added while a merge conflict is resolved is read",
    () => {
      const dir = tempDir("merge-conflict");
      sh(dir, ["init", "-q", "-b", "main"]);
      commit(dir, { "c.txt": "one\ntwo\nthree\n" });
      sh(dir, ["checkout", "-q", "-b", "side"]);
      commit(dir, { "c.txt": "one\nside\nthree\n" });
      sh(dir, ["checkout", "-q", "main"]);
      commit(dir, { "c.txt": "one\nmain\nthree\n" });
      const m = spawnSync("git", ["merge", "-q", "--no-commit", "--no-ff", "side"], {
        cwd: dir,
        env: ENV,
        encoding: "utf8",
      });
      expect(m.status).not.toBe(0);
      expect(sh(dir, ["ls-files", "-u", "--", "c.txt"])).not.toBe("");
      writeFileSync(join(dir, "c.txt"), `one\nside and main\nat ${HOME_PATH}\nthree\n`);
      sh(dir, ["add", "--", "c.txt"]);
      expect(rules(dir)).toEqual(["c.txt:posix-home-path"]);
      expect(staged(dir)[0]?.line).toBe(3);
    },
    SLOW_TEST_TIMEOUT_MS,
  );

  test(
    "a merge of three parents reads a line that is new against each of them",
    () => {
      const dir = tempDir("merge-octopus");
      sh(dir, ["init", "-q", "-b", "main"]);
      commit(dir, { "a.txt": "clean\n" });
      sh(dir, ["checkout", "-q", "-b", "side"]);
      commit(dir, { "side.txt": `at ${HOME_PATH}\n` });
      sh(dir, ["checkout", "-q", "main"]);
      sh(dir, ["checkout", "-q", "-b", "third"]);
      commit(dir, { "third.txt": "clean too\n" });
      sh(dir, ["checkout", "-q", "main"]);
      commit(dir, { "b.txt": "main\n" });
      sh(dir, ["merge", "-q", "--no-commit", "--no-ff", "side", "third"]);
      expect(rules(dir)).toEqual([]);
      writeFileSync(join(dir, "third.txt"), `clean too\nat ${OTHER_PATH}\n`);
      sh(dir, ["add", "--", "third.txt"]);
      expect(rules(dir)).toEqual(["third.txt:posix-home-path"]);
    },
    SLOW_TEST_TIMEOUT_MS,
  );

  test(
    "a line that is new against every parent is read",
    () => {
      const { dir, side } = stagedMerge(THEIRS);
      writeFileSync(join(dir, "theirs.txt"), `at ${HOME_PATH}\nand ${OTHER_PATH}\n`);
      writeFileSync(join(dir, "mine.txt"), `see ${OTHER_PATH}\n`);
      sh(dir, ["add", "--", "theirs.txt", "mine.txt"]);
      expect(rules(dir, [side])).toEqual([
        "mine.txt:posix-home-path",
        "theirs.txt:posix-home-path",
      ]);
      expect(staged(dir, [side]).find((f) => f.file === "theirs.txt")?.line).toBe(2);
    },
    SLOW_TEST_TIMEOUT_MS,
  );

  test(
    "a file that is binary in the merged commit keeps every staged line",
    () => {
      for (const name of ["bin.dat", "my file.dat"]) {
        const { dir, side } = stagedMerge({ [name]: Buffer.from([0, 1, 2, 0, 3]) });
        writeFileSync(join(dir, name), `at ${HOME_PATH}\n`);
        sh(dir, ["add", "--", name]);
        expect(rules(dir, [side])).toEqual([`${name}:posix-home-path`]);
      }
    },
    SLOW_TEST_TIMEOUT_MS,
  );

  test(
    "the baseline is not asked when no merge is in progress",
    () => {
      const dir = tempDir("plain");
      sh(dir, ["init", "-q", "-b", "main"]);
      commit(dir, { "a.txt": "clean\n" });
      writeFileSync(join(dir, "n.txt"), `at ${HOME_PATH}\n`);
      sh(dir, ["add", "--", "n.txt"]);
      const found = scanStaged(dir, CONFIG, readFileSync, () => {
        throw new Error("the baseline was asked");
      }).findings;
      expect(found.map((f) => `${f.file}:${f.rule}`)).toEqual(["n.txt:posix-home-path"]);
    },
    SLOW_TEST_TIMEOUT_MS,
  );
});

describe("the diff parser", () => {
  test("the path of a file with a space has no tab at its end", () => {
    const text = [
      "diff --git a/my file.txt b/my file.txt",
      "index 1111111..2222222 100644",
      "--- a/my file.txt\t",
      "+++ b/my file.txt\t",
      "@@ -0,0 +1 @@",
      "+x",
      "",
    ].join("\n");
    expect(parseDiff(text).map((f) => f.path)).toEqual(["my file.txt"]);
  });

  test(
    "a git config that removes the path prefixes does not hide a staged binary file",
    () => {
      const dir = tempDir("noprefix");
      sh(dir, ["init", "-q", "-b", "main"]);
      commit(dir, { "a.txt": "clean\n" });
      sh(dir, ["config", "diff.noprefix", "true"]);
      writeFileSync(join(dir, "tool.exe"), Buffer.from([0, 1, 2, 0, 3]));
      sh(dir, ["add", "--", "tool.exe"]);
      expect(staged(dir).map((f) => f.file)).toContain("tool.exe");
    },
    SLOW_TEST_TIMEOUT_MS,
  );
});

describe("the baseline tips of a fork", () => {
  const push = (sha: string) => [
    {
      localRef: "refs/heads/main",
      localSha: sha,
      remoteRef: "refs/heads/main",
      remoteSha: "0".repeat(40),
    },
  ];
  const deps = (visibility: Visibility, tips: string[] | undefined): BaselineDeps => ({
    visibility: () => visibility,
    lsRemote: () => tips,
  });

  /** A fork with one commit that the upstream repository holds and one commit of its own. */
  function fork(url = GH_URL): { dir: string; theirs: string; mine: string } {
    const dir = tempDir("fork");
    sh(dir, ["init", "-q", "-b", "main"]);
    const theirs = commit(dir, { "u.txt": `at ${HOME_PATH}\n` });
    const mine = commit(dir, { "m.txt": "clean\n" });
    sh(dir, ["remote", "add", "upstream", url]);
    return { dir, theirs, mine };
  }

  test(
    "no config key gives no baseline, and the upstream commit is read",
    () => {
      const { dir, theirs, mine } = fork();
      expect(baselineTips(dir, CONFIG, deps("public", [theirs]))).toEqual({
        tips: [],
        skipped: [],
      });
      const r = scanPush(dir, "origin", push(mine), CONFIG, readFileSync);
      expect(r.commits).toBe(2);
      expect(r.findings.map((f) => f.rule)).toContain("posix-home-path");
    },
    SLOW_TEST_TIMEOUT_MS,
  );

  test(
    "a tip of a public baseline repository is held, so the push reads the own commit only",
    () => {
      const { dir, theirs, mine } = fork();
      sh(dir, ["config", "--add", KEY, "upstream"]);
      // The repository also gives a tip that the fork does not hold: that tip is dropped.
      const base = baselineTips(dir, CONFIG, deps("public", [theirs, "1".repeat(40)]));
      expect(base).toEqual({ tips: [theirs], skipped: [] });
      const r = scanPush(dir, "origin", push(mine), CONFIG, readFileSync, base.tips);
      expect(r.commits).toBe(1);
      expect(r.findings).toEqual([]);
    },
    SLOW_TEST_TIMEOUT_MS,
  );

  test(
    "a remote-tracking ref of the baseline remote is not the baseline",
    () => {
      const { dir, theirs, mine } = fork();
      sh(dir, ["config", "--add", KEY, "upstream"]);
      sh(dir, ["update-ref", "refs/remotes/upstream/main", theirs]);
      const base = baselineTips(dir, CONFIG, deps("public", []));
      expect(base.tips).toEqual([]);
      const r = scanPush(dir, "origin", push(mine), CONFIG, readFileSync, base.tips);
      expect(r.commits).toBe(2);
    },
    SLOW_TEST_TIMEOUT_MS,
  );

  test(
    "a baseline repository that is not public now gives no tip",
    () => {
      const { dir, theirs } = fork();
      sh(dir, ["config", "--add", KEY, "upstream"]);
      for (const v of ["private", "unknown"] as const) {
        const base = baselineTips(dir, CONFIG, deps(v, [theirs]));
        expect(base.tips).toEqual([]);
        expect(base.skipped).toEqual([
          { name: "upstream", reason: `its visibility is ${v}, not public` },
        ]);
      }
    },
    SLOW_TEST_TIMEOUT_MS,
  );

  test(
    "a baseline remote at a local path gives no tip, also when a local remote counts as public",
    () => {
      const { dir, theirs } = fork(join(tempDir("sibling"), "repo.git"));
      sh(dir, ["config", "--add", KEY, "upstream"]);
      const config = { ...CONFIG, localRemoteVisibility: "public" as const };
      const base = baselineTips(dir, config, deps("public", [theirs]));
      expect(base.tips).toEqual([]);
      expect(base.skipped[0]?.reason).toMatch(/not a GitHub repository/);
    },
    SLOW_TEST_TIMEOUT_MS,
  );

  test(
    "branches that cannot be read give no tip",
    () => {
      const { dir } = fork();
      sh(dir, ["config", "--add", KEY, "upstream"]);
      const base = baselineTips(dir, CONFIG, deps("public", undefined));
      expect(base.tips).toEqual([]);
      expect(base.skipped[0]?.reason).toMatch(/cannot be read/);
    },
    SLOW_TEST_TIMEOUT_MS,
  );

  test(
    "a name that is not a remote, or not a plain name, is not used",
    () => {
      const { dir, theirs } = fork();
      sh(dir, ["config", "--add", KEY, "absent"]);
      sh(dir, ["config", "--add", KEY, "up*"]);
      const base = baselineTips(dir, CONFIG, deps("public", [theirs]));
      expect(base.tips).toEqual([]);
      expect(base.skipped.map((s) => s.name)).toEqual(["absent", "up*"]);
    },
    SLOW_TEST_TIMEOUT_MS,
  );
});
