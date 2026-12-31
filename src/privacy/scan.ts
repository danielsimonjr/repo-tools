/**
 * The scans of the privacy command: the whole tree (`scan`), the staged diff (`check-staged`),
 * one message file (`check-msg`) and the commits of a push (`check-push`).
 */
import {
  type AcceptedFinding,
  applyAccepted,
  type PathAccept,
  parseAccepted,
  parsePathAccept,
  pathAccepts,
} from "./accept.ts";
import type { PrivacyConfig } from "./config.ts";
import { batchObjects, git, gitTry, readObjects, readRevFile } from "./git.ts";
import { classifyRemote, githubVisibility, type Visibility } from "./policy.ts";
import {
  assertDenylistFloor,
  type Denylist,
  decodeForScan,
  type Finding,
  formatFinding,
  hashToken,
  parseDenylist,
  type Rule,
  scanCommitMessage,
  scanLines,
  scanText,
  scanTrackedFile,
} from "./rules.ts";

/** True for an absolute path on any platform. */
function isAbsolutePath(p: string): boolean {
  return /^(?:[a-z]:)?[\\/]/i.test(p);
}

/** Reads one repository file for the config: the index (`:`) or a commit (`<sha>:`). */
type RepoReader = (path: string) => Buffer | undefined;

/** Loads the denylist: relative paths from the repository, absolute paths from the disk. */
export function loadDenylist(
  config: PrivacyConfig,
  read: RepoReader,
  readDisk: (path: string) => Buffer,
): Denylist {
  const deny: Denylist = new Map();
  for (const file of config.denylistFiles) {
    const absolute = /^(?:[a-z]:)?[\\/]/i.test(file);
    const bytes = absolute ? readDisk(file) : read(file);
    if (!bytes) throw new Error(`privacy: the denylist ${file} is not tracked`);
    parseDenylist(bytes.toString("utf8"), deny);
  }
  return deny;
}

/** Reads the path accept-list through `read`. No file means no entry. */
export function loadPathAccept(config: PrivacyConfig, read: RepoReader): PathAccept[] {
  if (!config.acceptFile) return [];
  const bytes = read(config.acceptFile);
  return bytes ? parsePathAccept(bytes.toString("utf8")) : [];
}

/** The result of one whole-tree run. */
export interface CheckResult {
  findings: Finding[];
  /** The commit-message findings that the accept-list took out of `findings`. */
  accepted: AcceptedFinding[];
  files: number;
  commits: number;
  denylist: Denylist;
}

/**
 * Scans the repository at `root`: every blob in the git index (the content that is or will be
 * committed, symlink targets included) and the message of every commit reachable from HEAD.
 * The accept-lists and the denylist are read from the index, so the scan uses committed content.
 */
