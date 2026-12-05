/**
 * The privacy hooks through real git: a bare "remote", clones, the installed machine hooks and
 * the shipped command. Every git call runs with a temporary HOME and a temporary global config,
 * so the tests never read or change the real global git config.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { planAdopt, planRelease } from "../../src/privacy/hooks.ts";
import { makeTempDir } from "./temp.ts";

const j = (...parts: string[]) => parts.join("");
const SEP = "\\";
const USER_PATH = `C:${SEP}Users${SEP}someone${SEP}notes`;
const SECRET = j("np", "m_", "A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8");
const MAIL = `someone${"@"}example.net`;
const VALUES = [USER_PATH, SECRET, MAIL];
const BIN = join(import.meta.dir, "../../src/bin.ts").replaceAll("\\", "/");
const TIMEOUT = 120_000;
const TOOL_NAME = "repo-tools-under-test";

/** The real global hooks path before the suite, read with the real environment. */
const realGlobal = () =>
  spawnSync("git", ["config", "--global", "--get", "core.hooksPath"], {
    encoding: "utf8",
  }).stdout.trim();
const realBefore = realGlobal();

let base = "";
let home = "";
let binDir = "";
let env: NodeJS.ProcessEnv = {};
const outputs: string[] = [];

/** Copies the process environment with a temporary home, global config and PATH. */
function makeEnv(withTool: boolean): NodeJS.ProcessEnv {
  const out: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (/^(GIT_|REPO_TOOLS_)/.test(k)) continue;
    out[k] = v;
  }
  const pathKey = Object.keys(out).find((k) => k.toUpperCase() === "PATH") ?? "PATH";
  if (withTool)
    out[pathKey] = `${binDir}${process.platform === "win32" ? ";" : ":"}${out[pathKey] ?? ""}`;
  out.HOME = home;
  out.USERPROFILE = home;
  out.GIT_CONFIG_GLOBAL = join(base, "gitconfig");
  out.GIT_CONFIG_NOSYSTEM = "1";
  out.OLLAMA_HOST = "http://127.0.0.1:1";
  out.ANTHROPIC_API_KEY = "";
  out.OPENAI_API_KEY = "";
  return out;
}

function run(
  cmd: string,
  args: string[],
  cwd: string,
  opts: { input?: string; env?: NodeJS.ProcessEnv } = {},
) {
  const r = spawnSync(cmd, args, {
    cwd,
    env: opts.env ?? env,
    input: opts.input,
    encoding: "utf8",
  });
  const text = `${r.stdout}${r.stderr}`;
  outputs.push(text);
  return { code: r.status ?? -1, out: r.stdout, err: r.stderr, text };
}
const git = (cwd: string, ...args: string[]) => run("git", args, cwd);
const ok = (cwd: string, ...args: string[]) => {
  const r = git(cwd, ...args);
  if (r.code !== 0) throw new Error(`git ${args.join(" ")}: ${r.text}`);
  return r.out.trim();
};
const tool = (cwd: string, args: string[], input?: string) =>
  run(process.execPath, [BIN, "privacy", ...args], cwd, input === undefined ? {} : { input });

/** Writes the machine config at the default location. */
function writeConfig(extra: Record<string, unknown> = {}): void {
  const dir = join(home, ".config", "repo-tools");
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, "privacy.json"),
    JSON.stringify({
      localRemoteVisibility: "public",
      visibilityCommand: [process.execPath, join(base, "vis.mjs"), "{owner}"],
      visibilityCacheFile: join(base, "vis-cache.json"),
      hookCommand: TOOL_NAME,
      maxFileBytes: 4096,
      ...extra,
    }),
  );
}

