import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parsePathAccept, pathAccepts } from "../../src/privacy/accept.ts";
import {
  ConfigError,
  configPath,
  DEFAULT_PRIVACY_CONFIG,
  mergeConfig,
} from "../../src/privacy/config.ts";
import { applyPolicy, classifyRemote, githubVisibility } from "../../src/privacy/policy.ts";
import {
  type Finding,
  formatFinding,
  scanCommitMessage,
  scanText,
  secretRules,
} from "../../src/privacy/rules.ts";
import { parseDiff, parsePushLines, selfTest } from "../../src/privacy/scan.ts";

// Every fixture value is built from parts at run time. No file holds a live-looking credential,
// so no scanner flags this repository and no push protection blocks it.
const j = (...parts: string[]) => parts.join("");
const MIX = "A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8";

/** One positive and one near-miss negative for each secret rule. */
export const SECRET_CASES: [string, string, string][] = [
  ["secret-github", j("gh", "p_", MIX), j("gh", "p_", MIX.slice(0, 20))],
  [
    "secret-github",
    j("github", "_pat_", "x".repeat(10), MIX, MIX).slice(0, 93),
    j("github", "_pat_", "short"),
  ],
  ["secret-npm", j("np", "m_", MIX), j("np", "m_", MIX.slice(0, 30))],
  [
    "secret-anthropic",
    j("sk-", "ant-", "api03-", MIX, MIX, MIX.slice(0, 10)),
    j("sk-", "ant-", "api03-", MIX),
  ],
  ["secret-openai", j("sk-", "proj-", MIX, "T3Blbk", "FJ", MIX), j("sk-", "proj-", MIX)],
  ["secret-aws-key-id", j("AK", "IA", "QWERTYUIOPASDFGH"), j("AK", "IA", "QWERTY")],
  ["secret-google-api-key", j("AI", "za", MIX.slice(0, 35)), j("AI", "za", MIX.slice(0, 20))],
  ["secret-slack", j("xo", "xb-", "1234567890-", MIX), j("xo", "xq-", "1234567890-", MIX)],
  [
    "secret-private-key",
    j("-----BEGIN ", "RSA PRIVATE", " KEY-----"),
    j("-----BEGIN ", "PUBLIC", " KEY-----"),
  ],
  [
    "secret-assignment",
    j("API", '_TOKEN = "', "Zk3mQ9xT2pL8vB4nR7wY1c", '"'),
    "API_TOKEN = process.env.API_TOKEN_VALUE_NAME",
  ],
  [
    "secret-assignment",
    j("pass", "word: ", "h7Gk2Lm9Qw4Rt8Yp3Zx6"),
    j("pass", "word: ", "aaaaaaaaaaaaaaaaaaaaaaa1"),
  ],
];

const SEP = "\\";
/** Non-secret fixtures, one per category. */
export const OTHER_CASES: [string, string, string][] = [
  ["windows-user-path", `C:${SEP}Users${SEP}someone${SEP}x`, "C:\\Program Files\\x"],
  ["windows-user-path", `/c/${"Users"}/someone/x`.replace("/c/", "c:/"), "c:/data/users"],
  ["posix-home-path", ` /${"home"}/someone/x`, "https://example.com/home/someone"],
  ["posix-home-path", ` /mnt/c/${"Users"}/someone/x`, " /mnt/c/data/x"],
  ["email", `someone${"@"}example.co`, `x${"@"}users.noreply.github.com`],
  ["session-url", `claude.ai/code/${"session"}_0123`, "claude.ai/code/settings"],
];

