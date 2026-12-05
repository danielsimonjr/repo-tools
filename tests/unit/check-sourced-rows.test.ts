/**
 * The sourced rows of `repo-tools check` (design section 15.2). A row of a table outside the
 * Verification section is a claim too, when the Source cell names a graph report and a metric
 * and the table has a Value column. A hand-written Key metrics table is the case: its counts
 * cannot go stale while the gate passes.
 */
import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseClaims, rewriteClaimValues } from "../../src/check/claims.ts";
import { type Measured, syncClaims, verifyDocs } from "../../src/check/verify.ts";
import { main } from "../../src/cli.ts";
import { makeTempDir } from "./temp.ts";

const KEY = "| Metric | Value | Scope | Source |\n|---|---|---|---|\n";
const VERIFICATION =
  "## Verification\n| Claim | Value | Source |\n|---|---|---|\n| totalFiles | 3 | x |\n";

/** A Key metrics table with the given rows `[label, value, source]`. */
const keyTable = (...rows: [string, string, string][]): string =>
  `## Key metrics\n\n${KEY}${rows.map(([l, v, s]) => `| ${l} | ${v} | repo-wide | ${s} |`).join("\n")}\n\n`;

const FILES = "`dependency-graph.json`, `totalSourceFiles`";

const measured: Measured = {
  metrics: new Map<string, string | number | boolean>([
    ["totalSourceFiles", 346],
    ["totalFiles", 3],
    ["entryRoots", 2],
  ]),
  warnings: [],
};

describe("parseClaims: a row outside the Verification section", () => {
  test("is a claim when the Source cell names a graph report and a metric", () => {
    const md = keyTable(["Source files", "289", FILES]) + VERIFICATION;
    expect(parseClaims(md)).toEqual([
      { claim: "totalSourceFiles", value: "289", source: FILES, sourced: true },
      { claim: "totalFiles", value: "3", source: "x" },
    ]);
  });

  test("takes the value from the column that the header calls Value", () => {
    const md =
      "| Item | Source | Value |\n|---|---|---|\n| n | `file-inventory.json`, `totalFiles` | 7 |\n";
    expect(parseClaims(md)).toEqual([
      {
        claim: "totalFiles",
        value: "7",
        source: "`file-inventory.json`, `totalFiles`",
        sourced: true,
      },
    ]);
  });

  test.each([
    ["a direct count", "A direct read of the registry in `src/cli.ts`."],
    [
      "a source with more text",
      "`dependency-graph.json`, `totalSourceFiles`, in the source folder",
    ],
    ["a path into a table value", "`file-inventory.json`, `byArea.src`"],
    ["a file that is not a graph report", "`package.json`, `version`"],
    ["a report with no metric", "`dependency-graph.json`"],
  ])("is not a claim for %s", (_label, source) => {
    expect(parseClaims(keyTable(["Row", "1", source]))).toEqual([]);
  });

  test("is not a claim when the table has no Value column or no Source column", () => {
    const noValue = `| Metric | Count | Source |\n|---|---|---|\n| a | 1 | ${FILES} |\n`;
    const noSource = `| Metric | Value | From |\n|---|---|---|\n| a | 1 | ${FILES} |\n`;
    expect(parseClaims(noValue)).toEqual([]);
    expect(parseClaims(noSource)).toEqual([]);
  });

  test("is not a claim inside a fenced code block", () => {
    const md = `\`\`\`md\n${keyTable(["Source files", "289", FILES])}\`\`\`\n`;
    expect(parseClaims(md)).toEqual([]);
  });

  test("is not a claim when the header row is not the first row of the table", () => {
    const md = `| a | b |\n|---|---|\n| Metric | Value | Source |\n| x | 1 | ${FILES} |\n`;
    expect(parseClaims(md)).toEqual([]);
  });

  test("a heading ends the table, and the next table needs its own header", () => {
    const md = `${keyTable(["A", "1", FILES])}## Next\n\n| x | 2 | ${FILES} |\n`;
    expect(parseClaims(md).map((c) => c.value)).toEqual(["1"]);
  });
});