let n = 0;
/** A bare remote and a clone with one clean commit pushed. */
function makePair(): { remote: string; clone: string } {
  n++;
  const remote = join(base, `remote${n}.git`);
  const clone = join(base, `clone${n}`);
  ok(base, "init", "-q", "--bare", "-b", "main", remote);
  ok(base, "clone", "-q", remote, clone);
  commit(clone, "readme.txt", "hello\n", "init");
  ok(clone, "push", "-q", "origin", "HEAD:main");
  return { remote, clone };
}
function commit(dir: string, file: string, text: string, msg: string): void {
  mkdirSync(join(dir, file, ".."), { recursive: true });
  writeFileSync(join(dir, file), text);
  ok(dir, "add", "--", file);
  ok(dir, "commit", "-q", "-m", msg, "--no-verify");
}
const remoteRef = (remote: string, ref: string) =>
  git(remote, "rev-parse", "--verify", "-q", ref).out.trim();

beforeAll(() => {
  base = makeTempDir("privacy-hooks");
  home = join(base, "home");
  binDir = join(base, "bin");
  mkdirSync(home, { recursive: true });
  mkdirSync(binDir, { recursive: true });
  writeFileSync(
    join(base, "gitconfig"),
    `[user]\n\tname = Test Person\n\temail = test${"@"}users.noreply.github.com\n[init]\n\tdefaultBranch = main\n[core]\n\tautocrlf = false\n`,
  );
  // A name of its own, so a repo-tools that the machine has on PATH cannot stand in for it.
  const shim = join(binDir, TOOL_NAME);
  writeFileSync(
    shim,
    `#!/bin/sh\nexec "${process.execPath.replaceAll("\\", "/")}" "${BIN}" "$@"\n`,
  );
  chmodSync(shim, 0o755);
  writeFileSync(
    join(base, "vis.mjs"),
    'const o = process.argv[2]; if (o === "errco") process.exit(1); console.log(o === "privco" ? "private" : "public");\n',
  );
  env = makeEnv(true);
  writeConfig();
  const r = tool(base, ["hooks", "install"]);
  if (r.code !== 0) throw new Error(r.text);
}, TIMEOUT);

afterAll(() => {
  if (base) rmSync(base, { recursive: true, force: true });
  // The real global config is unchanged.
  expect(realGlobal()).toBe(realBefore);
});

