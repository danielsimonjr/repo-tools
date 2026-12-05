/**
 * The fail-open guards of `src/privacy`. Each test pins one way in which the check could pass a
 * leak: an unknown visibility that counts as private, a size limit that skips content, a cache
 * that keeps "private" for too long, an accept-list entry that matches too much, and a hook that
 * exits 0 after an error. The mutant list `scripts/mutants/privacy.json` breaks each of these
 * guards on purpose, and a test of this file, or of the privacy suite, must fail an assertion.
 *
 * Every secret, path and e-mail value is built at run time, so no file holds a literal finding.
 */
import { afterAll, describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { delimiter, join } from "node:path";
import {
  type Accepted,
  applyAccepted,
  parseAccepted,
  parsePathAccept,
  pathAccepts,
} from "../../src/privacy/accept.ts";
import {
  ConfigError,
  DEFAULT_PRIVACY_CONFIG,
  loadPrivacyConfig,
  mergeConfig,
} from "../../src/privacy/config.ts";
import { batchObjects, GitError, git, gitTry } from "../../src/privacy/git.ts";
import {
  GLOBAL_SKIP,
  HOOK_MARK,
  HOOK_NAMES,
  planAdopt,
  planRelease,
  writeHooks,
} from "../../src/privacy/hooks.ts";
import { run } from "../../src/privacy/index.ts";
import {
  applyPolicy,
  classifyRemote,
  githubVisibility,
  remoteVisibility,
} from "../../src/privacy/policy.ts";
import {
  assertDenylistFloor,
  decodeForScan,
  type Finding,
  formatFinding,
  hashToken,
  scanText,
  scanTrackedFile,
} from "../../src/privacy/rules.ts";
import {
  checkFloor,
  collect,
  type DiffFile,
  loadDenylist,
  scanDiff,
  scanPush,
  scanStaged,
  selfTest,
} from "../../src/privacy/scan.ts";
import { isolatedGitEnv } from "./git-env.ts";
import { SLOW_TEST_TIMEOUT_MS } from "./slow-test.ts";
import { makeTempDir } from "./temp.ts";

const j = (...parts: string[]) => parts.join("");
const KEY = j("AK", "IA", "QWERTYUIOPASDFGH");
const NPM = j("np", "m_", "A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8");
const T0 = 1_000_000_000_000;
/** The limit of a test that runs a command over several repositories: many git calls. */
const RUN_TIMEOUT_MS = 3 * SLOW_TEST_TIMEOUT_MS;
/** The id of the empty tree, which git knows without a stored object. */
const EMPTY_TREE = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";
// An scp-like address names a user at a host, so it is built at run time like an e-mail address.
const SCP_URL = j("git", "@", "host.example:team/repo.git");

const made: string[] = [];

/** A test that starts a child process: it keeps the longer limit, as on a loaded machine. */
const slowTest = (name: string, body: () => void): void => test(name, body, SLOW_TEST_TIMEOUT_MS);

const tempDir = (tag: string): string => {
  const dir = makeTempDir(tag);
  made.push(dir);
  return dir;
};
afterAll(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

/** The text of one `run` call: the exit code and what the command printed. */
async function runCommand(argv: string[]): Promise<{ code: number; out: string; err: string }> {
  let out = "";
  let err = "";
  const code = await run(
    argv,
    {
      stdout: (t) => {
        out += t;
      },
      stderr: (t) => {
        err += t;
      },
    },
    () => "",
  );
  return { code, out, err };
}

describe("visibility: what the guard does not know, it does not trust", () => {
  /** A provider that answers by repository name from `answers.json`, as `{ out, code }`. */
  function provider(dir: string, answers: Record<string, { out: string; code: number }>) {
    const script = join(dir, "vis.cjs");
    const file = join(dir, "answers.json");
    writeFileSync(
      script,
      [
        'const fs = require("fs");',
        "const answers = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));",
        "const a = answers[process.argv[3]] || { out: '', code: 1 };",
        "process.stdout.write(a.out);",
        "process.exit(a.code);",
      ].join("\n"),
    );
    const write = (next: Record<string, { out: string; code: number }>) =>
      writeFileSync(file, JSON.stringify(next));
    write(answers);
    const config = mergeConfig({
      visibilityCommand: [process.execPath, script, file, "{repo}"],
      visibilityCacheFile: join(dir, "cache.json"),
      visibilityCacheSeconds: 86_400,
      visibilityCachePrivateSeconds: 300,
    });
    return { config, write, cache: join(dir, "cache.json") };
  }

  slowTest("an answer that is not public, private or internal is unknown", () => {
    const { config } = provider(tempDir("vis"), {
      odd: { out: "maybe", code: 0 },
      internal: { out: "internal", code: 0 },
    });
    expect(githubVisibility("o", "odd", config, process.env, T0)).toBe("unknown");
    expect(githubVisibility("o", "internal", config, process.env, T0)).toBe("private");
  });

  slowTest("a command that fails is unknown, even when it printed an answer first", () => {
    const { config } = provider(tempDir("vis"), {
      silent: { out: "", code: 1 },
      private: { out: "private", code: 1 },
      public: { out: "public", code: 1 },
    });
    expect(githubVisibility("o", "silent", config, process.env, T0)).toBe("unknown");
    expect(githubVisibility("o", "private", config, process.env, T0 + 1)).toBe("unknown");
    expect(githubVisibility("o", "public", config, process.env, T0 + 2)).toBe("unknown");
  });

  test("a remote on another host is unknown, whatever the default for a local path is", () => {
    const config = mergeConfig({ localRemoteVisibility: "private" });
    expect(remoteVisibility("https://gitlab.example/team/repo.git", config)).toBe("unknown");
    expect(remoteVisibility(SCP_URL, config)).toBe("unknown");
    expect(remoteVisibility("../remote.git", config)).toBe("private");
    expect(
      remoteVisibility("../remote.git", mergeConfig({ localRemoteVisibility: "public" })),
    ).toBe("public");
  });

  test("an scp-like address with a path is a network remote, not a local path", () => {
    expect(classifyRemote(SCP_URL).kind).toBe("other");
    expect(classifyRemote("host.example:team/deeper/repo.git").kind).toBe("other");
    expect(classifyRemote("C:/temp/remote.git").kind).toBe("local");
  });

  test("the policy blocks an unknown visibility, and a stale accept-list entry on a public remote", () => {
    const stale: Finding = { file: "accepted.txt", line: 3, rule: "accepted-stale" };
    const unscanned: Finding = { file: "a.bin", line: 0, rule: "unscanned" };
    const path: Finding = { file: "a.md", line: 1, rule: "posix-home-path" };
    const c = DEFAULT_PRIVACY_CONFIG;
    expect(applyPolicy([stale], c, "public").block).toEqual([stale]);
    expect(applyPolicy([stale], c, "unknown").block).toEqual([stale]);
    // Content that was not scanned never counts as clean, on any remote.
    expect(applyPolicy([unscanned], c, "private").block).toEqual([unscanned]);
    expect(applyPolicy([path], c, "unknown").block).toEqual([path]);
  });
});

describe("the visibility cache keeps what is known for as long as it is safe, and no longer", () => {
  function setup(answers: Record<string, string>) {
    const dir = tempDir("viscache");
    const script = join(dir, "vis.cjs");
    const file = join(dir, "answers.json");
    writeFileSync(
      script,
      [
        'const fs = require("fs");',
        "const a = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))[process.argv[3]];",
        "if (a === undefined || a === 'fail') process.exit(1);",
        "process.stdout.write(a);",
      ].join("\n"),
    );
    const write = (next: Record<string, string>) => writeFileSync(file, JSON.stringify(next));
    write(answers);
    const config = mergeConfig({
      visibilityCommand: [process.execPath, script, file, "{repo}"],
      visibilityCacheFile: join(dir, "cache.json"),
    });
    return { config, write, cache: join(dir, "cache.json") };
  }

  slowTest("two repositories of one owner have two entries", () => {
    const { config } = setup({ one: "private", two: "public" });
    expect(githubVisibility("o", "one", config, process.env, T0)).toBe("private");
    expect(githubVisibility("o", "two", config, process.env, T0 + 1)).toBe("public");
  });

  slowTest("an unknown answer is not cached: the next call asks again", () => {
    const { config, write, cache } = setup({ one: "fail" });
    expect(githubVisibility("o", "one", config, process.env, T0)).toBe("unknown");
    expect(existsSync(cache) ? readFileSync(cache, "utf8") : "").not.toContain("github.com/o/one");
    write({ one: "public" });
    expect(githubVisibility("o", "one", config, process.env, T0 + 1)).toBe("public");
  });

  slowTest("a cached private answer ends at its time to live, to the millisecond", () => {
    const { config, write } = setup({ one: "private" });
    expect(githubVisibility("o", "one", config, process.env, T0)).toBe("private");
    write({ one: "public" });
    const window = config.visibilityCachePrivateSeconds * 1000;
    expect(githubVisibility("o", "one", config, process.env, T0 + window - 1)).toBe("private");
    expect(githubVisibility("o", "one", config, process.env, T0 + window)).toBe("public");
  });

  slowTest("an entry stamped in the future is not trusted: the provider is asked again", () => {
    const { config, cache } = setup({ one: "public" });
    const entry = { visibility: "private", at: T0 + 86_400_000 };
    writeFileSync(cache, JSON.stringify({ "github.com/o/one": entry }));
    expect(githubVisibility("o", "one", config, process.env, T0)).toBe("public");
  });

  test("the default time to live of a private answer is short, and shorter than a public one", () => {
    expect(DEFAULT_PRIVACY_CONFIG.visibilityCachePrivateSeconds).toBeLessThanOrEqual(300);
    expect(DEFAULT_PRIVACY_CONFIG.visibilityCachePrivateSeconds).toBeLessThan(
      DEFAULT_PRIVACY_CONFIG.visibilityCacheSeconds,
    );
  });

  test("the defaults block a secret and unscanned content", () => {
    expect(DEFAULT_PRIVACY_CONFIG.policy.secret).toBe("block");
    expect(DEFAULT_PRIVACY_CONFIG.policy.unscanned).toBe("block");
  });
});

describe("the config: a file that cannot be trusted is an error, not the defaults", () => {
  test("a file that is not JSON, and a path that cannot be read, are ConfigErrors", () => {
    const dir = tempDir("config");
    const bad = join(dir, "bad.json");
    writeFileSync(bad, "{ not json");
    expect(() => loadPrivacyConfig(bad)).toThrow(ConfigError);
    expect(() => loadPrivacyConfig(dir)).toThrow(ConfigError);
    expect(loadPrivacyConfig(join(dir, "none.json")).found).toBe(false);
  });

  test("a policy key that names no category is an error, so a typo cannot leave the default", () => {
    expect(() => mergeConfig({ policy: { secrets: "warn" } })).toThrow(/policy\.secrets/);
  });
});

describe("the accept-lists never match more than their entry says", () => {
  const sha = "a".repeat(40);
  const other = "b".repeat(40);
  const entry = (over: Partial<Accepted> = {}): Accepted => ({
    sha,
    kind: "email",
    line: 3,
    reason: "reviewed",
    entryLine: 1,
    ...over,
  });
  const finding = (over: Partial<Finding> = {}): Finding => ({
    file: "commit aaaaaaaaaaaa",
    line: 3,
    rule: "email",
    sha,
    ...over,
  });

  test("an entry accepts the finding of its own sha, kind and line, and no other", () => {
    expect(applyAccepted([finding()], [entry()], "list").accepted).toHaveLength(1);
    for (const changed of [{ line: 4 }, { rule: "session-url" as const }, { sha: other }]) {
      const result = applyAccepted([finding(changed)], [entry()], "list");
      expect(result.accepted).toHaveLength(0);
      expect(result.findings.map((f) => f.rule)).toContain(changed.rule ?? "email");
    }
  });

  test("a history entry needs a full sha, a kind that a message can hold, and a line from 1", () => {
    const line = (sha: string, kind: string, at: string) => `${sha} ${kind} ${at} reviewed`;
    expect(parseAccepted(line(sha, "email", "1"))).toHaveLength(1);
    expect(() => parseAccepted(line("a".repeat(7), "email", "1"))).toThrow("malformed line 1");
    // A secret is never accepted in the history list.
    expect(() => parseAccepted(line(sha, "secret-npm", "1"))).toThrow("malformed line 1");
    expect(() => parseAccepted(line(sha, "email", "0"))).toThrow("malformed line 1");
    expect(() => parseAccepted(line(sha, "not-a-kind", "1"))).toThrow("malformed line 1");
  });

  const accepts = (glob: string, file: string) =>
    pathAccepts(parsePathAccept(`email ${glob} reviewed`), file, "email");

  test("a star stays inside one folder, and so does a question mark", () => {
    expect(accepts("docs/*.md", "docs/a.md")).toBe(true);
    expect(accepts("docs/*.md", "docs/a/b.md")).toBe(false);
    expect(accepts("src/a?b.ts", "src/axb.ts")).toBe(true);
    expect(accepts("src/a?b.ts", "src/a/b.ts")).toBe(false);
  });

  test("a glob matches the whole path, from its start to its end", () => {
    expect(accepts("AUTHORS", "AUTHORS")).toBe(true);
    expect(accepts("AUTHORS", "AUTHORS.bak")).toBe(false);
    expect(accepts("AUTHORS", "sub/AUTHORS")).toBe(false);
  });

  test("a glob that starts with two stars and a slash matches a file name at any depth", () => {
    expect(accepts("**/a.md", "a.md")).toBe(true);
    expect(accepts("**/a.md", "d/e/a.md")).toBe(true);
    expect(accepts("**/a.md", "xa.md")).toBe(false);
  });
});

describe("the rules: a size limit never lets content pass, and a name never hides", () => {
  test("a tracked file is a binary finding above the limit, at the limit it is not", () => {
    expect(scanTrackedFile("a.bin", 100, 100)).toEqual([]);
    expect(scanTrackedFile("a.bin", 101, 100).map((f) => f.rule)).toEqual(["binary"]);
    expect(scanTrackedFile("A.EXE", 1, 100).map((f) => f.rule)).toEqual(["binary"]);
    expect(scanTrackedFile("src/a.ts", 1, 100)).toEqual([]);
  });

  test("a secret in a short printable run of a binary file is read", () => {
    const bytes = Buffer.concat([Buffer.from([0, 1, 2]), Buffer.from(` ${KEY} `)]);
    const { text, binary } = decodeForScan(bytes);
    expect(binary).toBe(true);
    expect(scanText("a.bin", text, new Map()).map((f) => f.rule)).toEqual(["secret-aws-key-id"]);
  });

  test("an invisible character inside a denylisted word does not hide it", () => {
    const deny = new Map([[hashToken("zorblatt"), "person" as const]]);
    expect(scanText("a.md", `zor${"\u200b"}blatt`, deny).map((f) => f.rule)).toEqual(["denylist"]);
  });

  test("an accent, and a private word on an attribution line, do not hide a denylisted word", () => {
    const person = new Map([[hashToken("zorblatt"), "person" as const]]);
    expect(scanText("a.md", "zörblatt", person).map((f) => f.rule)).toEqual(["denylist"]);
    const secret = new Map([[hashToken("quuxwiki"), "private" as const]]);
    expect(scanText("LICENSE", "quuxwiki", secret).map((f) => f.rule)).toEqual(["denylist"]);
    expect(scanText("LICENSE", "zorblatt", person)).toEqual([]);
  });

  test("an address that only ends like a noreply address is an e-mail finding", () => {
    const address = j("evil", "noreply", "@", "example.net");
    expect(scanText("a.md", address, new Map()).map((f) => f.rule)).toEqual(["email"]);
    expect(scanText("a.md", j("noreply", "@", "example.net"), new Map())).toEqual([]);
  });

  test("a UTF-16 file with a byte order mark is decoded before the scan", () => {
    const bytes = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(KEY, "utf16le")]);
    const { text, binary } = decodeForScan(bytes);
    expect(binary).toBe(false);
    expect(text).toBe(KEY);
  });

  test("a finding in a path is named by number, and the path is not printed", () => {
    const path = j("someone", "@", "example.net.txt");
    const line = formatFinding({ file: path, line: 0, rule: "email", pathId: 3 });
    expect(line).toContain("tracked path #3");
    expect(line).not.toContain("someone");
  });

  test("the default size limit of a tracked file is 5 MiB or less", () => {
    expect(DEFAULT_PRIVACY_CONFIG.maxFileBytes).toBeLessThanOrEqual(5 * 1024 * 1024);
  });

  test("a secret entry of the file list cannot name many files with a question mark", () => {
    expect(() => parsePathAccept("secret docs/a?.txt reason")).toThrow(/one file/);
    expect(() => parsePathAccept("secret-npm docs/a?.txt reason")).toThrow(/one file/);
    expect(parsePathAccept("secret docs/a.txt reason")).toHaveLength(1);
  });

  test("a denylist floor of N accepts N hashes and refuses N - 1", () => {
    const deny = new Map([
      [hashToken("one"), "person" as const],
      [hashToken("two"), "person" as const],
    ]);
    expect(() => assertDenylistFloor(deny, 2)).not.toThrow();
    expect(() => assertDenylistFloor(deny, 3)).toThrow();
    expect(() => checkFloor(deny, mergeConfig({ denylistFloor: 3 }))).toThrow();
    expect(() => checkFloor(deny, mergeConfig({ denylistFloor: 2 }))).not.toThrow();
    expect(() => checkFloor(new Map(), mergeConfig({ denylistFloor: 0 }))).not.toThrow();
  });
});

