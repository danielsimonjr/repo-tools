/**
 * The two accept-lists (design section 10.4).
 *
 * The history list names one finding of one commit message: full sha, kind, line and reason.
 * The file list `.privacy-accept` names a rule, a path glob and a reason. A `secret` entry must
 * name one file: a glob with a wildcard cannot accept a secret.
 */
import {
  categoryOf,
  type Finding,
  globToRegExp,
  hasWildcard,
  type Rule,
  type RuleCategory,
} from "./rules.ts";

/** The kinds that a commit message can hold. A `denylist` kind names the token by its hash. */
const ACCEPTED_KIND =
  /^(?:windows-user-path|posix-home-path|email|session-url|denylist:[0-9a-f]{12})$/;

/** One reviewed finding in the history. */
export interface Accepted {
  /** The full 40-digit sha of the commit. */
  sha: string;
  /** The kind of the finding, as `findingKind` returns it. */
  kind: string;
  /** The 1-based line of the commit message. */
  line: number;
  /** Why the finding is acceptable. The text is tracked, so the check scans it too. */
  reason: string;
  /** The 1-based line of this entry in the accept-list. */
  entryLine: number;
}

/** A finding that an entry accepted, with that entry. */
export interface AcceptedFinding {
  finding: Finding;
  entry: Accepted;
}

/** Returns the kind of a finding: its rule, or for a denylist hit the rule and the token hash. */
export function findingKind(f: Finding): string {
  return f.rule === "denylist" ? `denylist:${f.detail ?? ""}` : f.rule;
}

/**
 * Parses the history accept-list: one `<sha> <kind> <line> <reason>` entry per line. A line that
 * starts with `#`, and a blank line, are comments. A bad line throws with its number only.
 */
export function parseAccepted(text: string): Accepted[] {
  const out: Accepted[] = [];
  const seen = new Set<string>();
  text.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) return;
    const [sha = "", kind = "", at = "", ...reason] = line.split(/\s+/);
    const key = `${sha} ${kind} ${at}`;
    const valid =
      /^[0-9a-f]{40}$/.test(sha) &&
      ACCEPTED_KIND.test(kind) &&
      /^[1-9]\d*$/.test(at) &&
      reason.length > 0 &&
      !seen.has(key);
    if (!valid) throw new Error(`privacy-accepted: malformed line ${index + 1}`);
    seen.add(key);
    out.push({ sha, kind, line: Number(at), reason: reason.join(" "), entryLine: index + 1 });
  });
  return out;
}

/**
 * Removes the findings that an entry accepts. An entry matches the full sha, the kind and the
 * line, all three. A finding without a full sha (a tracked file) never matches. An entry that
 * matches no finding becomes an `accepted-stale` finding at its own line of the accept-list.
 */
export function applyAccepted(
  findings: Finding[],
  accepted: Accepted[],
  listFile: string,
): { findings: Finding[]; accepted: AcceptedFinding[] } {
  const byKey = new Map(accepted.map((e) => [`${e.sha} ${e.kind} ${e.line}`, e]));
  const used = new Set<Accepted>();
  const kept: Finding[] = [];
  const taken: AcceptedFinding[] = [];
  for (const finding of findings) {
    const entry =
      finding.sha === undefined
        ? undefined
        : byKey.get(`${finding.sha} ${findingKind(finding)} ${finding.line}`);
    if (entry) {
      used.add(entry);
      taken.push({ finding, entry });
    } else {
      kept.push(finding);
    }
  }
  const stale = accepted
    .filter((e) => !used.has(e))
    .map((e): Finding => ({ file: listFile, line: e.entryLine, rule: "accepted-stale" }));
  return { findings: [...kept, ...stale], accepted: taken };
}

/** One entry of `.privacy-accept`. */
export interface PathAccept {
  /** A rule name or a category name. */
  rule: string;
  glob: RegExp;
  reason: string;
}

/**
 * Parses `.privacy-accept`: one `<rule or category> <path glob> <reason>` entry per line. A
 * `secret` entry with a wildcard glob is an error, so one entry never accepts a secret in more
 * than one file. A bad line throws with its number only.
 */
export function parsePathAccept(text: string): PathAccept[] {
  const out: PathAccept[] = [];
  text.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) return;
    const [rule = "", glob = "", ...reason] = line.split(/\s+/);
    const isSecret = rule === "secret" || rule.startsWith("secret-");
    if (!/^[a-z-]+$/.test(rule) || glob === "" || reason.length === 0) {
      throw new Error(`.privacy-accept: malformed line ${index + 1}`);
    }
    if (isSecret && hasWildcard(glob)) {
      throw new Error(`.privacy-accept: line ${index + 1}: a secret entry must name one file`);
    }
    out.push({ rule, glob: globToRegExp(glob), reason: reason.join(" ") });
  });
  return out;
}

/** True when an entry accepts a finding in a file (never a commit-message finding). */
export function pathAccepts(entries: readonly PathAccept[], file: string, rule: Rule): boolean {
  const category: RuleCategory = categoryOf(rule);
  return entries.some((e) => (e.rule === rule || e.rule === category) && e.glob.test(file));
}