describe("check-push through real git", () => {
  test(
    "existing branch: a finding is refused and the remote ref does not move; a clean push passes",
    () => {
      const { remote, clone } = makePair();
      const before = remoteRef(remote, "main");
      commit(clone, "notes.txt", `see ${USER_PATH}\n`, "add notes");
      const r = git(clone, "push", "origin", "HEAD:main");
      expect(r.code).not.toBe(0);
      expect(r.err).toContain("notes.txt:1: windows-user-path");
      expect(remoteRef(remote, "main")).toBe(before);
      ok(clone, "reset", "-q", "--hard", "origin/main");
      commit(clone, "ok.txt", "fine\n", "clean");
      expect(git(clone, "push", "-q", "origin", "HEAD:main").code).toBe(0);
      expect(remoteRef(remote, "main")).not.toBe(before);
    },
    TIMEOUT,
  );

  test(
    "new branch, a message finding, a path finding, a delete and a tag",
    () => {
      const { remote, clone } = makePair();
      ok(clone, "checkout", "-q", "-b", "feature");
      ok(clone, "commit", "-q", "--allow-empty", "--no-verify", "-m", `mail ${MAIL}`);
      const m = git(clone, "push", "origin", "feature");
      expect(m.code).not.toBe(0);
      expect(m.err).toMatch(/commit [0-9a-f]{12}:1: email/);
      expect(remoteRef(remote, "feature")).toBe("");

      ok(clone, "reset", "-q", "--hard", "origin/main");
      const odd = `${["dump", "someone", "example.net"].join("_").replace("_someone_", `_someone${"@"}`)}.txt`;
      commit(clone, odd, "x\n", "odd path");
      const p = git(clone, "push", "origin", "feature");
      expect(p.code).not.toBe(0);
      expect(p.err).toContain("tracked path #1");
      expect(p.err).not.toContain(odd);

      ok(clone, "reset", "-q", "--hard", "origin/main");
      commit(clone, "b.txt", "fine\n", "clean");
      expect(git(clone, "push", "-q", "origin", "feature").code).toBe(0);
      expect(git(clone, "push", "-q", "origin", "--delete", "feature").code).toBe(0);
      expect(remoteRef(remote, "feature")).toBe("");

      ok(clone, "tag", "-a", "v1", "-m", `release by ${MAIL}`);
      expect(git(clone, "push", "origin", "v1").code).not.toBe(0);
      ok(clone, "tag", "light");
      expect(git(clone, "push", "-q", "origin", "light").code).toBe(0);
    },
    TIMEOUT,
  );

  test(
    "a finding already on the remote does not block a later clean push, a new branch or a merge",
    () => {
      const { clone } = makePair();
      ok(clone, "checkout", "-q", "-b", "side");
      commit(clone, "old.txt", `${USER_PATH}\n`, "old finding");
      // The finding reaches the remote without the guard, as history that predates it.
      expect(git(clone, "-c", "core.hooksPath=no-hooks", "push", "-q", "origin", "side").code).toBe(
        0,
      );
      commit(clone, "c.txt", "clean\n", "clean on top");
      expect(git(clone, "push", "-q", "origin", "side").code).toBe(0);
      ok(clone, "checkout", "-q", "-b", "side2");
      expect(git(clone, "push", "-q", "origin", "side2").code).toBe(0);
      ok(clone, "checkout", "-q", "main");
      commit(clone, "m.txt", "main work\n", "main work");
      ok(clone, "merge", "-q", "--no-edit", "--no-verify", "side");
      expect(git(clone, "push", "-q", "origin", "main").code).toBe(0);
    },
    TIMEOUT,
  );

  test(
    "a linked worktree and an exported GIT_DIR run the hook",
    () => {
      const { remote, clone } = makePair();
      const wt = join(base, `wt${n}`);
      ok(clone, "worktree", "add", "-q", "-b", "wtb", wt);
      commit(wt, "w.txt", `${SECRET}\n`, "secret");
      const r = git(wt, "push", "origin", "wtb");
      expect(r.code).not.toBe(0);
      expect(r.err).toContain("w.txt:1: secret-npm");
      expect(remoteRef(remote, "wtb")).toBe("");

      writeFileSync(join(clone, "g.txt"), `${USER_PATH}\n`);
      ok(clone, "add", "g.txt");
      const exported = run("git", ["commit", "-q", "-m", "x"], base, {
        env: { ...env, GIT_DIR: join(clone, ".git"), GIT_WORK_TREE: clone },
      });
      expect(exported.code).not.toBe(0);
      expect(exported.err).toContain("g.txt:1: windows-user-path");
    },
    TIMEOUT,
  );
});

