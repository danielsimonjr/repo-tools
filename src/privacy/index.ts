/**
 * `repo-tools privacy` (design section 10): the privacy scan of a repository, the three hook
 * checks, and the management of the machine hook folder.
 */
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Io } from "../io-types.ts";
import {
  type ConfigError,
  configFolder,
  configPath,
  loadPrivacyConfig,
  type PrivacyConfig,
} from "./config.ts";
import { gitTry, readRevFile } from "./git.ts";
import {
  groupTargets,
  hookFileStates,
  type Plan,
  planAdopt,
  planRelease,
  type RepoState,
  type RunTarget,
  repoFacts,
  repoState,
  reposBelow,
  samePath,
  writeHooks,
} from "./hooks.ts";
import { applyPolicy, remoteVisibility, type Visibility } from "./policy.ts";
import {
  type Denylist,
  type Finding,
  formatFinding,
  messageOfFile,
  scanCommitMessage,
} from "./rules.ts";
import {
  baselineTips,
  checkFloor,
  collect,
  loadDenylist,
  parsePushLines,
  scanPush,
  scanStaged,
  selfTest,
} from "./scan.ts";

/** The help text of `repo-tools privacy`. */
export const PRIVACY_HELP = `Usage: repo-tools privacy scan [path] [--config=<file>]
       repo-tools privacy check-staged [--config=<file>]
       repo-tools privacy check-msg <file> [--config=<file>]
       repo-tools privacy check-push <remote-name> <remote-url> [--config=<file>]
       repo-tools privacy hooks install [--dir=<folder>] [--force]
       repo-tools privacy hooks status [--root=<folder>]
       repo-tools privacy hooks uninstall
       repo-tools privacy hooks adopt (--repo=<path> | --root=<folder>) [--dry-run]
       repo-tools privacy hooks release --repo=<path>

Find secrets, user paths, e-mail addresses, session URLs, denylisted words and
binaries before they reach a remote. A report line names the file, the line
and the rule. A report line never holds the matched value.

  scan          Scan every tracked file and every commit message (for CI).
  check-staged  Scan the added lines and the new paths of the staged diff.
                In a merge, scan only a line or a path that is new against
                HEAD and against every commit of MERGE_HEAD.
  check-msg     Scan one commit message file.
  check-push    Read the pre-push lines from stdin. Scan only what the push
                adds: the added lines, the new paths and the messages of the
                commits that the remote does not hold. A commit that a public
                baseline repository holds counts as held. Name the remote with
                git config --local --add repo-tools.privacyBaselineRemote <name>
  hooks         Install, show, adopt, release or remove the machine hooks.

  --config=<file>  The config file. Else REPO_TOOLS_PRIVACY_CONFIG, else
                   <home>/.config/repo-tools/privacy.json.
  --dir=<folder>   The hook folder. Default <home>/.config/repo-tools/git-hooks.
  --force          Replace a global core.hooksPath that names another folder.
  --root=<folder>  Every repository directly below this folder.
  --repo=<path>    One repository.
  --dry-run        Print the plan and change nothing.

Policy: a secret always blocks. Another finding blocks when the remote is
public or of unknown visibility, and warns when the remote is private.

Exit codes: 0 when nothing blocks. 1 when a finding blocks, or when status
finds an UNGUARDED repository. 2 on a usage error, a bad config file or a
git failure: a hook then refuses the commit or the push.
`;

interface Args {
  positional: string[];
  flags: Map<string, string | true>;
}

function parseArgs(argv: readonly string[]): Args {
  const positional: string[] = [];
  const flags = new Map<string, string | true>();
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i] ?? "";
    if (!a.startsWith("--")) {
      positional.push(a);
      continue;
    }
    const [name = "", inline] = a.slice(2).split(/=(.*)/s, 2);
    if (["force", "dry-run"].includes(name)) flags.set(name, true);
    else {
      const v = inline ?? argv[++i];
      if (v === undefined) throw new UsageError(`--${name} needs a value`);
      flags.set(name, v);
    }
  }
  return { positional, flags };
}

class UsageError extends Error {}

const KNOWN_FLAGS = new Set(["config", "dir", "force", "root", "repo", "dry-run"]);

const readDisk = (p: string) => readFileSync(p);

/** The baseline tips of a fork. Prints each baseline remote that is not used, with the reason. */
function baseline(cwd: string, config: PrivacyConfig, io: Io): string[] {
  const base = baselineTips(cwd, config);
  for (const s of base.skipped) {
    // The name comes from a config value: print its visible characters only.
    const name = s.name.replace(/[^\x20-\x7e]/g, "?");
    io.stderr(`privacy: the baseline remote '${name}' is not used: ${s.reason}.\n`);
  }
  return base.tips;
}

/** The remote of the current branch for the commit hooks: its upstream remote, else `origin`. */
function commitVisibility(cwd: string, config: PrivacyConfig): Visibility {
  const branch = gitTry(cwd, ["symbolic-ref", "--quiet", "--short", "HEAD"]);
  const remote =
    (branch && gitTry(cwd, ["config", "--get", `branch.${branch}.remote`])) || "origin";
  const url = gitTry(cwd, ["remote", "get-url", remote]);
  return url ? remoteVisibility(url, config) : config.localRemoteVisibility;
}