export function collect(
  root: string,
  config: PrivacyConfig,
  readDisk: (path: string) => Buffer,
): CheckResult {
  const findings: Finding[] = [];
  const entries = git(root, ["ls-files", "-s", "-z"])
    .toString("utf8")
    .split("\0")
    .filter(Boolean)
    .map((line) => {
      const tab = line.indexOf("\t");
      const [, id] = line.slice(0, tab).split(" ");
      return { id: id ?? "", file: line.slice(tab + 1) };
    });
  const blobs = readObjects(
    root,
    entries.map((e) => e.id),
  );
  const fromIndex: RepoReader = (path) => {
    const entry = entries.find((e) => e.file === path);
    return entry && blobs.get(entry.id);
  };
  const deny = loadDenylist(config, fromIndex, readDisk);
  // No accept-list means no exemption: the check fails closed.
  const acceptedBlob = config.acceptedHistoryFile
    ? fromIndex(config.acceptedHistoryFile)
    : undefined;
  const accepted = acceptedBlob ? parseAccepted(acceptedBlob.toString("utf8")) : [];
  const pathAccept = loadPathAccept(config, fromIndex);

  entries.forEach(({ id, file }, index) => {
    const bytes = blobs.get(id) ?? Buffer.alloc(0);
    // The path itself can hold a private value. Then no report line may print the path.
    const inPath = scanCommitMessage("", file, deny, config.rules).map((f) => ({
      ...f,
      file,
      line: 0,
    }));
    const { text, binary } = decodeForScan(bytes);
    const inText = scanText(file, text, deny, config.rules).map((f) =>
      binary ? { ...f, line: 0 } : f,
    );
    const all = [
      ...scanTrackedFile(file, bytes.length, config.maxFileBytes),
      ...inPath,
      ...inText,
    ].filter((f) => !pathAccepts(pathAccept, file, f.rule));
    findings.push(...(inPath.length > 0 ? all.map((f) => ({ ...f, pathId: index + 1 })) : all));
  });

  let commits = 0;
  const history: Finding[] = [];
  if (gitTry(root, ["rev-parse", "--verify", "-q", "HEAD"]) !== undefined) {
    const ids = git(root, ["rev-list", "HEAD"]).toString("utf8").split("\n").filter(Boolean);
    const objects = readObjects(root, ids);
    for (const id of ids) {
      const body = (objects.get(id) ?? Buffer.alloc(0)).toString("utf8");
      const split = body.indexOf("\n\n");
      const message = split === -1 ? "" : body.slice(split + 2);
      commits++;
      history.push(
        ...scanCommitMessage(id, message, deny, config.rules).map((f) => ({ ...f, sha: id })),
      );
    }
    const expected = Number(git(root, ["rev-list", "--count", "HEAD"]).toString("utf8").trim());
    if (commits !== expected) throw new Error(`privacy: scanned ${commits} of ${expected} commits`);
  }
  const applied = applyAccepted(history, accepted, config.acceptedHistoryFile);
  findings.push(...applied.findings);
  return { findings, accepted: applied.accepted, files: entries.length, commits, denylist: deny };
}

/** Feeds one planted finding per rule into the checker. Returns the rules that did NOT fire. */
export function selfTest(config: PrivacyConfig): Rule[] {
  const word = "plantedtoken";
  const deny: Denylist = new Map([[hashToken(word), "person"]]);
  const r = config.rules;
  const plants: [Rule, () => Finding[]][] = [
    ["windows-user-path", () => scanText("x.md", `C:${"\\"}Users${"\\"}u${"\\"}x`, deny, r)],
    ["posix-home-path", () => scanText("x.md", ` /${"home"}/u/x`, deny, r)],
    ["email", () => scanText("x.md", `u${"@"}example.net`, deny, r)],
    ["session-url", () => scanCommitMessage("0", `claude.ai/code/${"session"}_x`, deny, r)],
    ["denylist", () => scanText("README.md", `by ${word}`, deny, r)],
    ["secret-aws-key-id", () => scanText("x.md", `${"AKIA"}${"Q".repeat(16)}`, deny, r)],
    ["binary", () => scanTrackedFile("x.exe", 1, config.maxFileBytes)],
    [
      "accepted-stale",
      () =>
        applyAccepted(
          [],
          [{ sha: "0".repeat(40), kind: "email", line: 1, reason: "plant", entryLine: 1 }],
          "x",
        ).findings,
    ],
  ];
  return plants.filter(([rule, run]) => !run().some((f) => f.rule === rule)).map(([n]) => n);
}

/** Checks the denylist floor of the config. */
export function checkFloor(deny: Denylist, config: PrivacyConfig): void {
  if (config.denylistFloor > 0) assertDenylistFloor(deny, config.denylistFloor);
}

/** One file of a diff: its new path, whether the path is new, and the added lines. */
export interface DiffFile {
  /** The new blob id (from `--full-index`), when the diff names one. */
  blob?: string;
  /** True when git printed "Binary files ... differ" instead of lines. */
  binary?: boolean;
  path: string;
  newPath: boolean;
  lines: string[];
  lineNumbers: number[];
}