describe("limits, binaries, URLs, several refs, shallow and empty repositories", () => {
  test(
    "a secret above the file limit, on a long line and inside a binary file is refused",
    () => {
      const { remote, clone } = makePair();
      const before = remoteRef(remote, "main");
      const cases: [string, Buffer][] = [
        ["big.txt", Buffer.from(`${"filler line\n".repeat(400)}${SECRET}\n`)],
        ["long.txt", Buffer.from(`${"x".repeat(200_000)} ${SECRET} ${"y".repeat(1000)}\n`)],
        [
          "blob.bin",
          Buffer.concat([
            Buffer.from([0, 1, 2, 0]),
            Buffer.from(` ${SECRET} `),
            Buffer.from([0, 0]),
          ]),
        ],
      ];
      for (const [file, bytes] of cases) {
        writeFileSync(join(clone, file), bytes);
        ok(clone, "add", "--", file);
        ok(clone, "commit", "-q", "--no-verify", "-m", file);
        const r = git(clone, "push", "origin", "HEAD:main");
        expect(r.code).not.toBe(0);
        expect(r.err).toContain(`${file}:`);
        expect(r.err).toContain("secret-npm");
        expect(remoteRef(remote, "main")).toBe(before);
        ok(clone, "reset", "-q", "--hard", "origin/main");
      }
      // A binary file above the limit is never clean: it is an unscanned finding.
      const big = Buffer.concat([Buffer.from([0]), Buffer.alloc(5000, 65)]);
      writeFileSync(join(clone, "huge.bin"), big);
      ok(clone, "add", "huge.bin");
      ok(clone, "commit", "-q", "--no-verify", "-m", "huge");
      const u = git(clone, "push", "origin", "HEAD:main");
      expect(u.code).not.toBe(0);
      expect(u.err).toContain("huge.bin:0: unscanned");
    },
    TIMEOUT,
  );

  test(
    "the hook judges the push URL (pushurl), not the fetch URL",
    () => {
      const { remote, clone } = makePair();
      ok(clone, "remote", "set-url", "origin", "https://github.com/privco/x.git");
      ok(clone, "remote", "set-url", "--push", "origin", remote);
      commit(clone, "p.txt", `${USER_PATH}\n`, "path");
      // The fetch URL is private (a warning); the push URL is a local path judged public here.
      const r = git(clone, "push", "origin", "HEAD:main");
      expect(r.code).not.toBe(0);
      expect(r.err).toContain("remote visibility public");
    },
    TIMEOUT,
  );

  test(
    "a push of several refs with one bad ref moves no ref",
    () => {
      const { remote, clone } = makePair();
      ok(clone, "checkout", "-q", "-b", "good");
      commit(clone, "g.txt", "fine\n", "good");
      ok(clone, "checkout", "-q", "-b", "bad", "main");
      commit(clone, "b.txt", `${SECRET}\n`, "bad");
      expect(git(clone, "push", "origin", "good", "bad").code).not.toBe(0);
      expect(remoteRef(remote, "good")).toBe("");
      expect(remoteRef(remote, "bad")).toBe("");
    },
    TIMEOUT,
  );

  test(
    "a shallow clone pushes a clean commit; an empty repository commits; an unreadable sha refuses",
    () => {
      const { remote } = makePair();
      const shallow = join(base, `shallow${n}`);
      ok(base, "clone", "-q", "--depth", "1", `file://${remote.replaceAll("\\", "/")}`, shallow);
      commit(shallow, "s.txt", "fine\n", "clean");
      expect(git(shallow, "push", "-q", "origin", "HEAD:main").code).toBe(0);
      commit(shallow, "t.txt", `${SECRET}\n`, "bad");
      expect(git(shallow, "push", "origin", "HEAD:main").code).not.toBe(0);

      const empty = join(base, `empty${n}`);
      ok(base, "init", "-q", empty);
      writeFileSync(join(empty, "a.txt"), "fine\n");
      ok(empty, "add", "a.txt");
      expect(git(empty, "commit", "-q", "-m", "first").code).toBe(0);

      const r = tool(
        empty,
        ["check-push", "origin", remote],
        `refs/heads/main ${"1".repeat(40)} refs/heads/main ${"0".repeat(40)}\n`,
      );
      expect(r.code).toBe(2);
      expect(r.err).toContain("cannot be read");
    },
    TIMEOUT,
  );
});

