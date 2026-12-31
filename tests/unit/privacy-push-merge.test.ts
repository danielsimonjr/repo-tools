/**
 * Tests of a push that holds merge commits. A merge adds a line or a path only when it is new
 * against every parent. Each parent is compared on its own: git's combined diff needs memory in
 * proportion to the product of the lines that the two sides removed.
 *
 * Every plant is built from fragments, so this file never holds a literal finding.
 */
import { afterAll, describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DEFAULT_PRIVACY_CONFIG } from "../../src/privacy/config.ts";
import { scanPush } from "../../src/privacy/scan.ts";
import { isolatedGitEnv } from "./git-env.ts";
import { SLOW_TEST_TIMEOUT_MS } from "./slow-test.ts";
import { makeTempDir } from "./temp.ts";

const j = (...parts: string[]) => parts.join("");
const HOME_PATH = j("/", "home", "/someone/project");
const NOREPLY = j("t", "@", "users.noreply.github.com");

const made: string[] = [];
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

function sh(dir: string, args: string[]): string {
  const r = spawnSync("git", args, { cwd: dir, env: ENV, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`git ${args.join(" ")}: ${r.stderr}`);
  return r.stdout.trim();
}

type Files = Record<string, string | Buffer>;

function write(dir: string, files: Files): void {
  for (const [path, body] of Object.entries(files)) writeFileSync(join(dir, path), body);
  if (Object.keys(files).length > 0) sh(dir, ["add", "--", ...Object.keys(files)]);
}

function commit(dir: string, files: Files, message = "c"): string {
  write(dir, files);
  sh(dir, ["commit", "-q", "--no-verify", "-m", message]);
  return sh(dir, ["rev-parse", "HEAD"]);
}

/** `main` and each branch of `branches` change after one shared commit. */
function fork(
  branches: Record<string, Files> = { side: { "theirs.txt": "t\n" } },
  base: Files = { "a.txt": "one\ntwo\nthree\nfour\nfive\n" },
  ours: Files = { "ours.txt": "o\n" },
): { dir: string; held: string[] } {
  const dir = makeTempDir("push-merge");
  made.push(dir);
  sh(dir, ["init", "-q", "-b", "main"]);
  commit(dir, base);
  const held: string[] = [];
  for (const [name, files] of Object.entries(branches)) {
    sh(dir, ["checkout", "-q", "-b", name, "main"]);
    held.push(commit(dir, files));
  }
  sh(dir, ["checkout", "-q", "main"]);
  held.push(commit(dir, ours));
  return { dir, held };
}

/** Merges the branches into `main`, adds `edits` to the merge commit and returns its id. */
function merge(
  dir: string,
  edits: Files = {},
  opts: { message?: string; branches?: string[]; args?: string[] } = {},
): string {
  const { message = "merge", branches = ["side"], args = [] } = opts;
  sh(dir, ["merge", "-q", "--no-commit", "--no-ff", ...args, ...branches]);
  write(dir, edits);
  sh(dir, ["commit", "-q", "--no-verify", "-m", message]);
  return sh(dir, ["rev-parse", "HEAD"]);
}

/** A push of `tip` when the remote holds `held`: the merge is the one outgoing commit. */
function pushed(dir: string, tip: string, held: string[]) {
  const ref = {
    localRef: "refs/heads/main",
    localSha: tip,
    remoteRef: "refs/heads/main",
    remoteSha: "0".repeat(40),
  };
  return scanPush(dir, "origin", [ref], DEFAULT_PRIVACY_CONFIG, readFileSync, held);
}

const at = (sha: string, path: string) => `${sha.slice(0, 12)} ${path}`;

describe("check-push on a merge commit", () => {
  test(
    "a line that only the merge commit holds is found",
    () => {
      const { dir, held } = fork();
      const m = merge(dir, { "a.txt": `one\nat ${HOME_PATH}\nthree\nfour\nfive\n` });
      const r = pushed(dir, m, held);
      expect(r.commits).toBe(1);
      expect(r.findings.map((f) => [f.file, f.line])).toEqual([[at(m, "a.txt"), 2]]);
    },
    SLOW_TEST_TIMEOUT_MS,
  );

  test(
    "a line that one parent holds is not read again",
    () => {
      const { dir, held } = fork({ side: { "theirs.txt": `at ${HOME_PATH}\n` } }, undefined, {
        "ours.txt": `also ${HOME_PATH}\n`,
      });
      expect(pushed(dir, merge(dir), held).findings).toEqual([]);
    },
    SLOW_TEST_TIMEOUT_MS,
  );

  test(
    "a merge that equals one parent adds nothing",
    () => {
      const { dir, held } = fork({ side: { "a.txt": `at ${HOME_PATH}\n` } });
      const m = merge(dir, {}, { args: ["-s", "ours"] });
      expect(pushed(dir, m, held).findings).toEqual([]);
    },
    SLOW_TEST_TIMEOUT_MS,
  );

  test(
    "a file that one side renamed is not read again",
    () => {
      const { dir } = fork({}, { "a.txt": `at ${HOME_PATH}\ntwo\nthree\n` });
      sh(dir, ["checkout", "-q", "-b", "side", "main~1"]);
      sh(dir, ["mv", "a.txt", "r.txt"]);
      const side = commit(dir, {});
      sh(dir, ["checkout", "-q", "main"]);
      const main = sh(dir, ["rev-parse", "main"]);
      expect(pushed(dir, merge(dir), [side, main]).findings).toEqual([]);
    },
    SLOW_TEST_TIMEOUT_MS,
  );

  test(
    "a binary file that only the merge commit holds is read",
    () => {
      const { dir, held } = fork();
      const bytes = Buffer.concat([Buffer.from([0, 1, 0]), Buffer.from(` ${HOME_PATH} `)]);
      const m = merge(dir, { "blob.bin": bytes });
      expect(pushed(dir, m, held).findings.map((f) => f.file)).toEqual([at(m, "blob.bin")]);
    },
    SLOW_TEST_TIMEOUT_MS,
  );

  test(
    "a merge of three parents is read against each one",
    () => {
      const { dir, held } = fork({
        side: { "theirs.txt": `at ${HOME_PATH}\n` },
        third: { "third.txt": "3\n" },
      });
      const m = merge(dir, { "new.txt": `at ${HOME_PATH}\n` }, { branches: ["side", "third"] });
      expect(sh(dir, ["rev-list", "--parents", "-n1", m]).split(" ")).toHaveLength(4);
      expect(pushed(dir, m, held).findings.map((f) => f.file)).toEqual([at(m, "new.txt")]);
    },
    SLOW_TEST_TIMEOUT_MS,
  );

  test(
    "the message of a merge commit is read",
    () => {
      const { dir, held } = fork();
      const m = merge(dir, {}, { message: `merge at ${HOME_PATH}` });
      const r = pushed(dir, m, held);
      expect(r.findings).toHaveLength(1);
      expect(r.findings[0]?.file).toContain(m.slice(0, 12));
    },
    SLOW_TEST_TIMEOUT_MS,
  );

  test(
    "no git call asks for a combined diff",
    () => {
      const { dir, held } = fork();
      const m = merge(dir, { "a.txt": "merged\n" });
      const trace = join(dir, ".git", "trace.log");
      const before = process.env.GIT_TRACE;
      process.env.GIT_TRACE = trace;
      try {
        pushed(dir, m, held);
      } finally {
        if (before === undefined) delete process.env.GIT_TRACE;
        else process.env.GIT_TRACE = before;
      }
      const calls = readFileSync(trace, "utf8");
      expect(calls).toContain(" log ");
      expect(calls).not.toMatch(/\s(--cc|--diff-merges=c\S*|--diff-merges=dense\S*)(\s|$)/m);
    },
    SLOW_TEST_TIMEOUT_MS,
  );
});
