/**
 * The hook files of the privacy guard (design section 10.6).
 *
 * `install` writes one hook file for each git hook name into a machine folder and sets the
 * global `core.hooksPath` to it. Three hooks run the privacy command first. Every hook then runs
 * the repository's own hook of the same name, so the global value does not turn those hooks off.
 *
 * `adopt` closes the gap of a repository that sets a local `core.hooksPath`. It writes the same
 * hook files into an untracked folder inside the git common dir and points the local value at
 * it. The hooks then chain to the original folder.
 */
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { gitExit, gitTry } from "./git.ts";

/** The version line of a managed hook file. A file with another line is not current. */
export const HOOK_MARK = "# repo-tools privacy hook v1 (managed file: do not edit)";

/** The hooks that run a privacy command, with the command line of each. */
const PRIVACY_HOOKS: Record<string, string> = {
  "pre-commit": "privacy check-staged",
  "commit-msg": 'privacy check-msg "$1"',
  "pre-push": 'privacy check-push "$1" "$2"',
};

/** Every hook name that git runs. A managed folder holds a pass-through file for each one. */
export const HOOK_NAMES = [
  "applypatch-msg",
  "pre-applypatch",
  "post-applypatch",
  "pre-commit",
  "pre-merge-commit",
  "prepare-commit-msg",
  "commit-msg",
  "post-commit",
  "pre-rebase",
  "post-checkout",
  "post-merge",
  "pre-push",
  "pre-receive",
  "update",
  "proc-receive",
  "post-receive",
  "post-update",
  "reference-transaction",
  "push-to-checkout",
  "pre-auto-gc",
  "post-rewrite",
  "sendemail-validate",
  "fsmonitor-watchman",
  "p4-changelist",
  "p4-prepare-changelist",
  "p4-post-changelist",
  "p4-pre-submit",
  "post-index-change",
] as const;

/**
 * The hooks that the global folder leaves out. Git runs them on every ref update or index write,
 * so a pass-through costs a shell start each time on every repository of the machine. A
 * repository that needs one of them keeps it through `adopt` or its own local value.
 */
export const GLOBAL_SKIP: readonly string[] = ["reference-transaction", "post-index-change"];

/** The local git config key that records the original local `core.hooksPath` of an adopted repository. */
export const ORIGINAL_KEY = "repo-tools.privacyOriginalHooksPath";

/** The name of the shim folder inside the git common dir. */
export const SHIM_DIR = "repo-tools-hooks";

/** The marker file of a shim folder. */
const SHIM_MARKER = ".repo-tools-privacy";

/** Where a hook chains to. */
export type ChainMode = "global" | "shim";

/** Quotes one word for POSIX sh. */
function shQuote(s: string): string {
  return `'${s.replaceAll("'", "'\\''")}'`;
}

/**
 * Returns the text of one hook file. `global` chains to `<git-common-dir>/hooks/<name>`; `shim`
 * chains to `<original>/<name>`, where `<original>` is the recorded local value, resolved
 * against the work tree as git resolves it.
 */
export function hookText(name: string, command: string, mode: ChainMode): string {
  const run = PRIVACY_HOOKS[name];
  const chainDir =
    mode === "global"
      ? 'dir="$(git rev-parse --path-format=absolute --git-common-dir)/hooks"'
      : [
          `dir="$(git config --get ${ORIGINAL_KEY})"`,
          'case "$dir" in',
          "  '') ;;",
          "  /*|[A-Za-z]:*) ;;",
          '  *) top="$(git rev-parse --show-toplevel 2>/dev/null)"; [ -n "$top" ] && dir="$top/$dir" ;;',
          "esac",
        ].join("\n");
  const lines = ["#!/bin/sh", HOOK_MARK, `hook=${name}`, chainDir, 'own="$dir/$hook"'];
  if (run) {
    lines.push(
      `cmd=${shQuote(command)}`,
      'if ! command -v "$cmd" >/dev/null 2>&1; then',
      '  echo "privacy: $cmd is not on PATH, so this $hook hook refuses. Install it: npm install -g @danielsimonjr/repo-tools" >&2',
      "  exit 1",
      "fi",
    );
    if (name === "pre-push") {
      lines.push(
        'input="$(mktemp)" || exit 1',
        "trap 'rm -f \"$input\"' EXIT",
        'cat > "$input"',
        `"$cmd" ${run} < "$input" || exit $?`,
        'if [ -n "$dir" ] && [ -f "$own" ] && [ -x "$own" ]; then "$own" "$@" < "$input" || exit $?; fi',
        "exit 0",
      );
    } else {
      lines.push(
        `"$cmd" ${run} || exit $?`,
        'if [ -n "$dir" ] && [ -f "$own" ] && [ -x "$own" ]; then exec "$own" "$@"; fi',
        "exit 0",
      );
    }
  } else {
    lines.push(
      'if [ -n "$dir" ] && [ -f "$own" ] && [ -x "$own" ]; then exec "$own" "$@"; fi',
      "exit 0",
    );
  }
  return `${lines.join("\n")}\n`;
}