describe("each rule: a positive and a near-miss negative", () => {
  for (const [rule, positive, negative] of [...SECRET_CASES, ...OTHER_CASES]) {
    test(`${rule}: fires on the positive, not on the near miss`, () => {
      expect(scanText("a.txt", positive, new Map()).map((f) => f.rule)).toContain(
        rule as Finding["rule"],
      );
      expect(scanText("a.txt", negative, new Map()).map((f) => f.rule)).not.toContain(
        rule as Finding["rule"],
      );
    });
  }

  test("a secret fires in a commit message and in a file with attribution", () => {
    const key = SECRET_CASES[0]?.[1] ?? "";
    expect(scanCommitMessage("0", `fix\n\n${key}`, new Map()).map((f) => f.rule)).toEqual([
      "secret-github",
    ]);
    expect(scanText("LICENSE", key, new Map()).map((f) => f.rule)).toEqual(["secret-github"]);
  });

  test("the code of this repository holds no secret shape (no false positive on regex text)", () => {
    expect(secretRules("const re = /npm_[A-Za-z0-9]{36}/; // AKIA prefix")).toEqual([]);
  });
});

describe("the report never holds a matched value", () => {
  test("a report line names file, line and rule only", () => {
    for (const [, positive] of [...SECRET_CASES, ...OTHER_CASES]) {
      const lines = scanText("src/a.ts", `x\n${positive}\n`, new Map()).map((f) =>
        formatFinding(f),
      );
      expect(lines.length).toBeGreaterThan(0);
      for (const line of lines) {
        expect(line).toMatch(/^src\/a\.ts:2: [a-z-]+$/);
        expect(line).not.toContain(positive.trim());
      }
    }
  });
});

describe("attribution comes from config entries", () => {
  const mail = `someone${"@"}example.co`;
  test("the author field of a manifest and a NOTICE file pass an e-mail by default", () => {
    expect(scanText("package.json", `{\n  "author": "X <${mail}>"\n}`, new Map())).toEqual([]);
    expect(scanText("NOTICE", mail, new Map())).toEqual([]);
    expect(scanText("README.md", mail, new Map()).map((f) => f.rule)).toEqual(["email"]);
  });

  test("an empty attribution list in the config removes the exemption", () => {
    const config = mergeConfig({ rules: { attributionFiles: [], attributionJsonKeys: [] } });
    expect(scanText("NOTICE", mail, new Map(), config.rules).map((f) => f.rule)).toEqual(["email"]);
  });

  test("an allowed e-mail pattern from the config passes that address only", () => {
    const config = mergeConfig({ rules: { allowedEmails: ["^someone@example\\.co$"] } });
    expect(scanText("a.md", mail, new Map(), config.rules)).toEqual([]);
    expect(scanText("a.md", `other${"@"}example.co`, new Map(), config.rules)).toHaveLength(1);
  });
});

describe(".privacy-accept", () => {
  test("an entry accepts its rule or category in matching paths only", () => {
    const entries = parsePathAccept("user-path docs/** example paths\nemail AUTHORS reviewed\n");
    expect(pathAccepts(entries, "docs/a/b.md", "windows-user-path")).toBe(true);
    expect(pathAccepts(entries, "src/b.md", "windows-user-path")).toBe(false);
    expect(pathAccepts(entries, "AUTHORS", "email")).toBe(true);
    expect(pathAccepts(entries, "AUTHORS", "secret-npm")).toBe(false);
  });

  test("a secret entry must name one file", () => {
    expect(() => parsePathAccept("secret docs/*.md test keys\n")).toThrow(/one file/);
    expect(() => parsePathAccept("secret-npm docs/** test keys\n")).toThrow(/one file/);
    expect(parsePathAccept("secret tests/fixture.txt invented key\n")).toHaveLength(1);
  });

  test("a malformed line throws with its number and not its text", () => {
    expect(() => parsePathAccept("# c\nemail\n")).toThrow("malformed line 2");
  });
});