describe("the hooks chain to the repository's own hook", () => {
  test(
    "the own pre-push runs with the same stdin; a failing own hook fails the push",
    () => {
      const { remote, clone } = makePair();
      const own = join(clone, ".git", "hooks", "pre-push");
      const seen = join(base, `seen${n}.txt`).replaceAll("\\", "/");
      writeFileSync(own, `#!/bin/sh\necho "$1" > "${seen}.args"\ncat > "${seen}"\nexit 0\n`);
      chmodSync(own, 0o755);
      commit(clone, "a.txt", "fine\n", "clean");
      const sha = ok(clone, "rev-parse", "HEAD");
      expect(git(clone, "push", "-q", "origin", "HEAD:main").code).toBe(0);
      expect(readFileSync(seen, "utf8")).toContain(`HEAD ${sha} refs/heads/main`);
      expect(readFileSync(`${seen}.args`, "utf8").trim()).toBe("origin");

      writeFileSync(own, "#!/bin/sh\ncat >/dev/null\nexit 3\n");
      commit(clone, "b.txt", "fine\n", "clean 2");
      const before = remoteRef(remote, "main");
      expect(git(clone, "push", "-q", "origin", "HEAD:main").code).not.toBe(0);
      expect(remoteRef(remote, "main")).toBe(before);
    },
    TIMEOUT,
  );

  test(
    "without repo-tools on PATH the hook refuses with one install line",
    () => {
      const { clone } = makePair();
      writeFileSync(join(clone, "x.txt"), "fine\n");
      ok(clone, "add", "x.txt");
      const r = run("git", ["commit", "-q", "-m", "x"], clone, { env: makeEnv(false) });
      expect(r.code).not.toBe(0);
      expect(r.err).toContain("npm install -g @danielsimonjr/repo-tools");
    },
    TIMEOUT,
  );

  test(
    "a config that exists but does not parse refuses the push with exit 2",
    () => {
      const { clone } = makePair();
      const cfg = join(base, "broken.json");
      writeFileSync(cfg, "{ not json");
      const r = run(process.execPath, [BIN, "privacy", "check-push", "origin", "x"], clone, {
        env: { ...env, REPO_TOOLS_PRIVACY_CONFIG: cfg },
        input: "",
      });
      expect(r.code).toBe(2);
      expect(r.err).toContain("not valid JSON");
    },
    TIMEOUT,
  );
});

describe("policy by visibility (fake provider)", () => {
  test(
    "public blocks, private warns, an error counts as public, a secret blocks on private",
    () => {
      const { clone } = makePair();
      commit(clone, "p.txt", `${USER_PATH}\n`, "path");
      const sha = ok(clone, "rev-parse", "HEAD");
      const line = `refs/heads/main ${sha} refs/heads/main ${"0".repeat(40)}\n`;
      const push = (url: string) => tool(clone, ["check-push", "origin", url], line);
      expect(push("https://github.com/pubco/x.git").code).toBe(1);
      const priv = push("git@github.com:privco/x.git");
      expect(priv.code).toBe(0);
      expect(priv.err).toContain("warning: ");
      expect(push("https://github.com/errco/x.git").code).toBe(1);
      expect(push("https://gitlab.example/privco/x.git").code).toBe(1);
      commit(clone, "s.txt", `${SECRET}\n`, "secret");
      const sha2 = ok(clone, "rev-parse", "HEAD");
      const r = tool(
        clone,
        ["check-push", "origin", "git@github.com:privco/x.git"],
        line.replace(sha, sha2),
      );
      expect(r.code).toBe(1);
      expect(r.err).toContain("secret-npm");
    },
    TIMEOUT,
  );
});