describe("the scans: content over a limit, or that cannot be read, is a finding", () => {
  const blob = "c".repeat(40);
  const binaryFile: DiffFile = {
    path: "a.bin",
    newPath: true,
    binary: true,
    blob,
    lines: [],
    lineNumbers: [],
  };
  const small = mergeConfig({ maxFileBytes: 40 });
  const bytesOf = (size: number) =>
    Buffer.concat([Buffer.from([0]), Buffer.from(KEY), Buffer.alloc(size - 21, 0x20)]);

  test("an added binary file over the limit is an unscanned finding", () => {
    const found = scanDiff([binaryFile], new Map(), small, [], new Map([[blob, bytesOf(41)]]));
    expect(found.map((f) => f.rule)).toEqual(["unscanned"]);
  });

  test("an added binary file that git cannot return is an unscanned finding", () => {
    expect(scanDiff([binaryFile], new Map(), small, [], new Map()).map((f) => f.rule)).toEqual([
      "unscanned",
    ]);
  });

  test("a binary file of exactly the limit is scanned", () => {
    const found = scanDiff([binaryFile], new Map(), small, [], new Map([[blob, bytesOf(40)]]));
    expect(found.map((f) => f.rule)).toEqual(["secret-aws-key-id"]);
  });

  test("a new path is scanned, and a new executable is a binary finding", () => {
    const named = j("someone", "@", "example.net.txt");
    const added = (path: string): DiffFile => ({
      path,
      newPath: true,
      lines: [],
      lineNumbers: [],
    });
    const found = scanDiff([added(named), added("tools/a.EXE")], new Map(), small, [], new Map());
    expect(found.map((f) => [f.file, f.rule])).toEqual([
      [named, "email"],
      ["tools/a.EXE", "binary"],
    ]);
  });

  test(
    "the whole-tree scan reports a file over the limit, and reads the message of each commit",
    () => {
      const dir = tempDir("collect");
      git(dir, ["init", "-q", "-b", "main"]);
      const message = `fix: x\n\n${j("claude.ai/code/", "session", "_x1")}\n`;
      const sha = commitOf(dir, { "big.bin": "x".repeat(200) }, undefined, message);
      git(dir, ["update-ref", "refs/heads/main", sha]);
      git(dir, ["read-tree", sha]);
      const result = collect(dir, mergeConfig({ maxFileBytes: 100 }), readFileSync);
      expect(result.files).toBe(1);
      expect(result.commits).toBe(1);
      expect(result.findings.map((f) => f.rule).sort()).toEqual(["binary", "session-url"]);
    },
    SLOW_TEST_TIMEOUT_MS,
  );

  test("the self-test names a rule that cannot fire, and passes when every rule fires", () => {
    expect(selfTest(DEFAULT_PRIVACY_CONFIG)).toEqual([]);
    const blind = mergeConfig({ rules: { allowedEmails: [".*"] } });
    expect(selfTest(blind)).toContain("email");
  });

  test("a denylist file that is not tracked is an error, not an empty denylist", () => {
    const config = mergeConfig({ denylistFiles: ["scripts/none.sha256"] });
    expect(() =>
      loadDenylist(
        config,
        () => undefined,
        () => Buffer.alloc(0),
      ),
    ).toThrow(/not tracked/);
  });
});