/** Undoes git's C-style quoting of a path. */
function unquote(path: string): string {
  if (!path.startsWith('"')) return path;
  const body = path.slice(1, -1);
  const bytes: number[] = [];
  for (let i = 0; i < body.length; i++) {
    const c = body[i] ?? "";
    if (c !== "\\") {
      bytes.push(...Buffer.from(c, "utf8"));
      continue;
    }
    const n = body[++i] ?? "";
    if (/[0-7]/.test(n)) {
      bytes.push(Number.parseInt(body.slice(i, i + 3), 8));
      i += 2;
    } else
      bytes.push(
        (
          { n: 10, t: 9, r: 13, '"': 34, "\\": 92, a: 7, b: 8, f: 12, v: 11 } as Record<
            string,
            number
          >
        )[n] ?? n.charCodeAt(0),
      );
  }
  return Buffer.from(bytes).toString("utf8");
}

/**
 * Parses unified or combined (`--cc`) diff text with zero context. A combined line counts as
 * added only when it is new against every parent, so content of a merged branch is not read
 * again.
 */
export function parseDiff(text: string): DiffFile[] {
  const files: DiffFile[] = [];
  let cur: DiffFile | undefined;
  let parents = 1;
  let next = 0;
  let inHunk = false;
  for (const line of text.split("\n")) {
    if (/^diff --(?:git|cc|combined) /.test(line)) {
      parents = line.startsWith("diff --git ") ? 1 : 2;
      inHunk = false;
      cur = { path: headerPath(line), newPath: false, lines: [], lineNumbers: [] };
      files.push(cur);
    } else if (!cur) {
      // Text before the first file: the commit message part of a log chunk.
    } else if (line.startsWith("@@")) {
      inHunk = true;
      const at = /^(@+) /.exec(line)?.[1]?.length ?? 2;
      parents = Math.max(1, at - 1);
      next = Number(/ \+(\d+)/.exec(line)?.[1] ?? 0);
    } else if (!inHunk) {
      if (line.startsWith("new file mode") && parents === 1) cur.newPath = true;
      else if (line.startsWith("index ")) {
        const id = /\.\.([0-9a-f]+)/.exec(line)?.[1];
        if (id && !/^0+$/.test(id)) cur.blob = id;
      } else if (line.startsWith("Binary files ")) cur.binary = true;
      else if (line.startsWith("rename to ")) {
        cur.path = unquote(line.slice(10));
        cur.newPath = true;
      } else if (line.startsWith("+++ ") && line !== "+++ /dev/null") {
        // git puts a tab after a path that holds a space.
        cur.path = unquote(line.slice(4).replace(/\t$/, "")).replace(/^b\//, "");
      }
    } else {
      const prefix = line.slice(0, parents);
      if (prefix.length < parents || prefix.includes("-") || line.startsWith("\\")) continue;
      if (!prefix.includes(" ")) {
        cur.lines.push(line.slice(parents));
        cur.lineNumbers.push(next);
      }
      next++;
    }
  }
  return files.filter((f) => f.path !== "");
}

/** The new path of a `diff --git a/X b/X` header when both halves are equal and unquoted. */
function headerPath(line: string): string {
  const s = line.replace(/^diff --(?:git|cc|combined) /, "");
  if (!line.startsWith("diff --git ")) return s.startsWith('"') ? unquote(s) : s;
  const n = (s.length - 5) / 2;
  if (!Number.isInteger(n) || n < 1) return "";
  const a = s.slice(2, 2 + n);
  return s === `a/${a} b/${a}` ? a : "";
}

/** Scans the files of a diff: the added lines, and each new path. */
export function scanDiff(
  files: readonly DiffFile[],
  deny: Denylist,
  config: PrivacyConfig,
  accept: readonly PathAccept[],
  blobs: ReadonlyMap<string, Buffer> = new Map(),
): Finding[] {
  const out: Finding[] = [];
  for (const f of files) {
    const found: Finding[] = [];
    if (f.newPath) {
      found.push(
        ...scanCommitMessage("", f.path, deny, config.rules).map((x) => ({
          ...x,
          file: f.path,
          line: 0,
          pathId: 1,
        })),
      );
      if (/\.exe$/i.test(f.path))
        found.push({
          file: f.path,
          line: 0,
          rule: "binary",
          ...(found.length > 0 ? { pathId: 1 } : {}),
        });
    }
    if (f.lines.length > 0) {
      const hidePath = found.length > 0;
      found.push(
        ...scanLines(f.path, f.lines.join("\n"), deny, config.rules, true, f.lineNumbers).map(
          (x) => (hidePath ? { ...x, pathId: 1 } : x),
        ),
      );
    }
    if (f.binary && f.blob) {
      const hidePath = found.length > 0;
      const bytes = blobs.get(f.blob);
      const inBlob: Finding[] =
        bytes === undefined || bytes.length > config.maxFileBytes
          ? [{ file: f.path, line: 0, rule: "unscanned" }]
          : scanLines(f.path, decodeForScan(bytes).text, deny, config.rules, true).map((x) => ({
              ...x,
              line: 0,
            }));
      found.push(...inBlob.map((x) => (hidePath ? { ...x, pathId: 1 } : x)));
    }
    out.push(...found.filter((x) => !pathAccepts(accept, f.path, x.rule)));
  }
  return out;
}

/** The diff flags of every hook scan: no context, no colour, no external diff or text filter. */
const DIFF_FLAGS = [
  "--no-color",
  "--no-ext-diff",
  "--no-textconv",
  "--full-index",
  "-U0",
  // The parser reads the `a/` and `b/` prefixes. A git config can turn them off or change them.
  "--src-prefix=a/",
  "--dst-prefix=b/",
];

/** Reads the blobs of the binary files of a diff with one cat-file call. */
function binaryBlobs(cwd: string, files: readonly DiffFile[]): Map<string, Buffer> {
  const ids = [...new Set(files.filter((x) => x.binary && x.blob).map((x) => x.blob ?? ""))];
  return readObjects(cwd, ids);
}

/** The commits that a merge in progress brings in: the lines of `MERGE_HEAD`. Empty without a merge. */
function mergeHeads(cwd: string, readDisk: (path: string) => Buffer): string[] {
  const rel = gitTry(cwd, ["rev-parse", "--git-path", "MERGE_HEAD"]);
  if (!rel) return [];
  let text: string;
  try {
    text = readDisk(isAbsolutePath(rel) ? rel : `${cwd}/${rel}`).toString("utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw e;
  }
  const ids = text.split(/\r?\n/).filter((l) => l !== "");
  // A line that is not an object id is an error: the check refuses, it never reads less.
  for (const id of ids) {
    if (!/^[0-9a-f]{40}([0-9a-f]{24})?$/.test(id)) throw new Error("MERGE_HEAD cannot be read");
  }
  return ids;
}

/**
 * Keeps what is new in every diff of `sets`: one diff of the same content against each parent.
 * The line numbers are the numbers of the new side, so they are equal in every diff. A file that
 * a diff does not hold is equal to that parent, so the file adds nothing. A file that is binary
 * in one of the other diffs keeps every line: such a diff names no line.
 */
function newAgainstAll(sets: readonly DiffFile[][]): DiffFile[] {
  const [first = [], ...rest] = sets;
  const maps = rest.map((files) => new Map(files.map((f) => [f.path, f])));
  const out: DiffFile[] = [];
  for (const f of first) {
    const others = maps.map((m) => m.get(f.path));
    if (others.some((o) => !o)) continue;
    if (others.some((o) => o?.binary)) {
      out.push(f);
      continue;
    }
    const seen = others.map((o) => new Set(o?.lineNumbers));
    const keep = f.lineNumbers
      .map((n, i) => ({ n, i }))
      .filter(({ n }) => seen.every((set) => set.has(n)));
    out.push({
      ...f,
      newPath: f.newPath && others.every((o) => o?.newPath),
      lines: keep.map(({ i }) => f.lines[i] ?? ""),
      lineNumbers: keep.map(({ n }) => n),
    });
  }
  return out;
}

/** The config key that names a baseline remote of this repository. The key can have many values. */
const BASELINE_KEY = "repo-tools.privacyBaselineRemote";

/** The baseline of a fork: commits that a public repository holds now, and the names not used. */
export interface Baseline {
  /** The ids of the branch tips of each baseline repository that this repository also holds. */
  tips: string[];
  skipped: { name: string; reason: string }[];
}

/** The two questions that the baseline asks of the network. A test replaces them. */
export interface BaselineDeps {
  /** The visibility of a GitHub repository, from the provider and not from the cache. */
  visibility: (owner: string, repo: string) => Visibility;
  /** The ids of the branch tips that the URL gives now, or undefined when the read fails. */
  lsRemote: (url: string) => string[] | undefined;
}

/** The real answers: a provider call with no cache, and `git ls-remote --heads`. */
function networkDeps(cwd: string, config: PrivacyConfig): BaselineDeps {
  return {
    // A cached "public" can be old. A repository that became private must give no baseline.
    visibility: (owner, repo) =>
      githubVisibility(owner, repo, { ...config, visibilityCacheSeconds: 0 }),
    lsRemote: (url) => {
      const text = gitTry(cwd, ["ls-remote", "--heads", "--", url]);
      if (text === undefined) return undefined;
      return text
        .split(/\r?\n/)
        .map((l) => /^([0-9a-f]{40}(?:[0-9a-f]{24})?)\t/.exec(l)?.[1] ?? "")
        .filter((id) => id !== "");
    },
  };
}

/**
 * Reads the baseline remotes from the local git config and asks each repository for its branch
 * tips. A remote counts only when its URL is a GitHub repository that is public now. The tips
 * come from the repository itself and not from the remote-tracking refs: a ref of this
 * repository can point at a commit that the public repository does not hold.
 */
export function baselineTips(
  cwd: string,
  config: PrivacyConfig,
  deps: BaselineDeps = networkDeps(cwd, config),
): Baseline {
  const out: Baseline = { tips: [], skipped: [] };
  const text = gitTry(cwd, ["config", "--local", "--get-all", BASELINE_KEY]) ?? "";
  for (const name of text.split(/\r?\n/).filter((l) => l !== "")) {
    const skip = (reason: string) => out.skipped.push({ name, reason });
    if (!/^[A-Za-z0-9._-]+$/.test(name)) {
      skip("not a plain remote name");
      continue;
    }
    const url = gitTry(cwd, ["remote", "get-url", name]);
    if (!url) {
      skip("not a remote of this repository");
      continue;
    }
    const remote = classifyRemote(url);
    if (remote.kind !== "github") {
      skip("its URL is not a GitHub repository");
      continue;
    }
    const visibility = deps.visibility(remote.owner, remote.repo);
    if (visibility !== "public") {
      skip(`its visibility is ${visibility}, not public`);
      continue;
    }
    const ids = deps.lsRemote(url);
    if (ids === undefined) {
      skip("its branches cannot be read");
      continue;
    }
    // A tip that this repository does not hold cannot be an ancestor of a local commit.
    const held = batchObjects(
      cwd,
      ids.map((id) => `${id}^{commit}`),
    );
    out.tips.push(...ids.filter((_, i) => held[i]));
  }
  out.tips = [...new Set(out.tips)];
  return out;
}

/** True when each commit that `head` brings in is a commit of the baseline. */
function heldByBaseline(cwd: string, head: string, tips: readonly string[]): boolean {
  if (tips.length === 0) return false;
  const count = gitTry(cwd, ["rev-list", "--count", head, "--not", ...tips, "--"]);
  return count === "0";
}

/**
 * Scans the staged diff of the repository at `cwd`. In a merge of a commit that the baseline
 * holds, a line counts only when it is new against `HEAD` and against that commit. A merged commit
 * that the baseline does not hold gets no such rule: its lines are read as new lines.
 * `tips` is called only in a merge, because it asks the network.
 */
export function scanStaged(
  cwd: string,
  config: PrivacyConfig,
  readDisk: (path: string) => Buffer,
  tips: () => readonly string[] = () => [],
): { findings: Finding[]; deny: Denylist } {
  const read: RepoReader = (p) => readRevFile(cwd, `:${p}`);
  const deny = loadDenylist(config, read, readDisk);
  const accept = loadPathAccept(config, read);
  const against = (parent: string[]): DiffFile[] =>
    parseDiff(
      git(cwd, ["diff", "--cached", ...DIFF_FLAGS, "-M", ...parent], {
        maxBuffer: config.maxDiffBytes,
      }).toString("utf8"),
    );
  const heads = mergeHeads(cwd, readDisk);
  const staged = against([]);
  const base = heads.length === 0 ? [] : tips();
  const held = heads.filter((h) => heldByBaseline(cwd, h, base));
  const files =
    held.length === 0 ? staged : newAgainstAll([staged, ...held.map((h) => against([h]))]);
  return { findings: scanDiff(files, deny, config, accept, binaryBlobs(cwd, files)), deny };
}

/**
 * What a merge commit adds: the lines and paths that are new against every parent. Each parent is
 * compared on its own. git's combined diff (`--cc`) needs memory in proportion to the product of
 * the lines that the two sides removed: tens of gigabytes for a large regenerated file.
 */
function mergeAdds(
  cwd: string,
  sha: string,
  parents: readonly string[],
  maxBuffer: number,
): DiffFile[] {
  return newAgainstAll(
    parents.map((parent) =>
      parseDiff(
        git(cwd, ["diff", ...DIFF_FLAGS, "-M", parent, sha, "--"], { maxBuffer }).toString("utf8"),
      ),
    ),
  );
}

/** One line of the pre-push input. */
export interface PushRef {
  localRef: string;
  localSha: string;
  remoteRef: string;
  remoteSha: string;
}

const ZERO = /^0+$/;

/** Parses the pre-push lines. Throws on a malformed line. */
export function parsePushLines(text: string): PushRef[] {
  return text
    .split(/\r?\n/)
    .filter((l) => l.trim() !== "")
    .map((l, i) => {
      const [localRef, localSha, remoteRef, remoteSha] = l.trim().split(/\s+/);
      if (!localRef || !localSha || !remoteRef || !remoteSha) {
        throw new Error(`privacy: malformed pre-push line ${i + 1}`);
      }
      return { localRef, localSha, remoteRef, remoteSha };
    });
}

/** The marker of a commit header in the push log. The bytes cannot occur in a commit message. */
const MARK = "\u0001repo-tools-commit ";
const END = "\u0002";

/**
 * Scans what a push adds: the added lines of each outgoing commit, each path it adds, and each
 * outgoing commit message. A commit that a remote-tracking ref of `remote` holds is not read.
 */
export function scanPush(
  cwd: string,
  remote: string,
  refs: readonly PushRef[],
  config: PrivacyConfig,
  readDisk: (path: string) => Buffer,
  baseline: readonly string[] = [],
): { findings: Finding[]; deny: Denylist; commits: number } {
  const updates = refs.filter((r) => !ZERO.test(r.localSha));
  if (updates.length === 0) return { findings: [], deny: new Map(), commits: 0 };
  const tip = updates[0]?.localSha ?? "";
  // One cat-file call reads the config files of the pushed tip, each pushed object and each
  // remote sha. Every git process costs a start, and a push should add little time.
  const files = [
    ...config.denylistFiles.filter((p) => !isAbsolutePath(p)),
    config.acceptFile,
  ].filter(Boolean);
  const specs = [
    ...files.map((p) => `${tip}:${p}`),
    ...updates.map((r) => r.localSha),
    ...updates.map((r) => (ZERO.test(r.remoteSha) ? "" : `${r.remoteSha}^{commit}`)),
  ];
  const objs = batchObjects(
    cwd,
    specs.map((x) => x || "0".repeat(40)),
  );
  const fileMap = new Map(files.map((p, i) => [p, objs[i]?.body]));
  const read: RepoReader = (p) => fileMap.get(p);
  const deny = loadDenylist(config, read, readDisk);
  const accept = loadPathAccept(config, read);

  const findings: Finding[] = [];
  const positive: string[] = [];
  const negative: string[] = [];
  updates.forEach((r, i) => {
    const obj = objs[files.length + i];
    if (obj?.type === "tag") {
      const body = obj.body.toString("utf8");
      const split = body.indexOf("\n\n");
      const message = (split === -1 ? "" : body.slice(split + 2)).replace(
        /-----BEGIN PGP SIGNATURE-----[\s\S]*$/,
        "",
      );
      findings.push(...scanCommitMessage(`tag ${r.localSha}`, message, deny, config.rules));
    }
    // A pushed sha that git cannot read is an error: the check refuses, it never passes open.
    if (!obj) throw new Error(`the pushed object ${r.localSha.slice(0, 12)} cannot be read`);
    if (obj.type === "tag" || obj.type === "commit") positive.push(r.localSha);
    if (objs[files.length + updates.length + i]) negative.push(`^${r.remoteSha}`);
  });
  // A commit that a public baseline repository holds is public already: part of the baseline.
  negative.push(...baseline.map((id) => `^${id}`));
  if (positive.length === 0) return { findings, deny, commits: 0 };
  // A commit that any remote-tracking ref of the remote holds is already there: the baseline.
  // A push to a URL has no remote name, so every remote-tracking ref counts.
  const named = /^[A-Za-z0-9._-]+$/.test(remote);
  const tail = ["--not", named ? `--remotes=${remote}` : "--remotes"];
  const text = git(
    cwd,
    [
      "log",
      "-p",
      // A merge gets no diff here: see `mergeAdds`.
      "--no-diff-merges",
      "-M",
      ...DIFF_FLAGS,
      `--format=${MARK}%H %P%n%B${END}`,
      ...positive,
      ...negative,
      ...tail,
      "--",
    ],
    { maxBuffer: config.maxDiffBytes },
  ).toString("utf8");
  let commits = 0;
  for (const chunk of text.split(MARK).slice(1)) {
    commits++;
    const nl = chunk.indexOf("\n");
    const [sha = "", ...parents] = chunk.slice(0, nl).trim().split(" ");
    const end = chunk.indexOf(END);
    const message = chunk.slice(nl + 1, end);
    findings.push(...scanCommitMessage(sha, message, deny, config.rules));
    const files =
      parents.length > 1
        ? mergeAdds(cwd, sha, parents, config.maxDiffBytes)
        : parseDiff(chunk.slice(end + 1));
    findings.push(
      ...scanDiff(files, deny, config, accept, binaryBlobs(cwd, files)).map((f) => ({
        ...f,
        file: `${sha.slice(0, 12)} ${f.file}`,
      })),
    );
  }
  return { findings, deny, commits };
}

/** Formats findings for a hook report: one line per finding, the value never shown. */
export function reportLines(findings: readonly Finding[], deny: Denylist): string[] {
  return findings.map((f) => formatFinding(f, deny));
}
