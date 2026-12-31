/**
 * Privacy rules (design section 10): the patterns, the line scanner and the report format.
 *
 * A report line names the file, the line and the rule. A report line never holds the matched
 * value. The module reads no file and starts no process.
 */
import { createHash } from "node:crypto";

/** The class of a denylist entry: the name of a person, or the name of a private repository. */
export type Category = "person" | "private";
/** Token hash (SHA-256 hex of the lower-case token) to its category. */
export type Denylist = Map<string, Category>;

/** The secret rules. Each rule is one provider shape. */
export const SECRET_RULES = [
  "secret-github",
  "secret-npm",
  "secret-anthropic",
  "secret-openai",
  "secret-aws-key-id",
  "secret-google-api-key",
  "secret-slack",
  "secret-private-key",
  "secret-assignment",
] as const;

/** The kind of problem that the check reports. */
export type Rule =
  | (typeof SECRET_RULES)[number]
  | "windows-user-path"
  | "posix-home-path"
  | "email"
  | "session-url"
  | "denylist"
  | "binary"
  | "unscanned"
  | "accepted-stale";

/** The policy class of a rule. The policy of the config file maps a category to an action. */
export type RuleCategory =
  | "secret"
  | "user-path"
  | "email"
  | "session-url"
  | "denylist"
  | "binary"
  | "unscanned";

/** The policy categories, in report order. */
export const CATEGORIES: readonly RuleCategory[] = [
  "secret",
  "user-path",
  "email",
  "session-url",
  "denylist",
  "binary",
  "unscanned",
];

/** Returns the policy category of a rule. `accepted-stale` counts as `denylist` of the history. */
export function categoryOf(rule: Rule): RuleCategory {
  if (rule.startsWith("secret-")) return "secret";
  if (rule === "windows-user-path" || rule === "posix-home-path") return "user-path";
  if (rule === "accepted-stale") return "denylist";
  return rule as RuleCategory;
}

/** One problem that the check found in a file, in a path or in a commit message. */
export interface Finding {
  file: string;
  /** 1-based line number; 0 for a finding about the file itself. */
  line: number;
  rule: Rule;
  /** For `denylist`: the first 12 hex digits of the token hash. Never the token. */
  detail?: string;
  /** Set when the path itself holds a finding: the report then prints this number, not the path. */
  pathId?: number;
  /** The full sha of the commit, for a finding in a commit message read from the history. */
  sha?: string;
}

/** The scan options that come from the config file. */
export interface RuleOptions {
  /** Regular expressions (source text, case-insensitive) of whole e-mail addresses that pass. */
  allowedEmails: readonly string[];
  /** Owner names that may appear as `github.com/<owner>/` or `@<owner>/` despite the denylist. */
  owners: readonly string[];
  /** Attribution: file globs whose `person` tokens and e-mail addresses pass. */
  attributionFiles: readonly string[];
  /** Attribution: JSON keys whose lines (and nested values) pass `person` tokens and e-mails. */
  attributionJsonKeys: readonly string[];
  /** Attribution: a copyright line passes `person` tokens. */
  copyrightLines: boolean;
}

/** The documented default e-mail allowance: GitHub noreply, a noreply sender, two GitHub addresses. */
export const DEFAULT_ALLOWED_EMAILS: readonly string[] = [
  "^[^@\\s]+@users\\.noreply\\.github\\.com$",
  "^noreply@[a-z0-9.-]+$",
  "^git@github\\.com$",
  // The public address in the `Signed-off-by: dependabot[bot]` trailer of every Dependabot commit.
  "^support@github\\.com$",
];

/** The default rule options. The config file overrides each field. */
export const DEFAULT_RULE_OPTIONS: RuleOptions = {
  allowedEmails: DEFAULT_ALLOWED_EMAILS,
  owners: [],
  attributionFiles: ["LICENSE*", "LICENCE*", "COPYING*", "NOTICE*"],
  attributionJsonKeys: [
    "author",
    "authors",
    "owner",
    "contributors",
    "maintainers",
    "repository",
    "bugs",
    "homepage",
  ],
  copyrightLines: true,
};