describe("git: a failure is an error, and the limit is the limit", () => {
  const makeRepo = () => {
    const dir = tempDir("fail-repo");
    git(dir, ["init", "-q", "-b", "main"]);
    return dir;
  };

  slowTest("a git call that exits non-zero throws a GitError", () => {
    const dir = makeRepo();
    expect(() => git(dir, ["rev-parse", "--verify", "-q", "refs/heads/none"])).toThrow(GitError);
  });

  slowTest("an output over the limit throws a GitError that names the limit", () => {
    const dir = makeRepo();
    expect(() => git(dir, ["--version"], { maxBuffer: 4 })).toThrow(/larger than the limit/);
  });

  slowTest("gitTry gives undefined for a failed call, and the text for a good one", () => {
    const dir = makeRepo();
    expect(gitTry(dir, ["rev-parse", "--verify", "-q", "HEAD"])).toBeUndefined();
    expect(gitTry(dir, ["rev-parse", "--is-inside-work-tree"])).toBe("true");
  });

  slowTest("a missing object gives undefined at its own place, and the others stay in line", () => {
    const dir = makeRepo();
    const id = git(dir, ["hash-object", "-w", "--stdin"], { input: "hello\n" })
      .toString("utf8")
      .trim();
    const none = "e".repeat(40);
    const read = () => batchObjects(dir, [none, id, none]);
    expect(read).not.toThrow();
    const got = read();
    expect(got.map((o) => o?.id)).toEqual([undefined, id, undefined]);
    expect(got[1]?.body.toString("utf8")).toBe("hello\n");
  });
});