/** Prints the policy result of a hook check and returns its exit code. */
function report(
  io: Io,
  findings: Finding[],
  deny: Denylist,
  config: PrivacyConfig,
  vis: Visibility,
  what: string,
): number {
  const { block, warn } = applyPolicy(findings, config, vis);
  for (const f of warn) io.stderr(`privacy: warning: ${formatFinding(f, deny)}\n`);
  for (const f of block) io.stderr(`privacy: ${formatFinding(f, deny)}\n`);
  if (block.length === 0) return 0;
  io.stderr(
    `privacy: ${what} refused (${block.length} finding${block.length === 1 ? "" : "s"}, remote visibility ${vis}). Remove each finding, or accept a reviewed one in .privacy-accept.\n`,
  );
  return 1;
}

function runScan(path: string, config: PrivacyConfig, io: Io): number {
  const root = gitTry(path, ["rev-parse", "--show-toplevel"]);
  if (!root) throw new UsageError(`${path} is not inside a git work tree`);
  const broken = selfTest(config);
  if (broken.length > 0) {
    io.stderr(`privacy self-test FAILED: these rules cannot fail: ${broken.join(", ")}\n`);
    return 1;
  }
  io.stdout("privacy self-test: every rule fires on its plant.\n");
  const result = collect(root, config, readDisk);
  checkFloor(result.denylist, config);
  for (const f of result.findings) io.stderr(`privacy: ${formatFinding(f, result.denylist)}\n`);
  for (const { finding, entry } of result.accepted) {
    io.stdout(`privacy: accepted: ${formatFinding(finding, result.denylist)} (${entry.reason})\n`);
  }
  io.stdout(
    `privacy check: ${result.files} tracked files, ${result.commits} commit messages, ` +
      `${result.denylist.size} denylisted hashes, ${result.findings.length} findings, ` +
      `${result.accepted.length} accepted.\n`,
  );
  return result.findings.length > 0 ? 1 : 0;
}

function globalHooksPath(): string | undefined {
  return gitTry(process.cwd(), ["config", "--global", "--get", "core.hooksPath"]) || undefined;
}

function hooksDir(args: Args, config: PrivacyConfig): string {
  const flag = args.flags.get("dir");
  return resolve(
    typeof flag === "string" ? flag : config.hooksDir || join(configFolder(), "git-hooks"),
  );
}

/**
 * Plans and applies one action for each folder of a run. The plan of a folder is made when its turn
 * comes, so it sees what the earlier folders changed. A refused folder gives exit 1. A folder that
 * fails does not stop the run: the run names each failure at the end and gives exit 2.
 */
function printPlans(
  io: Io,
  targets: RunTarget[],
  planOf: (repo: string) => Plan,
  dry: boolean,
): number {
  let code = 0;
  const failed: string[] = [];
  for (const t of targets) {
    if (t.coveredBy) {
      io.stdout(`${t.repo}: covered by ${t.coveredBy}: a linked worktree shares its config\n`);
      continue;
    }
    const p = planOf(t.repo);
    if (p.refused) {
      io.stderr(`privacy hooks: ${p.repo}: refused: ${p.refused}\n`);
      code = Math.max(code, 1);
      continue;
    }
    io.stdout(`${p.repo}: ${p.state}${p.steps.length === 0 ? ": nothing to do" : ""}\n`);
    for (const s of p.steps) io.stdout(`  ${dry ? "would " : ""}${s}\n`);
    if (dry) continue;
    try {
      p.apply();
    } catch (e) {
      io.stderr(`privacy hooks: ${p.repo}: failed: ${(e as Error).message}\n`);
      failed.push(p.repo);
      code = 2;
    }
  }
  if (failed.length > 0) {
    io.stderr(
      `privacy hooks: repositories failed: ${failed.length} of ${targets.length}: ${failed.join(", ")}\n`,
    );
  }
  return code;
}