/** Writes the managed hook files into `dir`. */
export function writeHooks(dir: string, command: string, mode: ChainMode): void {
  mkdirSync(dir, { recursive: true });
  for (const name of HOOK_NAMES) {
    if (mode === "global" && GLOBAL_SKIP.includes(name)) continue;
    const file = join(dir, name);
    writeFileSync(file, hookText(name, command, mode));
    chmodSync(file, 0o755);
  }
}

/** Removes the managed hook files from `dir` by name, then the folder when it is empty. */
export function removeHooks(dir: string): void {
  for (const name of [...HOOK_NAMES, SHIM_MARKER]) {
    const file = join(dir, name);
    if (existsSync(file)) unlinkSync(file);
  }
  if (existsSync(dir) && readdirSync(dir).length === 0) rmdirSync(dir);
}

/** The state of each managed file in `dir`: current, outdated or missing. */
export function hookFileStates(
  dir: string,
  command: string,
  mode: ChainMode,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const name of Object.keys(PRIVACY_HOOKS)) {
    const file = join(dir, name);
    if (!existsSync(file)) out[name] = "missing";
    else
      out[name] =
        readFileSync(file, "utf8") === hookText(name, command, mode) ? "current" : "outdated";
  }
  return out;
}

/** Normalises a path for comparison: absolute, forward slashes, lower case on Windows. */
export function samePath(a: string, b: string): boolean {
  const n = (p: string) => {
    let r = resolve(p);
    try {
      // The real path: macOS links /var to /private/var, and Windows has short 8.3 names.
      r = realpathSync.native(r);
    } catch {
      // A path that does not exist compares by its resolved text.
    }
    const s = r.replaceAll("\\", "/").replace(/\/+$/, "");
    return process.platform === "win32" ? s.toLowerCase() : s;
  };
  return n(a) === n(b);
}

/** The guard state of one repository. */
export type RepoState = "global" | "adopted" | "own-hooks-default" | "UNGUARDED";

/** Facts about one repository for `status`, `adopt` and `release`. */
export interface RepoFacts {
  /** The absolute git common dir. */
  commonDir: string;
  /** The work tree root, or undefined in a bare repository. */
  top?: string;
  /** The local `core.hooksPath`, or undefined. */
  local?: string;
  /** The recorded original value, or undefined. */
  original?: string;
}

/** Reads the facts of the repository at `repo`. Returns undefined when it is not a repository. */
export function repoFacts(repo: string): RepoFacts | undefined {
  const commonDir = gitTry(repo, ["rev-parse", "--path-format=absolute", "--git-common-dir"]);
  if (!commonDir) return undefined;
  const top = gitTry(repo, ["rev-parse", "--show-toplevel"]) || undefined;
  const local = gitTry(repo, ["config", "--local", "--get", "core.hooksPath"]) || undefined;
  const original = gitTry(repo, ["config", "--local", "--get", ORIGINAL_KEY]) || undefined;
  return {
    commonDir,
    ...(top ? { top } : {}),
    ...(local ? { local } : {}),
    ...(original ? { original } : {}),
  };
}

/** Resolves a hooks path value as git does: relative to the work tree root. */
export function resolveHooksPath(value: string, facts: RepoFacts): string {
  const v = value.replace(/^~(?=[\\/])/, process.env.HOME || process.env.USERPROFILE || "~");
  return isAbsolute(v) || /^[A-Za-z]:/.test(v) ? v : join(facts.top ?? facts.commonDir, v);
}

/** The shim folder of a repository. */
export function shimDir(facts: RepoFacts): string {
  return join(facts.commonDir, SHIM_DIR);
}

/** Classifies one repository. */
export function repoState(facts: RepoFacts): RepoState {
  if (facts.local === undefined) return "global";
  const target = resolveHooksPath(facts.local, facts);
  if (samePath(target, shimDir(facts)) && existsSync(join(shimDir(facts), SHIM_MARKER)))
    return "adopted";
  if (samePath(target, join(facts.commonDir, "hooks"))) return "own-hooks-default";
  return "UNGUARDED";
}

/** One step of an `adopt` or `release` plan. */
export interface Plan {
  repo: string;
  state: RepoState;
  steps: string[];
  /** Set when the repository is refused. */
  refused?: string;
  apply: () => void;
}

const runGit = (repo: string, args: string[]) => {
  if (gitTry(repo, args) === undefined) {
    throw new Error(`git ${args.join(" ")} failed in ${repo}`);
  }
};

/**
 * Unsets a local key. A key that is absent counts as success: a plan can be older than the config,
 * and an earlier step of the run can have removed the key. Git exits with 5 for an absent key and
 * also when several lines match, so the key is read again to tell the two cases apart.
 */