/** Makes a commit with git plumbing, so no hook and no machine config takes part. */
function commitOf(
  dir: string,
  files: Record<string, string>,
  parent?: string,
  message = "c",
): string {
  const env = {
    ...isolatedGitEnv(),
    GIT_INDEX_FILE: join(dir, ".git", `index-${parent ?? "root"}`),
    GIT_AUTHOR_NAME: "t",
    GIT_AUTHOR_EMAIL: j("t", "@", "users.noreply.github.com"),
    GIT_COMMITTER_NAME: "t",
    GIT_COMMITTER_EMAIL: j("t", "@", "users.noreply.github.com"),
  };
  const sh = (args: string[], input?: string): string => {
    const r = spawnSync("git", args, { cwd: dir, env, input, encoding: "utf8" });
    if (r.status !== 0) throw new Error(`git ${args.join(" ")}: ${r.stderr}`);
    return r.stdout.trim();
  };
  if (parent) sh(["read-tree", parent]);
  for (const [path, text] of Object.entries(files)) {
    const id = sh(["hash-object", "-w", "--stdin"], text);
    sh(["update-index", "--add", "--cacheinfo", `100644,${id},${path}`]);
  }
  const tree = sh(["write-tree"]);
  return sh(["commit-tree", tree, ...(parent ? ["-p", parent] : []), "-m", message]);
}