// A Windows profile path: with a drive letter and either slash, or drive-less with a backslash.
const WINDOWS_USER_PATH = /(?:\b[a-z]:[\\/]+|\\)users[\\/]+[^\\/\s]/i;
// A home or profile folder at the START of a path, also in the Git Bash drive form and the WSL
// mount form. The same segment after a host name is a URL, not a path, and does not match.
const POSIX_HOME_PATH =
  /(?:^|[\s"'`=(:,;[{<>|])\/(?:[a-z]\/|mnt\/[a-z]\/)?(?:home|users)\/[^/\s"'`]/i;
const EMAIL = /(?<![\w.%+-])[\w.%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/gi;
// RFC 2606 and RFC 6761 reserve these names for documentation and tests: no mailbox is there.
const RESERVED_TLDS = new Set(["invalid", "example", "test", "localhost"]);
const RESERVED_DOMAINS = ["example.com", "example.net", "example.org"];
/** True when the domain of an e-mail address is reserved, or is a subdomain of a reserved name. */
function reservedEmail(address: string): boolean {
  const domain = address.slice(address.lastIndexOf("@") + 1).toLowerCase();
  const labels = domain.split(".");
  if (RESERVED_TLDS.has(labels[labels.length - 1] ?? "")) return true;
  return RESERVED_DOMAINS.some((d) => domain === d || domain.endsWith(`.${d}`));
}
const SESSION_URL = /claude\.ai\/code\/session_/i;
const TOKEN = /[\p{L}\p{N}_-]+/gu;
/** Invisible characters that can split a word without changing how it reads. */
const INVISIBLE = /[\u00ad\u200b-\u200f\u2060\ufeff]/g;
const MAX_PARTS = 12;
/** A copyright notice: the line starts (after punctuation) with the notice itself. */
const COPYRIGHT_LINE = /^\W*(?:copyright\b|©|\(c\)\s*\d{4})/i;
/** The line git writes above the diff of `git commit -v`. */
export const SCISSORS = /^# -+ >8 -+$/;

/**
 * The provider shapes. Each shape has a fixed prefix and a fixed length or alphabet, so prose and
 * code rarely match it. `secret-assignment` is the one generic shape: see `isHighEntropy`.
 */
const SECRET_PATTERNS: readonly [Rule, RegExp][] = [
  ["secret-github", /\b(?:gh[pousr]_[A-Za-z0-9]{36,255}|github_pat_[A-Za-z0-9_]{82})\b/],
  ["secret-npm", /\bnpm_[A-Za-z0-9]{36}\b/],
  ["secret-anthropic", /\bsk-ant-[a-z]+\d{2}-[A-Za-z0-9_-]{80,}/],
  ["secret-openai", /\bsk-[A-Za-z0-9_-]{0,64}T3BlbkFJ[A-Za-z0-9_-]{16,}/],
  ["secret-aws-key-id", /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/],
  ["secret-google-api-key", /\bAIza[0-9A-Za-z_-]{35}\b/],
  [
    "secret-slack",
    /\bxox[abposr]-[A-Za-z0-9-]{10,}|hooks\.slack\.com\/services\/T[A-Z0-9]+\/B[A-Z0-9]+\/[A-Za-z0-9]{16,}/,
  ],
  ["secret-private-key", /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----/],
];

/** A name like `API_TOKEN`, `client_secret` or `password`, assigned a quoted or bare value. */
const ASSIGNMENT =
  /(?:^|[^A-Za-z0-9])([A-Za-z0-9_.-]*(?:token|secret|passwd|password|api[_-]?key|access[_-]?key|private[_-]?key|_key))["']?\s*(?::=|=|:)\s*["'`]?([A-Za-z0-9+/_.=~-]{20,})/gi;

/** The fewest bits of entropy per character of a generic secret value. */
const MIN_ENTROPY_BITS = 3.5;

/** Returns the Shannon entropy of a string in bits per character. */
export function entropy(value: string): number {
  const counts = new Map<string, number>();
  for (const c of value) counts.set(c, (counts.get(c) ?? 0) + 1);
  let bits = 0;
  for (const n of counts.values()) {
    const p = n / value.length;
    bits -= p * Math.log2(p);
  }
  return bits;
}

/**
 * True when a value looks like a generated secret: letters and digits mixed, high entropy, and
 * not a dotted name such as `process.env.API_TOKEN_VALUE`.
 */
export function isHighEntropy(value: string): boolean {
  return (
    /[A-Za-z]/.test(value) &&
    /\d/.test(value) &&
    !/^[A-Za-z_]+(?:\.[A-Za-z_]+)+$/.test(value) &&
    entropy(value) >= MIN_ENTROPY_BITS
  );
}

/** Returns the secret rules that fire on one line. */
export function secretRules(line: string): Rule[] {
  const out: Rule[] = [];
  for (const [rule, re] of SECRET_PATTERNS) if (re.test(line)) out.push(rule);
  if (out.length === 0) {
    for (const m of line.matchAll(ASSIGNMENT)) {
      if (isHighEntropy(m[2] ?? "")) {
        out.push("secret-assignment");
        break;
      }
    }
  }
  return out;
}

/** Removes accents and invisible characters, so an accented spelling reads as the plain word. */
function normalize(text: string): string {
  return text.normalize("NFKD").replace(/\p{M}/gu, "").replace(INVISIBLE, "");
}

/**
 * Returns the strings to look up for one token: the token itself, and every contiguous span of
 * its parts, split at `-`, `_` and camelCase boundaries, joined with `-` and with `_`. So
 * `NameSmith`, `name_q` and `x-private-name-2` all expose the denylisted part.
 */
export function tokenCandidates(token: string): string[] {
  const parts = token
    .split(/[-_]+/)
    .flatMap((p) => p.split(/(?<=[\p{Ll}\p{N}])(?=\p{Lu})|(?<=\p{Lu})(?=\p{Lu}\p{Ll})/u))
    .filter(Boolean)
    .slice(0, MAX_PARTS);
  const out = new Set([token]);
  for (let i = 0; i < parts.length; i++) {
    for (let j = i + 1; j <= parts.length; j++) {
      const span = parts.slice(i, j);
      out.add(span.join("-"));
      out.add(span.join("_"));
    }
  }
  return [...out];
}

/** Returns the denylist hash of one word token. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token.toLowerCase()).digest("hex");
}

/** Parses the denylist file: one `<sha256-hex> <category>` pair per line; `#` starts a comment. */
export function parseDenylist(text: string, into: Denylist = new Map()): Denylist {
  text.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.replace(/#.*/, "").trim();
    if (line === "") return;
    const fields = line.split(/\s+/);
    const [hash, category] = fields;
    if (
      fields.length !== 2 ||
      !hash ||
      !/^[0-9a-f]{64}$/.test(hash) ||
      (category !== "person" && category !== "private")
    ) {
      // The line number only: a plaintext line pasted by mistake must not reach a CI log.
      throw new Error(`privacy-denylist: malformed line ${index + 1}`);
    }
    into.set(hash, category);
  });
  return into;
}

/** Fails when the denylist holds fewer than `floor` hashes, so an emptied list cannot pass. */
export function assertDenylistFloor(deny: Denylist, floor = 1): void {
  if (deny.size < floor) {
    throw new Error(`privacy-denylist: ${deny.size} hashes, expected at least ${floor}`);
  }
}

/** Converts a simple glob (`**`, `*`, `?`) to an anchored regular expression. */
export function globToRegExp(glob: string): RegExp {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i] ?? "";
    if (c === "*" && glob[i + 1] === "*") {
      re += glob[i + 2] === "/" ? "(?:.*/)?" : ".*";
      i += glob[i + 2] === "/" ? 2 : 1;
    } else if (c === "*") re += "[^/]*";
    else if (c === "?") re += "[^/]";
    else re += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`, "i");
}

/** True when the glob holds a wildcard character. */
export function hasWildcard(glob: string): boolean {
  return /[*?[]/.test(glob);
}

/** The attribution file test: a glob without `/` matches the base name at the root only. */
function isAttributionFile(file: string, globs: readonly string[]): boolean {
  return globs.some((g) => globToRegExp(g).test(file));
}

/**
 * Returns the 0-based numbers of the JSON lines that hold an attribution key, or that lie inside
 * that key's object or array value. Other lines get no attribution exemption.
 */
function attributionLines(file: string, text: string, keys: readonly string[]): Set<number> {
  const out = new Set<number>();
  if (!file.toLowerCase().endsWith(".json") || keys.length === 0) return out;
  const keyRe = new RegExp(
    `"(?:${keys.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})"\\s*:`,
    "i",
  );
  const blankStrings = (s: string) => s.replace(/"(?:[^"\\]|\\.)*"/g, '""');
  const balance = (s: string) => (s.match(/[{[]/g)?.length ?? 0) - (s.match(/[}\]]/g)?.length ?? 0);
  let depth = 0;
  text.split(/\r?\n/).forEach((line, index) => {
    if (depth > 0) {
      out.add(index);
      depth = Math.max(0, depth + balance(blankStrings(line)));
      return;
    }
    const key = keyRe.exec(line);
    if (!key) return;
    out.add(index);
    depth = Math.max(0, balance(blankStrings(line.slice(key.index + key[0].length))));
  });
  return out;
}

/**
 * Wraps `compute` so that a token is computed once. Words repeat across the files of a
 * repository, and the SHA-256 of every candidate costs more than a lookup. The memo holds at most
 * `max` tokens: it is emptied when full, so a long run keeps a bounded size.
 */
export function memoByToken<T>(compute: (token: string) => T, max: number): (token: string) => T {
  const seen = new Map<string, T>();
  return (token) => {
    const known = seen.get(token);
    if (known !== undefined) return known;
    const fresh = compute(token);
    if (seen.size >= max) seen.clear();
    seen.set(token, fresh);
    return fresh;
  };
}

/** The most tokens that the memo of candidate hashes holds. */
const CANDIDATE_MEMO_MAX = 20_000;

/** The denylist hashes of the candidates of one token, in the order of `tokenCandidates`. */
const candidateHashes = memoByToken(
  (token) => tokenCandidates(token).map(hashToken),
  CANDIDATE_MEMO_MAX,
);

/**
 * Returns the hash of the first denylisted token candidate on a line, or undefined. `exempt`
 * applies only to `person` candidates; `private` candidates are never exempt.
 */
function denylistHit(line: string, deny: Denylist, exempt: boolean): string | undefined {
  if (deny.size === 0) return undefined;
  for (const [token] of line.matchAll(TOKEN)) {
    for (const hash of candidateHashes(token)) {
      const category = deny.get(hash);
      if (!category) continue;
      if (category === "person" && exempt) continue;
      return hash;
    }
  }
  return undefined;
}

/** The compiled form of `RuleOptions`. */
interface Compiled {
  emails: RegExp[];
  owner?: RegExp;
}

const compiledCache = new WeakMap<RuleOptions, Compiled>();

function compile(opts: RuleOptions): Compiled {
  const known = compiledCache.get(opts);
  if (known) return known;
  const owners = opts.owners.map((o) => o.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const out: Compiled = {
    emails: opts.allowedEmails.map((s) => new RegExp(s, "i")),
    ...(owners.length > 0
      ? { owner: new RegExp(`(github\\.com[/:]|@)(?:${owners.join("|")})(?=/)`, "gi") }
      : {}),
  };
  compiledCache.set(opts, out);
  return out;
}

/** Scans the lines of one text. `exemptions` is false for commit messages and paths. */
export function scanLines(
  file: string,
  text: string,
  deny: Denylist,
  opts: RuleOptions,
  exemptions: boolean,
  lineNumbers?: readonly number[],
): Finding[] {
  const findings: Finding[] = [];
  const c = compile(opts);
  const licenseFile = exemptions && isAttributionFile(file, opts.attributionFiles);
  const attribution = exemptions
    ? attributionLines(file, text, opts.attributionJsonKeys)
    : new Set<number>();
  text.split(/\r?\n/).forEach((raw, index) => {
    const lineNo = lineNumbers ? (lineNumbers[index] ?? 0) : index + 1;
    const at = (rule: Rule, detail?: string) =>
      findings.push({ file, line: lineNo, rule, ...(detail ? { detail } : {}) });
    const line = normalize(raw);
    for (const rule of secretRules(line)) at(rule);
    if (WINDOWS_USER_PATH.test(line)) at("windows-user-path");
    else if (POSIX_HOME_PATH.test(line)) at("posix-home-path");
    const attributed = licenseFile || attribution.has(index);
    if (
      !attributed &&
      [...line.matchAll(EMAIL)].some(
        (m) => !reservedEmail(m[0]) && !c.emails.some((e) => e.test(m[0])),
      )
    )
      at("email");
    if (SESSION_URL.test(line)) at("session-url");

    const masked = exemptions && c.owner ? line.replace(c.owner, "$1") : line;
    const lineExempt =
      attributed || (exemptions && opts.copyrightLines && COPYRIGHT_LINE.test(line));
    const hit = denylistHit(masked, deny, lineExempt);
    if (hit) at("denylist", hit.slice(0, 12));
  });
  return findings;
}

/** Scans the text of one tracked file. `file` is its repository-relative path. */
export function scanText(
  file: string,
  text: string,
  deny: Denylist,
  opts: RuleOptions = DEFAULT_RULE_OPTIONS,
): Finding[] {
  return scanLines(file, text, deny, opts, true);
}

/** Scans one commit message. Commit messages get no attribution exemption. */
export function scanCommitMessage(
  sha: string,
  message: string,
  deny: Denylist,
  opts: RuleOptions = DEFAULT_RULE_OPTIONS,
): Finding[] {
  return scanLines(`commit ${sha.slice(0, 12)}`, message, deny, opts, false);
}

/** Cuts the `git commit -v` diff below the scissors line off a message file. */
export function messageOfFile(text: string): string {
  const lines = text.split(/\r?\n/);
  const cut = lines.findIndex((l) => SCISSORS.test(l));
  return (cut === -1 ? lines : lines.slice(0, cut)).join("\n");
}

/** Checks one tracked path for the binary rule. */
export function scanTrackedFile(file: string, sizeBytes: number, maxBytes: number): Finding[] {
  if (/\.exe$/i.test(file) || sizeBytes > maxBytes) {
    return [{ file, line: 0, rule: "binary" }];
  }
  return [];
}

/**
 * Formats one finding. A path that itself holds a finding is never printed: it is named by its
 * index and a hash. A denylisted token in any other path is masked.
 */
export function formatFinding(f: Finding, deny: Denylist = new Map()): string {
  const file =
    f.pathId === undefined
      ? f.file.replace(TOKEN, (t) => (deny.has(hashToken(t)) ? "***" : t))
      : `tracked path #${f.pathId} (sha256 ${hashToken(f.file).slice(0, 12)})`;
  return `${file}:${f.line}: ${f.rule}${f.detail ? ` [token sha256 ${f.detail}]` : ""}`;
}

/**
 * Decodes blob bytes for scanning. UTF-16 text (with a byte order mark) is decoded. Other bytes
 * that hold a NUL are binary: the printable runs of 4 or more characters are scanned, one per
 * line, like `strings`.
 */
export function decodeForScan(bytes: Buffer): { text: string; binary: boolean } {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    return { text: bytes.subarray(2).toString("utf16le"), binary: false };
  }
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    const swapped = Buffer.from(bytes.subarray(2));
    swapped.swap16();
    return { text: swapped.toString("utf16le"), binary: false };
  }
  if (!bytes.includes(0)) return { text: bytes.toString("utf8"), binary: false };
  const runs = bytes.toString("latin1").match(/[\x20-\x7e\t]{4,}/g) ?? [];
  return { text: runs.join("\n"), binary: true };
}