function unsetLocal(repo: string, key: string): void {
  const code = gitExit(repo, ["config", "--local", "--unset", key]);
  if (code === 0) return;
  if (code === 5 && gitExit(repo, ["config", "--local", "--get-all", key]) === 1) return;
  throw new Error(`git config --local --unset ${key} failed in ${repo}`);
}

/** Plans the adoption of one repository. The plan is idempotent. */
export function planAdopt(repo: string, command: string): Plan {
  const facts = repoFacts(repo);
  const none = () => undefined;
  if (!facts)
    return { repo, state: "UNGUARDED", steps: [], refused: "not a git repository", apply: none };
  const state = repoState(facts);
  const shim = shimDir(facts);
  if (state === "global" || state === "adopted") {
    const steps = state === "adopted" ? [`refresh the hook files in ${shim}`] : [];
    return {
      repo,
      state,
      steps,
      apply: () => {
        if (state === "adopted") {
          writeHooks(shim, command, "shim");
        }
      },
    };
  }
  const local = facts.local ?? "";
  const target = resolveHooksPath(local, facts);
  if (/[\\/]repo-tools-hooks[\\/]?$/.test(target.replaceAll("\\", "/"))) {
    return {
      repo,
      state,
      steps: [],
      refused: "the local core.hooksPath points at a shim folder that this repository does not own",
      apply: none,
    };
  }
  if (state === "own-hooks-default") {
    return {
      repo,
      state,
      steps: [
        `record the local core.hooksPath in ${ORIGINAL_KEY}`,
        "unset the local core.hooksPath",
      ],
      apply: () => {
        runGit(repo, ["config", "--local", ORIGINAL_KEY, local]);
        unsetLocal(repo, "core.hooksPath");
      },
    };
  }
  return {
    repo,
    state,
    steps: [
      `write the hook files to ${shim}`,
      `record the local core.hooksPath in ${ORIGINAL_KEY}`,
      `set the local core.hooksPath to ${shim}`,
    ],
    apply: () => {
      writeHooks(shim, command, "shim");
      writeFileSync(join(shim, SHIM_MARKER), "repo-tools privacy shim folder\n");
      runGit(repo, ["config", "--local", ORIGINAL_KEY, local]);
      runGit(repo, ["config", "--local", "core.hooksPath", shim.replaceAll("\\", "/")]);
    },
  };
}

/** Plans the release of one repository: restore the recorded value and remove the shim files. */
export function planRelease(repo: string): Plan {
  const facts = repoFacts(repo);
  const none = () => undefined;
  if (!facts)
    return { repo, state: "UNGUARDED", steps: [], refused: "not a git repository", apply: none };
  const state = repoState(facts);
  if (facts.original === undefined) {
    return { repo, state, steps: [], refused: "the repository is not adopted", apply: none };
  }
  const original = facts.original;
  const shim = shimDir(facts);
  return {
    repo,
    state,
    steps: [
      `set the local core.hooksPath back to the recorded value`,
      `remove ${ORIGINAL_KEY}`,
      `remove the hook files of ${shim}`,
    ],
    apply: () => {
      // Restore only when the local value is still ours (or unset by an adoption of kind a).
      if (state === "adopted" || state === "global") {
        runGit(repo, ["config", "--local", "core.hooksPath", original]);
      }
      unsetLocal(repo, ORIGINAL_KEY);
      removeHooks(shim);
    },
  };
}

/** One folder of a run: it has its own plan, or a folder of the same repository covers it. */
export interface RunTarget {
  repo: string;
  /** The folder that holds the shared config of this folder, when it is not this folder. */
  coveredBy?: string;
}

/**
 * Groups the folders of a run by git common directory. A linked worktree reads and writes the local
 * config of its repository, so the folders of one group have one config. One folder of the group
 * gets the plan and the others are covered by it. The main work tree is the folder that gets the
 * plan when the run lists it, else the first folder of the group.
 */
export function groupTargets(repos: readonly string[]): RunTarget[] {
  const facts = repos.map((repo) => ({ repo, facts: repoFacts(repo) }));
  const owners: { commonDir: string; repo: string; main: boolean }[] = [];
  for (const { repo, facts: f } of facts) {
    if (!f) continue;
    const main = f.top !== undefined && samePath(join(f.top, ".git"), f.commonDir);
    const owner = owners.find((o) => samePath(o.commonDir, f.commonDir));
    if (!owner) owners.push({ commonDir: f.commonDir, repo, main });
    else if (main && !owner.main) Object.assign(owner, { repo, main });
  }
  return facts.map(({ repo, facts: f }) => {
    const owner = f && owners.find((o) => samePath(o.commonDir, f.commonDir));
    return owner && owner.repo !== repo ? { repo, coveredBy: owner.repo } : { repo };
  });
}

/** Returns the repositories directly below `root` (a folder with a `.git` entry). */
export function reposBelow(root: string): string[] {
  return readdirSync(root, { withFileTypes: true })
    .filter((e) => e.isDirectory() && existsSync(join(root, e.name, ".git")))
    .map((e) => join(root, e.name))
    .sort();
}