describe("check-push: what a push adds is read", () => {
  const readDisk = (p: string) => readFileSync(p);
  const push = (sha: string) => [
    {
      localRef: "refs/heads/main",
      localSha: sha,
      remoteRef: "refs/heads/main",
      remoteSha: "0".repeat(40),
    },
  ];

  test(
    "a commit that only another remote holds is read; a commit that this remote holds is not",
    () => {
      const dir = tempDir("push");
      git(dir, ["init", "-q", "-b", "main"]);
      const c1 = commitOf(dir, { "a.txt": "clean\n" });
      const c2 = commitOf(dir, { "b.txt": `${NPM}\n` }, c1);
      git(dir, ["update-ref", "refs/remotes/other/main", c2]);
      const config = DEFAULT_PRIVACY_CONFIG;
      const toOrigin = scanPush(dir, "origin", push(c2), config, readDisk);
      expect(toOrigin.commits).toBe(2);
      expect(toOrigin.findings.map((f) => f.rule)).toContain("secret-npm");
      git(dir, ["update-ref", "refs/remotes/origin/main", c2]);
      const again = scanPush(dir, "origin", push(c2), config, readDisk);
      expect(again.commits).toBe(0);
      expect(again.findings).toEqual([]);
    },
    SLOW_TEST_TIMEOUT_MS,
  );

  test(
    "a pushed object that git cannot read refuses the push",
    () => {
      const dir = tempDir("push");
      git(dir, ["init", "-q", "-b", "main"]);
      expect(() =>
        scanPush(dir, "origin", push("1".repeat(40)), DEFAULT_PRIVACY_CONFIG, readFileSync),
      ).toThrow(/cannot be read/);
    },
    SLOW_TEST_TIMEOUT_MS,
  );

  test(
    "a text filter or an external diff of the repository cannot hide a staged line",
    () => {
      const dir = tempDir("staged");
      git(dir, ["init", "-q", "-b", "main"]);
      git(dir, ["config", "diff.hide.textconv", "echo clean"]);
      writeFileSync(join(dir, ".gitattributes"), "*.txt diff=hide\n");
      writeFileSync(join(dir, "s.txt"), `${NPM}\n`);
      git(dir, ["add", "--", ".gitattributes", "s.txt"]);
      const { findings } = scanStaged(dir, DEFAULT_PRIVACY_CONFIG, readFileSync);
      expect(findings.map((f) => f.rule)).toContain("secret-npm");
    },
    SLOW_TEST_TIMEOUT_MS,
  );
});