describe("hooks install, uninstall, status, adopt and release", () => {
  test(
    "install refuses a foreign global value; uninstall leaves a foreign value alone",
    () => {
      const cfg = join(base, "gitconfig");
      const saved = readFileSync(cfg, "utf8");
      ok(base, "config", "--global", "core.hooksPath", "/elsewhere/hooks");
      const i = tool(base, ["hooks", "install"]);
      expect(i.code).toBe(1);
      expect(i.err).toContain("already names another folder");
      expect(tool(base, ["hooks", "uninstall"]).code).toBe(1);
      expect(ok(base, "config", "--global", "--get", "core.hooksPath")).toBe("/elsewhere/hooks");
      writeFileSync(cfg, saved);
      expect(tool(base, ["hooks", "status"]).out).toContain("pre-push: current");
    },
    TIMEOUT,
  );

  test(
    "adopt closes the three kinds of local hooksPath; status reports each; release restores",
    () => {
      const root = join(base, "fleet");
      mkdirSync(root);
      const mk = (name: string) => {
        const d = join(root, name);
        ok(base, "init", "-q", d);
        return d;
      };
      mk("plain");
      const own = mk("own");
      ok(own, "config", "core.hooksPath", join(own, ".git", "hooks").replaceAll("\\", "/"));
      const tracked = mk("tracked");
      ok(tracked, "config", "core.hooksPath", ".githooks");
      mkdirSync(join(tracked, ".githooks"));
      const mark = join(base, "tracked-own.txt").replaceAll("\\", "/");
      writeFileSync(join(tracked, ".githooks", "post-commit"), `#!/bin/sh\necho ran > "${mark}"\n`);
      chmodSync(join(tracked, ".githooks", "post-commit"), 0o755);
      const husky = mk("husky");
      ok(husky, "config", "core.hooksPath", ".husky/_");

      const s1 = tool(base, ["hooks", "status", "--root", root]);
      expect(s1.code).toBe(1);
      expect(s1.out).toMatch(/global\s+\S*plain/);
      expect(s1.out).toMatch(/own-hooks-default\s+\S*own/);
      expect(s1.out).toMatch(/UNGUARDED\s+\S*tracked/);
      expect(s1.out).toMatch(/UNGUARDED\s+\S*husky/);

      const dry = tool(base, ["hooks", "adopt", "--root", root, "--dry-run"]);
      expect(dry.out).toContain("would ");
      expect(tool(base, ["hooks", "status", "--root", root]).code).toBe(1);

      expect(tool(base, ["hooks", "adopt", "--root", root]).code).toBe(0);
      expect(tool(base, ["hooks", "adopt", "--root", root]).code).toBe(0);
      const s2 = tool(base, ["hooks", "status", "--root", root]);
      expect(s2.code).toBe(0);
      expect(s2.out).toMatch(/adopted\s+\S*tracked/);
      expect(s2.out).toMatch(/global\s+\S*own/);

      // The privacy hook runs in the adopted repository, and so does its own hook.
      writeFileSync(join(tracked, "bad.txt"), `${USER_PATH}\n`);
      ok(tracked, "add", "bad.txt");
      expect(git(tracked, "commit", "-q", "-m", "x").code).not.toBe(0);
      ok(tracked, "rm", "-q", "--cached", "bad.txt");
      unlinkSync(join(tracked, "bad.txt"));
      writeFileSync(join(tracked, "ok.txt"), "fine\n");
      ok(tracked, "add", "ok.txt");
      expect(git(tracked, "commit", "-q", "-m", "ok").code).toBe(0);
      expect(existsSync(mark)).toBe(true);

      // A hook added to the original folder after the adoption also runs.
      const later = join(base, "later.txt").replaceAll("\\", "/");
      writeFileSync(
        join(tracked, ".githooks", "post-checkout"),
        `#!/bin/sh\necho ran > "${later}"\n`,
      );
      chmodSync(join(tracked, ".githooks", "post-checkout"), 0o755);
      ok(tracked, "checkout", "-q", "-b", "other");
      expect(existsSync(later)).toBe(true);

      // A linked worktree of an adopted repository runs the hook too.
      const wt = join(base, "fleet-wt");
      ok(tracked, "worktree", "add", "-q", "-b", "wtx", wt);
      writeFileSync(join(wt, "bad.txt"), `${USER_PATH}\n`);
      ok(wt, "add", "bad.txt");
      expect(git(wt, "commit", "-q", "-m", "x").code).not.toBe(0);

      // A husky reinstall resets the value: the repository is UNGUARDED again.
      ok(husky, "config", "core.hooksPath", ".husky/_");
      expect(tool(base, ["hooks", "status", "--root", root]).out).toMatch(/UNGUARDED\s+\S*husky/);

      // A local value that points at a foreign shim folder is refused.
      const foreign = mk("foreign");
      ok(foreign, "config", "core.hooksPath", "/somewhere/repo-tools-hooks");
      expect(tool(base, ["hooks", "adopt", "--repo", foreign]).code).toBe(1);

      expect(tool(base, ["hooks", "release", "--repo", tracked]).code).toBe(0);
      expect(ok(tracked, "config", "--local", "core.hooksPath")).toBe(".githooks");
      expect(existsSync(join(tracked, ".git", "repo-tools-hooks"))).toBe(false);
      expect(ok(tracked, "status", "--porcelain", "--untracked-files=all")).not.toContain(
        "repo-tools",
      );
    },
    TIMEOUT,
  );
});