describe("config", () => {
  test("the location: flag, then the variable, then the home default", () => {
    expect(configPath("a.json", { REPO_TOOLS_PRIVACY_CONFIG: "b.json" })).toBe("a.json");
    expect(configPath(undefined, { REPO_TOOLS_PRIVACY_CONFIG: "b.json" })).toBe("b.json");
    expect(configPath(undefined, { HOME: "/h" }).replaceAll("\\", "/")).toBe(
      "/h/.config/repo-tools/privacy.json",
    );
  });

  test("a bad key or value is a ConfigError", () => {
    expect(() => mergeConfig({ nope: 1 })).toThrow(ConfigError);
    expect(() => mergeConfig({ maxDiffBytes: -1 })).toThrow(ConfigError);
    expect(() => mergeConfig({ policy: { secret: "sometimes" } })).toThrow(ConfigError);
    expect(() => mergeConfig([])).toThrow(ConfigError);
  });

  test("secret blocks by default; the other categories follow the visibility", () => {
    expect(DEFAULT_PRIVACY_CONFIG.policy.secret).toBe("block");
    expect(DEFAULT_PRIVACY_CONFIG.policy["user-path"]).toBe("visibility");
  });
});

describe("policy", () => {
  const secret: Finding = { file: "a", line: 1, rule: "secret-npm" };
  const path: Finding = { file: "a", line: 1, rule: "posix-home-path" };
  const c = DEFAULT_PRIVACY_CONFIG;
  test("public blocks, private warns, unknown blocks, secret blocks on private", () => {
    expect(applyPolicy([path], c, "public").block).toEqual([path]);
    expect(applyPolicy([path], c, "private").warn).toEqual([path]);
    expect(applyPolicy([path], c, "unknown").block).toEqual([path]);
    expect(applyPolicy([secret], c, "private").block).toEqual([secret]);
  });

  test("remote kinds: GitHub forms, another host, a local path", () => {
    expect(classifyRemote("https://github.com/acme/widget.git")).toEqual({
      kind: "github",
      owner: "acme",
      repo: "widget",
    });
    expect(classifyRemote("git@github.com:acme/widget")).toEqual({
      kind: "github",
      owner: "acme",
      repo: "widget",
    });
    expect(classifyRemote("ssh://git@github.com/acme/widget.git")).toEqual({
      kind: "github",
      owner: "acme",
      repo: "widget",
    });
    expect(classifyRemote("https://gitlab.example/acme/widget.git").kind).toBe("other");
    expect(classifyRemote("host:repo.git").kind).toBe("other");
    expect(classifyRemote("C:/temp/remote.git").kind).toBe("local");
    expect(classifyRemote("../remote.git").kind).toBe("local");
    expect(classifyRemote("file:///srv/remote.git").kind).toBe("local");
  });
});