describe("the command exits with a code that refuses, never 0, after an error", () => {
  const config = (text: string): string => {
    const dir = tempDir("cfg");
    const file = join(dir, "privacy.json");
    writeFileSync(file, text);
    return file;
  };
  const message = (text: string): string => {
    const dir = tempDir("msg");
    const file = join(dir, "MSG");
    writeFileSync(file, text);
    return file;
  };

  test(
    "a clean message exits 0, a secret exits 1, a message that cannot be read exits 2",
    async () => {
      const cfg = `--config=${config("{}")}`;
      expect((await runCommand(["check-msg", message("fix: x\n"), cfg])).code).toBe(0);
      const secret = await runCommand(["check-msg", message(`fix: x\n\n${NPM}\n`), cfg]);
      expect(secret.code).toBe(1);
      expect(secret.err).toContain("secret-npm");
      const missing = await runCommand(["check-msg", join(tempDir("msg"), "none"), cfg]);
      expect(missing.code).toBe(2);
    },
    SLOW_TEST_TIMEOUT_MS,
  );

  test("a config file that is not valid refuses the command with exit 2", async () => {
    const result = await runCommand(["check-msg", message("fix: x\n"), `--config=${config("{")}`]);
    expect(result.code).toBe(2);
    expect(result.err).toContain("refused");
  });

  test(
    "a scan exits 1 when a tracked file holds a finding, and 0 when the repository is clean",
    async () => {
      const repo = tempDir("scan-repo");
      git(repo, ["init", "-q", "-b", "main"]);
      const cfg = `--config=${config("{}")}`;
      expect((await runCommand(["scan", repo, cfg])).code).toBe(0);
      writeFileSync(join(repo, "s.txt"), `${NPM}\n`);
      git(repo, ["add", "--", "s.txt"]);
      const result = await runCommand(["scan", repo, cfg]);
      expect(result.code).toBe(1);
      expect(result.err).toContain("secret-npm");
    },
    SLOW_TEST_TIMEOUT_MS,
  );

  test(
    "a self-test that finds a rule that cannot fire fails the scan",
    async () => {
      const repo = tempDir("scan-repo");
      git(repo, ["init", "-q", "-b", "main"]);
      const blind = config(JSON.stringify({ rules: { allowedEmails: [".*"] } }));
      const result = await runCommand(["scan", repo, `--config=${blind}`]);
      expect(result.code).toBe(1);
      expect(result.err).toContain("self-test FAILED");
    },
    SLOW_TEST_TIMEOUT_MS,
  );
});