describe("hooks adopt and release: linked worktrees and a repository that fails", () => {
  let n = 0;
  /** A folder for one run, and a repository with one commit in it. */
  const folder = (): string => {
    const dir = join(base, `adopt-run${++n}`);
    mkdirSync(dir);
    return dir;
  };
  const repo = (root: string, name: string): string => {
    const dir = join(root, name);
    ok(base, "init", "-q", dir);
    commit(dir, "readme.txt", "hello\n", "init");
    return dir;
  };
  const worktree = (main: string, root: string, name: string): string => {
    const dir = join(root, name);
    ok(main, "worktree", "add", "-q", "-b", name, dir);
    return dir;
  };
  const hooksPath = (dir: string): string =>
    git(dir, "config", "--local", "--get", "core.hooksPath").out.trim();
  const own = (dir: string): string => join(dir, ".git", "hooks").replaceAll("\\", "/");

  test(
    "a linked worktree shares the config of its repository: one adopt covers both",
    () => {
      const root = folder();
      const main = repo(root, "main");
      ok(main, "config", "core.hooksPath", own(main));
      const wt = worktree(main, root, "wt");
      expect(tool(base, ["hooks", "status", "--root", root]).out).toMatch(
        /own-hooks-default\s+\S*wt/,
      );

      const dry = tool(base, ["hooks", "adopt", "--root", root, "--dry-run"]);
      expect(dry.code).toBe(0);
      expect(dry.out).toMatch(/wt: covered by \S*main/);
      expect(hooksPath(main)).toBe(own(main));

      const a = tool(base, ["hooks", "adopt", "--root", root]);
      expect(a.err).toBe("");
      expect(a.code).toBe(0);
      expect(a.out).toMatch(/wt: covered by \S*main/);
      expect(hooksPath(main)).toBe("");
      expect(hooksPath(wt)).toBe("");
      const s = tool(base, ["hooks", "status", "--root", root]);
      expect(s.code).toBe(0);
      expect(s.out).toMatch(/global\s+\S*wt/);
      expect(s.out).toContain(
        "repositories: 2 (global 2, adopted 0, own-hooks-default 0, UNGUARDED 0)",
      );
      expect(tool(base, ["hooks", "adopt", "--root", root]).code).toBe(0);
    },
    TIMEOUT,
  );

  test(
    "the worktree is covered when it sorts before its repository, and adopt of the worktree alone works",
    () => {
      const root = folder();
      const main = repo(root, "zmain");
      ok(main, "config", "core.hooksPath", ".githooks");
      mkdirSync(join(main, ".githooks"));
      const wt = worktree(main, root, "awt");
      const a = tool(base, ["hooks", "adopt", "--root", root]);
      expect(a.err).toBe("");
      expect(a.code).toBe(0);
      expect(a.out).toMatch(/awt: covered by \S*zmain/);
      expect(ok(main, "config", "--local", "--get", "repo-tools.privacyOriginalHooksPath")).toBe(
        ".githooks",
      );
      expect(tool(base, ["hooks", "status", "--root", root]).code).toBe(0);
      // The hook of the shared shim folder runs in the worktree.
      writeFileSync(join(wt, "bad.txt"), `${USER_PATH}\n`);
      ok(wt, "add", "bad.txt");
      expect(git(wt, "commit", "-q", "-m", "x").code).not.toBe(0);
      ok(wt, "rm", "-q", "--cached", "bad.txt");

      const r = tool(base, ["hooks", "release", "--root", root]);
      expect(r.err).toBe("");
      expect(r.code).toBe(0);
      expect(r.out).toMatch(/awt: covered by \S*zmain/);
      expect(ok(main, "config", "--local", "--get", "core.hooksPath")).toBe(".githooks");

      // The worktree alone: adopt works by the common git directory.
      const alone = tool(base, ["hooks", "adopt", "--repo", wt]);
      expect(alone.err).toBe("");
      expect(alone.code).toBe(0);
      expect(tool(base, ["hooks", "status", "--root", root]).out).toMatch(/adopted\s+\S*zmain/);
    },
    TIMEOUT,
  );

  test(
    "an unset of a key that is absent is success; an unset that fails for another reason is not",
    () => {
      const root = folder();
      const a = repo(root, "a");
      ok(a, "config", "core.hooksPath", own(a));
      const plan = planAdopt(a, TOOL_NAME);
      plan.apply();
      expect(hooksPath(a)).toBe("");
      // The plan was made before the key went away: a second apply finds no key.
      expect(() => plan.apply()).not.toThrow();

      const b = repo(root, "b");
      ok(b, "config", "core.hooksPath", ".githooks");
      mkdirSync(join(b, ".githooks"));
      tool(base, ["hooks", "adopt", "--repo", b]);
      const release = planRelease(b);
      release.apply();
      expect(() => release.apply()).not.toThrow();

      const c = repo(root, "c");
      ok(c, "config", "core.hooksPath", own(c));
      writeFileSync(join(c, ".git", "config.lock"), "");
      expect(() => planAdopt(c, TOOL_NAME).apply()).toThrow(/failed/);
      expect(hooksPath(c)).toBe(own(c));
    },
    TIMEOUT,
  );

  test(
    "one repository that fails does not stop the run: each failure is named at the end, exit 2",
    () => {
      const root = folder();
      const a = repo(root, "a");
      ok(a, "config", "core.hooksPath", own(a));
      const b = repo(root, "b");
      ok(b, "config", "core.hooksPath", ".githooks");
      writeFileSync(join(b, ".git", "config.lock"), "");
      const c = repo(root, "c");
      ok(c, "config", "core.hooksPath", own(c));
      const d = repo(root, "d");
      ok(d, "config", "core.hooksPath", ".githooks");
      writeFileSync(join(d, ".git", "config.lock"), "");

      const r = tool(base, ["hooks", "adopt", "--root", root]);
      expect(r.code).toBe(2);
      // The repositories after the first failure were adopted.
      expect(hooksPath(a)).toBe("");
      expect(hooksPath(c)).toBe("");
      expect(r.err).toMatch(/b: failed: /);
      expect(r.err).toMatch(/d: failed: /);
      const last = r.err.trim().split("\n").at(-1) ?? "";
      expect(last).toMatch(/repositories failed: 2 of 4: \S*b, \S*d/);

      // The status after the run counts each state.
      const s = tool(base, ["hooks", "status", "--root", root]);
      expect(s.code).toBe(1);
      expect(s.out).toContain(
        "repositories: 4 (global 2, adopted 0, own-hooks-default 0, UNGUARDED 2)",
      );

      // The run can be repeated: it finishes when the cause is gone.
      unlinkSync(join(b, ".git", "config.lock"));
      unlinkSync(join(d, ".git", "config.lock"));
      expect(tool(base, ["hooks", "adopt", "--root", root]).code).toBe(0);
      const s2 = tool(base, ["hooks", "status", "--root", root]);
      expect(s2.code).toBe(0);
      expect(s2.out).toContain(
        "repositories: 4 (global 2, adopted 2, own-hooks-default 0, UNGUARDED 0)",
      );
    },
    TIMEOUT,
  );
});

describe("no report holds a matched value", () => {
  test("every output of this suite is free of the fixture values", () => {
    const all = outputs.join("\n");
    for (const v of VALUES) expect(all).not.toContain(v);
  });
});