describe("verifyDocs: a sourced row", () => {
  const doc = (text: string) => [{ name: "OVERVIEW.md", text }];

  test("a stale count fails with the name of the metric", () => {
    const md = keyTable(["Source files", "289", FILES]) + VERIFICATION;
    expect(verifyDocs(doc(md), measured).problems).toEqual([
      "OVERVIEW.md: totalSourceFiles claims 289 but actual is 346",
    ]);
  });

  test("a current count passes and is counted", () => {
    const md = keyTable(["Source files", "346", FILES]) + VERIFICATION;
    const verdict = verifyDocs(doc(md), measured);
    expect(verdict.problems).toEqual([]);
    expect(verdict.claimsChecked).toBe(2);
  });

  test("a metric name that is not a metric is an unknown claim", () => {
    const md =
      keyTable(["Source files", "1", "`dependency-graph.json`, `totalSourceFile`"]) + VERIFICATION;
    expect(verifyDocs(doc(md), measured).problems).toEqual([
      expect.stringContaining("OVERVIEW.md: unknown claim 'totalSourceFile'"),
    ]);
  });

  test("a document with sourced rows and no Verification section still fails", () => {
    const md = keyTable(["Source files", "346", FILES]);
    expect(verifyDocs(doc(md), measured).problems).toEqual([
      expect.stringContaining("OVERVIEW.md: no '## Verification' section found"),
    ]);
  });

  test("an empty Verification section is not made good by a sourced row", () => {
    const md = `${keyTable(["Source files", "346", FILES])}## Verification\n\nNone yet.\n`;
    expect(verifyDocs(doc(md), measured).problems).toEqual([
      expect.stringContaining("has a '## Verification' section but no parseable claim rows"),
    ]);
  });
});

describe("rewriting the value of a sourced row", () => {
  const md = keyTable(
    ["Source files", "289", FILES],
    ["Entry roots", "2", "`dependency-graph.json`, `entryRoots`"],
  );

  test("changes the Value cell only, and keeps every other character", () => {
    const next = rewriteClaimValues(md, (claim) =>
      claim.claim === "totalSourceFiles" ? "346" : undefined,
    );
    expect(next).toBe(md.replace("| 289 |", "| 346 |"));
  });

  test("keeps CRLF line ends", () => {
    const crlf = md.replace(/\n/g, "\r\n");
    expect(rewriteClaimValues(crlf, () => "9")).toBe(
      crlf.replace("289", "9").replace("| 2 |", "| 9 |"),
    );
  });

  test("syncClaims writes a stale value and leaves a current one", () => {
    const [synced] = syncClaims([{ name: "OVERVIEW.md", text: md + VERIFICATION }], measured);
    expect(synced?.changes).toEqual([
      { name: "OVERVIEW.md", claim: "totalSourceFiles", from: "289", to: "346" },
    ]);
    expect(synced?.doc.text).toContain("| Source files | 346 | repo-wide |");
  });
});

const made: string[] = [];
afterAll(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

/** A folder with one source file and the documents in `docs`; returns the root. */
function repo(docs: Record<string, string>): string {
  const base = makeTempDir("check-sourced");
  made.push(base);
  const files: Record<string, string> = { "src/a.ts": "export const a = 1;\n" };
  for (const [name, text] of Object.entries(docs)) files[`arch/${name}`] = text;
  for (const [rel, data] of Object.entries(files)) {
    const path = join(base, rel);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, data);
  }
  return base;
}

/** Runs `repo-tools check` on `root`. */
async function check(root: string): Promise<{ code: number; out: string; err: string }> {
  let out = "";
  let err = "";
  const code = await main(["check", `--root=${root}`, "--docs=arch"], {
    stdout: (s) => {
      out += s;
    },
    stderr: (s) => {
      err += s;
    },
  });
  return { code, out, err };
}

describe("repo-tools check, end to end", () => {
  const verification =
    "## Verification\n| Claim | Value | Source |\n|---|---|---|\n| totalFiles | 1 | x |\n";

  test("a stale Key metrics count exits 1, and the true count exits 0", async () => {
    const source = "`file-inventory.json`, `totalFiles`";
    const stale = await check(
      repo({ "OVERVIEW.md": keyTable(["Files", "7", source]) + verification }),
    );
    expect(stale.code).toBe(1);
    expect(stale.err).toBe("OVERVIEW.md: totalFiles claims 7 but actual is 1\n");
    const current = await check(
      repo({ "OVERVIEW.md": keyTable(["Files", "1", source]) + verification }),
    );
    expect(current.err).toBe("");
    expect(current.code).toBe(0);
    expect(current.out).toBe(
      "check passed: every claim matches the graph (2 claims in 1 document).\n",
    );
  });
});