describe("the hook files refuse when the check cannot run or finds a leak", () => {
  const hasSh = spawnSync("sh", ["-c", "exit 0"]).status === 0;
  const privacyHooks = ["pre-commit", "commit-msg", "pre-push"];

  /** A folder of global hook files, a folder with a stand-in command, and a repository. */
  function setup(exitCode: number) {
    const base = tempDir("hookfiles");
    const hooks = join(base, "hooks");
    const bin = join(base, "bin");
    const repo = join(base, "repo");
    mkdirSync(bin, { recursive: true });
    mkdirSync(repo, { recursive: true });
    spawnSync("git", ["init", "-q"], { cwd: repo, env: isolatedGitEnv() });
    const name = "privacy-stand-in";
    writeFileSync(join(bin, name), `#!/bin/sh\nexit ${exitCode}\n`);
    chmodSync(join(bin, name), 0o755);
    writeHooks(hooks, name, "global");
    const env = { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH ?? ""}` };
    const hook = (hookName: string) =>
      spawnSync("sh", [join(hooks, hookName).replaceAll("\\", "/"), "arg1", "arg2"], {
        cwd: repo,
        env,
        input: `refs/heads/main ${"1".repeat(40)} refs/heads/main ${"0".repeat(40)}\n`,
        encoding: "utf8",
      });
    return { hooks, hook, base, repo };
  }

  test("global hook files exist for the three privacy hooks and every other hook", () => {
    const { hooks } = setup(0);
    for (const name of HOOK_NAMES) {
      const skipped = GLOBAL_SKIP.includes(name);
      expect(existsSync(join(hooks, name)), name).toBe(!skipped);
    }
    for (const name of privacyHooks) {
      expect(readFileSync(join(hooks, name), "utf8")).toContain(HOOK_MARK);
    }
  });

  test.skipIf(process.platform === "win32")("every hook file is executable", () => {
    const { hooks } = setup(0);
    for (const name of HOOK_NAMES) {
      if (GLOBAL_SKIP.includes(name)) continue;
      expect(statSync(join(hooks, name)).mode & 0o111, name).toBe(0o111);
    }
  });

  test.skipIf(!hasSh)(
    "a hook whose command is not on PATH refuses with exit 1",
    () => {
      const base = tempDir("hookfiles");
      mkdirSync(join(base, "repo"));
      spawnSync("git", ["init", "-q"], { cwd: join(base, "repo"), env: isolatedGitEnv() });
      writeHooks(join(base, "hooks"), "no-such-privacy-command-xyz", "global");
      for (const name of privacyHooks) {
        const r = spawnSync("sh", [join(base, "hooks", name).replaceAll("\\", "/"), "a", "b"], {
          cwd: join(base, "repo"),
          input: "",
          encoding: "utf8",
        });
        expect(r.status, name).toBe(1);
        expect(r.stderr, name).toContain("not on PATH");
      }
    },
    SLOW_TEST_TIMEOUT_MS,
  );

  test.skipIf(!hasSh)(
    "a hook whose command exits 7 exits 7, and with exit 0 it exits 0",
    () => {
      const failing = setup(7);
      const passing = setup(0);
      for (const name of privacyHooks) {
        expect(failing.hook(name).status, name).toBe(7);
        expect(passing.hook(name).status, name).toBe(0);
      }
    },
    SLOW_TEST_TIMEOUT_MS,
  );
});

describe("hooks adopt, release and status: a run reaches every repository and names each failure", () => {
  const sh = (dir: string, args: string[]): string => {
    const r = spawnSync("git", args, { cwd: dir, env: isolatedGitEnv(), encoding: "utf8" });
    if (r.status !== 0) throw new Error(`git ${args.join(" ")}: ${r.stderr}`);
    return r.stdout.trim();
  };
  /** The local `core.hooksPath` of a folder, or "" when it is not set. */
  const local = (dir: string): string => {
    const r = spawnSync("git", ["config", "--local", "--get", "core.hooksPath"], {
      cwd: dir,
      env: isolatedGitEnv(),
      encoding: "utf8",
    });
    return r.stdout.trim();
  };
  const own = (dir: string): string => join(dir, ".git", "hooks").replaceAll("\\", "/");
  /** A repository with one empty commit, made with plumbing so that no hook runs. */
  const repo = (root: string, name: string): string => {
    const dir = join(root, name);
    mkdirSync(dir, { recursive: true });
    sh(dir, ["init", "-q", "-b", "main"]);
    const who = j("t", "@", "users.noreply.github.com");
    const made = spawnSync("git", ["commit-tree", EMPTY_TREE, "-m", "init"], {
      cwd: dir,
      encoding: "utf8",
      env: {
        ...isolatedGitEnv(),
        GIT_AUTHOR_NAME: "t",
        GIT_AUTHOR_EMAIL: who,
        GIT_COMMITTER_NAME: "t",
        GIT_COMMITTER_EMAIL: who,
      },
    });
    sh(dir, ["update-ref", "refs/heads/main", made.stdout.trim()]);
    return dir;
  };
  const worktree = (main: string, dir: string): string => {
    sh(main, ["worktree", "add", "-q", "-b", `b${Math.random().toString(36).slice(2, 8)}`, dir]);
    return dir;
  };
  const folder = (): { root: string; flags: string[] } => {
    const dir = tempDir("adopt");
    const cfg = join(dir, "privacy.json");
    writeFileSync(cfg, "{}");
    mkdirSync(join(dir, "fleet"));
    return { root: join(dir, "fleet"), flags: [`--config=${cfg}`, `--dir=${join(dir, "hooks")}`] };
  };
  /** Runs `body` with a global config that names the managed hooks folder of `flags`. */
  const withGlobalHooks = async <T>(flags: string[], body: () => Promise<T>): Promise<T> => {
    const hooks = (flags.find((f) => f.startsWith("--dir=")) ?? "").slice(6);
    const file = join(tempDir("globalcfg"), "gitconfig");
    writeFileSync(file, `[core]\n\thooksPath = ${hooks.replaceAll("\\", "/")}\n`);
    const saved = process.env.GIT_CONFIG_GLOBAL;
    process.env.GIT_CONFIG_GLOBAL = file;
    try {
      return await body();
    } finally {
      if (saved === undefined) delete process.env.GIT_CONFIG_GLOBAL;
      else process.env.GIT_CONFIG_GLOBAL = saved;
    }
  };

  test(
    "a linked worktree is handled with its repository, once, and reported as covered",
    async () => {
      const { root, flags } = folder();
      const main = repo(root, "main");
      sh(main, ["config", "core.hooksPath", own(main)]);
      const wt = worktree(main, join(root, "wt"));

      const dry = await runCommand(["hooks", "adopt", "--root", root, "--dry-run", ...flags]);
      expect(dry.code).toBe(0);
      expect(dry.out).toMatch(/wt: covered by \S*main/);
      expect(local(main)).toBe(own(main));

      const adopt = await runCommand(["hooks", "adopt", "--root", root, ...flags]);
      expect(adopt.err).toBe("");
      expect(adopt.code).toBe(0);
      const lines = adopt.out.split("\n").filter((l) => l.startsWith(wt));
      expect(lines).toHaveLength(1);
      expect(lines[0]).toMatch(/covered by \S*main/);
      expect(local(main)).toBe("");
      expect(local(wt)).toBe("");

      const status = await withGlobalHooks(flags, () =>
        runCommand(["hooks", "status", "--root", root, ...flags]),
      );
      expect(status.code).toBe(0);
      expect(status.out).toMatch(/global\s+\S*wt/);
      expect(status.out).toContain(
        "repositories: 2 (global 2, adopted 0, own-hooks-default 0, UNGUARDED 0)",
      );
    },
    RUN_TIMEOUT_MS,
  );

  test(
    "the repository gets the plan, and the worktree is covered, also when the worktree sorts first",
    async () => {
      const { root, flags } = folder();
      const main = repo(root, "zmain");
      sh(main, ["config", "core.hooksPath", ".githooks"]);
      mkdirSync(join(main, ".githooks"));
      worktree(main, join(root, "awt"));
      const adopt = await runCommand(["hooks", "adopt", "--root", root, ...flags]);
      expect(adopt.err).toBe("");
      expect(adopt.code).toBe(0);
      expect(adopt.out).toMatch(/awt: covered by \S*zmain/);
      expect(adopt.out).not.toMatch(/zmain: covered/);
      expect(sh(main, ["config", "--local", "--get", "repo-tools.privacyOriginalHooksPath"])).toBe(
        ".githooks",
      );

      const release = await runCommand(["hooks", "release", "--root", root, ...flags]);
      expect(release.err).toBe("");
      expect(release.code).toBe(0);
      expect(release.out).toMatch(/awt: covered by \S*zmain/);
      expect(local(main)).toBe(".githooks");
    },
    RUN_TIMEOUT_MS,
  );

  test(
    "a plan that is older than the config still applies: an unset of an absent key is success",
    () => {
      const { root } = folder();
      const a = repo(root, "a");
      sh(a, ["config", "core.hooksPath", own(a)]);
      const adopt = planAdopt(a, "repo-tools");
      adopt.apply();
      expect(local(a)).toBe("");
      expect(() => adopt.apply()).not.toThrow();
      expect(local(a)).toBe("");

      const b = repo(root, "b");
      sh(b, ["config", "core.hooksPath", ".githooks"]);
      planAdopt(b, "repo-tools").apply();
      const release = planRelease(b);
      release.apply();
      expect(() => release.apply()).not.toThrow();
      expect(local(b)).toBe(".githooks");
    },
    RUN_TIMEOUT_MS,
  );

  test(
    "an unset that fails for another reason is an error: several lines, or a locked config",
    () => {
      const { root } = folder();
      // Two lines of the key: git exits 5 and the key stays, so the unset did not work.
      const many = repo(root, "many");
      sh(many, ["config", "core.hooksPath", own(many)]);
      sh(many, ["config", "--add", "core.hooksPath", own(many)]);
      expect(() => planAdopt(many, "repo-tools").apply()).toThrow(/failed/);
      expect(local(many)).not.toBe("");

      const locked = repo(root, "locked");
      sh(locked, ["config", "core.hooksPath", own(locked)]);
      writeFileSync(join(locked, ".git", "config.lock"), "");
      expect(() => planAdopt(locked, "repo-tools").apply()).toThrow(/failed/);
      expect(local(locked)).toBe(own(locked));
    },
    RUN_TIMEOUT_MS,
  );

  test(
    "a repository that fails does not stop the run: each failure is named, the exit code is 2",
    async () => {
      const { root, flags } = folder();
      const a = repo(root, "a");
      sh(a, ["config", "core.hooksPath", own(a)]);
      const b = repo(root, "b");
      sh(b, ["config", "core.hooksPath", ".githooks"]);
      writeFileSync(join(b, ".git", "config.lock"), "");
      const c = repo(root, "c");
      sh(c, ["config", "core.hooksPath", own(c)]);
      const d = repo(root, "d");
      sh(d, ["config", "core.hooksPath", ".githooks"]);
      writeFileSync(join(d, ".git", "config.lock"), "");
      // A refusal after a failure does not lower the exit code.
      const e = repo(root, "e");
      sh(e, ["config", "core.hooksPath", "/somewhere/repo-tools-hooks"]);

      const adopt = await runCommand(["hooks", "adopt", "--root", root, ...flags]);
      expect(adopt.code).toBe(2);
      expect(local(a)).toBe("");
      expect(local(c)).toBe("");
      expect(adopt.err).toMatch(/b: failed: /);
      expect(adopt.err).toMatch(/d: failed: /);
      expect(adopt.err).toMatch(/e: refused: /);
      const last = adopt.err.trim().split("\n").at(-1) ?? "";
      expect(last).toMatch(/repositories failed: 2 of 5: \S*b, \S*d/);

      const status = await withGlobalHooks(flags, () =>
        runCommand(["hooks", "status", "--root", root, ...flags]),
      );
      expect(status.code).toBe(1);
      expect(status.out).toContain(
        "repositories: 5 (global 2, adopted 0, own-hooks-default 0, UNGUARDED 3)",
      );
    },
    RUN_TIMEOUT_MS,
  );

  test(
    "a refused folder gives exit 1, and a run with nothing to refuse gives exit 0",
    async () => {
      const { root, flags } = folder();
      const only = repo(root, "only");
      sh(only, ["config", "core.hooksPath", "/somewhere/repo-tools-hooks"]);
      const refused = await runCommand(["hooks", "adopt", "--root", root, ...flags]);
      expect(refused.code).toBe(1);
      expect(refused.err).toMatch(/only: refused: /);
      sh(only, ["config", "--unset", "core.hooksPath"]);
      expect((await runCommand(["hooks", "adopt", "--root", root, ...flags])).code).toBe(0);
    },
    RUN_TIMEOUT_MS,
  );
});
