/**
 * `repo-tools ste --max-procedural=<n>` and `--max-descriptive=<n>`, and the `ste` section of the
 * config file. The defaults stay 20 and 25. A value that is not a whole number of 1 or more is a
 * usage error. A command-line value beats the config file, and the config file beats the default.
 */
import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { main } from "../../src/cli.ts";
import { makeTempDir } from "./temp.ts";

const made: string[] = [];
const before = process.cwd();
afterAll(() => {
  process.chdir(before);
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

/** A new empty folder for one test. */
function tmp(): string {
  const dir = makeTempDir("ste-limits");
  made.push(dir);
  return dir;
}

/** Runs `repo-tools ste` with captured output streams. */
async function ste(...args: string[]) {
  let out = "";
  let err = "";
  const code = await main(["ste", ...args], {
    stdout: (s) => {
      out += s;
    },
    stderr: (s) => {
      err += s;
    },
  });
  return { code, out, err };
}

/** `count` distinct word tokens, each with a letter and a digit. */
function wordsOf(count: number): string[] {
  return Array.from({ length: count }, (_, i) => `word${i}`);
}

/** A procedural sentence (a numbered step) of exactly `words` words, one line. */
function step(words: number): string {
  return `1. ${wordsOf(words).join(" ")}.\n`;
}

/** A descriptive sentence of exactly `words` words, one line. */
function descriptive(words: number): string {
  return `The tool reads ${wordsOf(words - 3).join(" ")}.\n`;
}

/** A Markdown document with one `text` line, in a new folder. */
function doc(text: string): string {
  const path = join(tmp(), "doc.md");
  writeFileSync(path, `# Title\n\n${text}`);
  return path;
}

beforeEach(() => {
  process.chdir(before);
});

describe("repo-tools ste: word limits from the command line", () => {
  test("the default procedural limit is 20: 20 words pass, 21 fail", async () => {
    expect((await ste(doc(step(20)))).code).toBe(0);
    const r = await ste(doc(step(21)));
    expect(r.code).toBe(1);
    expect(r.out).toContain("21 words (>20 procedural)");
  });

  test("the default descriptive limit is 25: 25 words pass, 26 fail", async () => {
    expect((await ste(doc(descriptive(25)))).code).toBe(0);
    const r = await ste(doc(descriptive(26)));
    expect(r.code).toBe(1);
    expect(r.out).toContain("26 words (>25 descriptive)");
  });

  test("--max-procedural lowers and raises the procedural limit", async () => {
    expect((await ste("--max-procedural=10", doc(step(10)))).code).toBe(0);
    const low = await ste("--max-procedural=10", doc(step(11)));
    expect(low.code).toBe(1);
    expect(low.out).toContain("11 words (>10 procedural)");
    expect((await ste("--max-procedural=30", doc(step(30)))).code).toBe(0);
  });

  test("--max-descriptive lowers and raises the descriptive limit", async () => {
    const low = await ste("--max-descriptive=10", doc(descriptive(11)));
    expect(low.code).toBe(1);
    expect(low.out).toContain("11 words (>10 descriptive)");
    expect((await ste("--max-descriptive=30", doc(descriptive(30)))).code).toBe(0);
  });

  test("the two limits do not change each other", async () => {
    expect((await ste("--max-procedural=10", doc(descriptive(25)))).code).toBe(0);
    expect((await ste("--max-descriptive=10", doc(step(20)))).code).toBe(0);
  });

  test("--max-procedural applies to --prose, the docstring mode", async () => {
    const dir = tmp();
    const file = join(dir, "doc.txt");
    const sentence = Array.from({ length: 12 }, (_, i) => `word${i}`).join(" ");
    writeFileSync(file, `${sentence}.\n`);
    const r = await ste("--prose", "--max-procedural=10", file);
    expect(r.code).toBe(0);
    expect(r.out).toContain("sentence has 12 words (limit 10)");
  });

  test("a value that is not a whole number of 1 or more is a usage error, with exit 2", async () => {
    const path = doc(step(5));
    const bad = [
      "--max-procedural=0",
      "--max-procedural=-1",
      "--max-procedural=abc",
      "--max-procedural=2.5",
      "--max-procedural=",
      "--max-procedural",
      "--max-descriptive=0",
      "--max-descriptive=-3",
      "--max-descriptive=x1",
      "--max-descriptive=",
      "--max-descriptive",
    ];
    for (const flag of bad) {
      const r = await ste(flag, path);
      expect(r.code).toBe(2);
      expect(r.err).toMatch(/^repo-tools ste: --max-(procedural|descriptive) needs /);
    }
  });

  test("the help text names the defaults and the new options", async () => {
    const r = await ste("--help");
    expect(r.out + r.err).toContain("--max-procedural=<n>");
    expect(r.out + r.err).toContain("--max-descriptive=<n>");
  });
});

describe("repo-tools ste: word limits from the config file", () => {
  test("the ste section sets the limits when no option is given", async () => {
    const dir = tmp();
    writeFileSync(
      join(dir, "repo-tools.config.json"),
      JSON.stringify({ ste: { maxProcedural: 10 } }),
    );
    process.chdir(dir);
    const path = doc(step(11));
    const r = await ste(path);
    expect(r.code).toBe(1);
    expect(r.out).toContain("11 words (>10 procedural)");
  });

  test("a command-line option beats the config file", async () => {
    const dir = tmp();
    writeFileSync(
      join(dir, "repo-tools.config.json"),
      JSON.stringify({ ste: { maxProcedural: 10 } }),
    );
    process.chdir(dir);
    expect((await ste("--max-procedural=30", doc(step(11)))).code).toBe(0);
  });

  test("an invalid ste value in the config file is a loud error with exit 2", async () => {
    const dir = tmp();
    writeFileSync(
      join(dir, "repo-tools.config.json"),
      JSON.stringify({ ste: { maxDescriptive: 0 } }),
    );
    process.chdir(dir);
    const r = await ste(doc(descriptive(5)));
    expect(r.code).toBe(2);
    expect(r.err).toContain("maxDescriptive");
  });

  test("an unknown key in the ste section is a loud error", async () => {
    const dir = tmp();
    writeFileSync(join(dir, "repo-tools.config.json"), JSON.stringify({ ste: { maxWords: 5 } }));
    process.chdir(dir);
    const r = await ste(doc(descriptive(5)));
    expect(r.code).toBe(2);
    expect(r.err).toContain("maxWords");
  });
});
