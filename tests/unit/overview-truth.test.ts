/**
 * The hand-written subcommand count of the architecture documents. The drift gate `check` reads a
 * count that names a graph metric (design section 15.2). The number of subcommands is a count of
 * the registry in `src/cli.ts`, so no metric holds it. This test holds each statement of it to the
 * registry. The count changes only when a person adds a subcommand, so the test does not fail in
 * an unrelated change.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SUBCOMMANDS } from "../../src/cli.ts";

const ARCHITECTURE = join(import.meta.dir, "../../docs/architecture");
const read = (name: string): string => readFileSync(join(ARCHITECTURE, name), "utf8");

const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
/** The number as an English word, up to twenty. */
function wordOf(n: number): string {
  const teens = ["ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen"];
  return WORDS[n] ?? teens[n - 10] ?? String(n);
}

/** The first capture group of `pattern` in `text`. Throws when the text does not hold it. */
function captured(text: string, pattern: RegExp): string {
  const match = pattern.exec(text);
  if (!match?.[1]) throw new Error(`the document no longer holds the text ${pattern}`);
  return match[1];
}

describe("the subcommand count of the architecture documents", () => {
  const count = SUBCOMMANDS.length;

  test("OVERVIEW.md: the sentence and the Key metrics row", () => {
    const text = read("OVERVIEW.md");
    expect(captured(text, /The program has\s+(\w+)\s+subcommands/)).toBe(wordOf(count));
    expect(captured(text, /\|\s*Subcommands\s*\|\s*(\d+)\s*\|/)).toBe(String(count));
  });

  test("ARCHITECTURE.md: the diagram and the first decision", () => {
    const text = read("ARCHITECTURE.md");
    expect(captured(text, /registry of (\w+) subcommands/)).toBe(wordOf(count));
    expect(captured(text, /one program with (\w+) subcommands/)).toBe(wordOf(count));
  });

  test("COMPONENTS.md: the entries of the registry, each named once", () => {
    const text = read("COMPONENTS.md");
    expect(captured(text, /`REGISTRY` object with (\w+) entries/)).toBe(wordOf(count));
    const list = captured(text, /`REGISTRY` object with \w+ entries:([^.]*)\./);
    const named = [...list.matchAll(/`(\w+)`/g)].map((m) => m[1] as string);
    expect([...named].sort()).toEqual([...SUBCOMMANDS].sort());
  });

  test("API.md: a row for each subcommand of the registry", () => {
    const text = read("API.md");
    for (const name of SUBCOMMANDS) expect(text).toContain(`| \`${name}\` |`);
  });
});