function runHooks(args: Args, config: PrivacyConfig, io: Io): number {
  const action = args.positional[1];
  const dir = hooksDir(args, config);
  const current = globalHooksPath();
  const root = args.flags.get("root");
  const repo = args.flags.get("repo");
  const targets = () => {
    if (typeof repo === "string") return [resolve(repo)];
    if (typeof root === "string") return reposBelow(resolve(root));
    throw new UsageError("give --repo=<path> or --root=<folder>");
  };
  switch (action) {
    case "install": {
      if (current && !samePath(current, dir) && !args.flags.has("force")) {
        io.stderr(
          `privacy hooks: the global core.hooksPath already names another folder (${current}). Nothing changed. Run 'repo-tools privacy hooks install --force' to replace it.\n`,
        );
        return 1;
      }
      writeHooks(dir, config.hookCommand, "global");
      if (
        gitTry(process.cwd(), [
          "config",
          "--global",
          "core.hooksPath",
          dir.replaceAll("\\", "/"),
        ]) === undefined
      ) {
        io.stderr("privacy hooks: git config --global failed\n");
        return 2;
      }
      io.stdout(`privacy hooks: installed in ${dir}; the global core.hooksPath names it.\n`);
      return 0;
    }
    case "uninstall": {
      if (!current) {
        io.stdout("privacy hooks: no global core.hooksPath is set. Nothing changed.\n");
        return 0;
      }
      if (!samePath(current, dir)) {
        io.stderr(
          `privacy hooks: the global core.hooksPath names another folder (${current}). Nothing changed.\n`,
        );
        return 1;
      }
      gitTry(process.cwd(), ["config", "--global", "--unset", "core.hooksPath"]);
      io.stdout("privacy hooks: the global core.hooksPath is unset. The hook files stay.\n");
      return 0;
    }
    case "status": {
      io.stdout(`global core.hooksPath: ${current ?? "(unset)"}\n`);
      const managed = current !== undefined && samePath(current, dir);
      io.stdout(`managed folder: ${dir}${managed ? "" : " (NOT the global value)"}\n`);
      for (const [name, state] of Object.entries(
        hookFileStates(dir, config.hookCommand, "global"),
      )) {
        io.stdout(`  ${name}: ${state}\n`);
      }
      let code = 0;
      if (typeof root === "string") {
        const counts: Record<RepoState, number> = {
          global: 0,
          adopted: 0,
          "own-hooks-default": 0,
          UNGUARDED: 0,
        };
        for (const r of reposBelow(resolve(root))) {
          const facts = repoFacts(r);
          if (!facts) continue;
          let state = repoState(facts);
          if (state === "global" && !managed) state = "UNGUARDED";
          if (state === "UNGUARDED") code = 1;
          counts[state]++;
          io.stdout(
            `${state.padEnd(18)} ${r}${facts.local ? ` (local core.hooksPath ${facts.local})` : ""}\n`,
          );
        }
        const total = Object.values(counts).reduce((a, b) => a + b, 0);
        const parts = Object.entries(counts).map(([name, n]) => `${name} ${n}`);
        io.stdout(`repositories: ${total} (${parts.join(", ")})\n`);
      }
      return code;
    }
    case "adopt":
      return printPlans(
        io,
        groupTargets(targets()),
        (t) => planAdopt(t, config.hookCommand),
        args.flags.has("dry-run"),
      );
    case "release":
      return printPlans(io, groupTargets(targets()), planRelease, args.flags.has("dry-run"));
    default:
      throw new UsageError(`unknown hooks action '${action ?? ""}'`);
  }
}

/** Runs `repo-tools privacy`. `stdin` returns the standard input text (for `check-push`). */
export async function run(
  argv: string[],
  io: Io,
  stdin: () => string = () => readFileSync(0, "utf8"),
): Promise<number> {
  let args: Args;
  try {
    args = parseArgs(argv);
    for (const k of args.flags.keys())
      if (!KNOWN_FLAGS.has(k)) throw new UsageError(`unknown flag --${k}`);
  } catch (e) {
    io.stderr(`repo-tools privacy: ${(e as Error).message}\n`);
    return 2;
  }
  const sub = args.positional[0];
  const flag = args.flags.get("config");
  let config: PrivacyConfig;
  try {
    config = loadPrivacyConfig(configPath(typeof flag === "string" ? flag : undefined)).config;
  } catch (e) {
    io.stderr(`privacy: ${(e as ConfigError).message}. The ${sub ?? "command"} is refused.\n`);
    return 2;
  }
  try {
    const cwd = process.cwd();
    switch (sub) {
      case "scan":
        return runScan(resolve(args.positional[1] ?? "."), config, io);
      case "check-staged": {
        const { findings, deny } = scanStaged(cwd, config, readDisk, () =>
          baseline(cwd, config, io),
        );
        return report(io, findings, deny, config, commitVisibility(cwd, config), "commit");
      }
      case "check-msg": {
        const file = args.positional[1];
        if (!file) throw new UsageError("check-msg needs the message file");
        const deny = loadDenylist(config, (p) => readRevFile(cwd, `:${p}`), readDisk);
        const findings = scanCommitMessage(
          "new",
          messageOfFile(readFileSync(file, "utf8")),
          deny,
          config.rules,
        );
        return report(io, findings, deny, config, commitVisibility(cwd, config), "commit");
      }
      case "check-push": {
        const [, remote, url] = args.positional;
        if (!remote || !url) throw new UsageError("check-push needs <remote-name> <remote-url>");
        const refs = parsePushLines(stdin());
        const tips = baseline(cwd, config, io);
        const { findings, deny } = scanPush(cwd, remote, refs, config, readDisk, tips);
        if (findings.length === 0) return 0;
        return report(io, findings, deny, config, remoteVisibility(url, config), "push");
      }
      case "hooks":
        return runHooks(args, config, io);
      default:
        throw new UsageError(
          `unknown privacy command '${sub ?? ""}'. Run 'repo-tools privacy --help'.`,
        );
    }
  } catch (e) {
    io.stderr(`privacy: ${(e as Error).message}\n`);
    return 2;
  }
}