describe("visibility cache: a stale cache only makes the guard stricter", () => {
  test("private is cached for the short window only; public for the long one", () => {
    const dir = mkdtempSync(join(tmpdir(), "repo-tools-test-viscache-"));
    try {
      const answer = join(dir, "answer.txt");
      const script = join(dir, "vis.cjs");
      writeFileSync(
        script,
        'process.stdout.write(require("fs").readFileSync(process.argv[2], "utf8"))',
      );
      const config = mergeConfig({
        visibilityCommand: [process.execPath, script, answer],
        visibilityCacheFile: join(dir, "cache.json"),
        visibilityCacheSeconds: 86_400,
        visibilityCachePrivateSeconds: 300,
      });
      const t0 = 1_000_000_000_000;
      writeFileSync(answer, "private");
      expect(githubVisibility("o", "r", config, process.env, t0)).toBe("private");
      writeFileSync(answer, "public");
      // Within the private window the cached answer stands.
      expect(githubVisibility("o", "r", config, process.env, t0 + 299_000)).toBe("private");
      // After the window the provider is asked again.
      expect(githubVisibility("o", "r", config, process.env, t0 + 301_000)).toBe("public");
      writeFileSync(answer, "private");
      // A cached "public" keeps for the long time: a stale public only blocks more.
      expect(githubVisibility("o", "r", config, process.env, t0 + 3_600_000)).toBe("public");
      const never = mergeConfig({
        visibilityCommand: [process.execPath, script, answer],
        visibilityCachePrivateSeconds: 0,
        visibilityCacheFile: join(dir, "c2.json"),
      });
      writeFileSync(answer, "private");
      expect(githubVisibility("o", "r", never, process.env, t0)).toBe("private");
      writeFileSync(answer, "public");
      expect(githubVisibility("o", "r", never, process.env, t0 + 1)).toBe("public");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("diff parsing", () => {
  test("added lines with their numbers, a new path, a combined diff", () => {
    const text = [
      "diff --git a/x.txt b/x.txt",
      "new file mode 100644",
      "--- /dev/null",
      "+++ b/x.txt",
      "@@ -0,0 +1,2 @@",
      "+one",
      "+two",
      "diff --git a/y.txt b/y.txt",
      "--- a/y.txt",
      "+++ b/y.txt",
      "@@ -3 +3 @@",
      "-old",
      "+new",
      "diff --cc m.txt",
      "--- a/m.txt",
      "+++ b/m.txt",
      "@@@ -1,1 -1,1 +1,2 @@@",
      "+ from-first-parent",
      "++evil",
    ].join("\n");
    const files = parseDiff(text);
    expect(files.map((f) => [f.path, f.newPath, f.lines, f.lineNumbers])).toEqual([
      ["x.txt", true, ["one", "two"], [1, 2]],
      ["y.txt", false, ["new"], [3]],
      ["m.txt", false, ["evil"], [2]],
    ]);
  });

  test("a binary file gives its new blob id from the full index line", () => {
    const id = "2458614d1267e6380f12d2082f2b2d9a018dd244";
    const text = [
      "diff --git a/b.bin b/b.bin",
      "new file mode 100644",
      `index ${"0".repeat(40)}..${id}`,
      "Binary files /dev/null and b/b.bin differ",
    ].join("\n");
    expect(parseDiff(text).map((f) => [f.path, f.binary, f.blob])).toEqual([["b.bin", true, id]]);
  });

  test("pre-push lines: four fields each; a malformed line throws", () => {
    expect(parsePushLines("refs/heads/a 1 refs/heads/a 0\n")).toHaveLength(1);
    expect(() => parsePushLines("refs/heads/a 1\n")).toThrow("malformed");
  });
});

describe("e-mail addresses on reserved domains", () => {
  const at = "@";
  // Every address is built from fragments, so this file never holds a literal address.
  const rulesOf = (text: string) => scanText("a.md", text, new Map()).map((f) => f.rule);
  const reserved = [
    `preview${at}example.invalid`,
    `a${at}invalid`,
    `a${at}host.invalid`,
    `a${at}example`,
    `a${at}docs.example`,
    `a${at}host.test`,
    `a${at}printer.localhost`,
    `a${at}example.com`,
    `a${at}example.net`,
    `a${at}example.org`,
    `a${at}mail.example.com`,
    `A${at}Mail.Example.NET`,
    `a${at}deep.sub.example.org`,
  ];
  const real = [
    `a${at}example.co`,
    `a${at}notexample.com`,
    `a${at}example.com.co`,
    `a${at}myinvalid.com`,
    `a${at}test.com`,
  ];

  test("a reserved domain is not an e-mail finding, in content and in a commit message", () => {
    for (const address of reserved) {
      const text = `mail ${address.replace("@", at)}\n`;
      expect([address, rulesOf(text)]).toEqual([address, []]);
      expect([address, scanCommitMessage("0", text, new Map()).map((f) => f.rule)]).toEqual([
        address,
        [],
      ]);
    }
  });

  test("a domain that only looks reserved is still an e-mail finding", () => {
    for (const address of real) {
      expect([address, rulesOf(`mail ${address.replace("@", at)}\n`)]).toEqual([
        address,
        ["email"],
      ]);
    }
  });

  test("a real address beside a reserved one is still an e-mail finding", () => {
    expect(rulesOf(`from a${at}example.invalid to b${at}example.co\n`)).toEqual(["email"]);
  });

  test("the self-test plant of the e-mail rule still fires", () => {
    expect(selfTest(DEFAULT_PRIVACY_CONFIG)).toEqual([]);
  });
});
