/**
 * Smoke test (design 12.1) for one way to run the tool.
 *
 *   bun scripts/smoke.ts -- <command...>
 *
 * Examples: `-- bin/repo-tools-linux-x64`, `-- node dist/cli.js`, `-- bun dist/cli.js`.
 * The script runs every step and exits 1 when a step fails. The steps: `--version`, `--help`,
 * an unknown subcommand, `map` on the mini-repo fixture against its goldens (12.1 step 2),
 * the API-surface report against its golden (12.1 step 3), the `chunk split` and `chunk merge`
 * round trip (12.1 step 4), a JSON round trip through `compress` and `compress -d` (12.1 step 5),
 * a `map` run that loads the fixture extension (12.1 step 7), the drift gate: `check` passes
 * a matching claim and fails a drifting one, each in a temp folder, the doc gate: `docs check`
 * passes one documented file of each language it reads (TypeScript, TSX, Python, C#, Rust, Go,
 * Java, Kotlin, C and C++, PHP and Ruby) and fails an undocumented export, and the clone
 * finder: `clones` groups a renamed copy and leaves a function of another shape alone, and the API
 * reference: `api` loads a compiler from another folder and writes a page with an inferred type.
 */
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import pkg from "../package.json" with { type: "json" };
import { sortCodeUnits } from "../src/sort.ts";
import { API_SURFACE_FILE, GOLDEN_FLAGS, maskGolden } from "./update-depgraph-goldens.ts";

interface Step {
  name: string;
  args: string[];
  exit: number;
  /** Optional check of standard output; returns an error text or undefined. */
  check?: (stdout: string) => string | undefined;
}

const STEPS: Step[] = [
  {
    name: "--version",
    args: ["--version"],
    exit: 0,
    check: (out) =>
      out === `${pkg.version}\n`
        ? undefined
        : `expected ${pkg.version}, got ${JSON.stringify(out)}`,
  },
  {
    name: "--help",
    args: ["--help"],
    exit: 0,
    check: (out) =>
      [
        "map",
        "depgraph",
        "check",
        "docs",
        "chunk",
        "compress",
        "query",
        "ste",
        "clones",
        "api",
      ].every((s) => out.includes(s))
        ? undefined
        : "the help does not list map, depgraph, check, docs, chunk, compress, query, ste, clones and api",
  },
  { name: "unknown subcommand", args: ["frobnicate"], exit: 1 },
];

const CHUNK_FIXTURE = join(import.meta.dir, "../tests/fixtures/chunk/guide.md");

/**
 * Design 12.1 step 4: `chunk split` and then `chunk merge` on a copy of a Markdown fixture in a
 * temporary folder. The merged file must equal the input byte for byte. Returns an error text or
 * undefined.
 */
function chunkRoundTrip(command: string[]): string | undefined {
  const dir = mkdtempSync(join(tmpdir(), "repo-tools-smoke-"));
  try {
    const file = join(dir, "guide.md");
    copyFileSync(CHUNK_FIXTURE, file);
    const split = Bun.spawnSync([...command, "chunk", "split", file]);
    if (split.exitCode !== 0) return `split: exit ${split.exitCode}`;
    const manifest = join(dir, "guide_chunks", "manifest.json");
    // Delete the copy, so only a real merge of the chunks can make the file again.
    rmSync(file);
    const merge = Bun.spawnSync([...command, "chunk", "merge", manifest]);
    if (merge.exitCode !== 0) return `merge: exit ${merge.exitCode}`;
    return readFileSync(file).equals(readFileSync(CHUNK_FIXTURE))
      ? undefined
      : "the merged file differs from the input";
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** A JSON document whose values hold the letters of the key abbreviations. */
const ROUND_TRIP_INPUT = {
  projectName: "name items description",
  items: [
    { itemName: "n", itemCount: 3, description: "i d n" },
    { itemName: "nd", itemCount: 0, description: null },
  ],
  description: "a name",
};

/**
 * Design 12.1 step 5: `compress` then `compress -d` in a temp folder must give a JSON value that
 * is deep-equal to the input. Returns an error text or undefined.
 */
function jsonRoundTrip(command: string[]): string | undefined {
  const dir = mkdtempSync(join(tmpdir(), "repo-tools-smoke-"));
  try {
    const input = join(dir, "data.json");
    writeFileSync(input, `${JSON.stringify(ROUND_TRIP_INPUT, null, 2)}\n`);
    const compact = join(dir, "data.compact.json");
    const restored = join(dir, "restored.json");
    for (const args of [
      ["compress", input, "--no-stats"],
      ["compress", "-d", compact, "-o", restored, "--no-stats"],
    ]) {
      const r = Bun.spawnSync([...command, ...args]);
      if (r.exitCode !== 0) return `'${args.slice(0, 2).join(" ")}' exit ${r.exitCode}`;
    }
    if (!existsSync(restored)) return "no restored file";
    const value: unknown = JSON.parse(readFileSync(restored, "utf8"));
    return Bun.deepEquals(value, ROUND_TRIP_INPUT) ? undefined : "the restored value differs";
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const MINI_REPO = join(import.meta.dir, "../tests/fixtures/depgraph/mini-repo");
const MINI_GOLDEN = join(import.meta.dir, "../tests/golden/map/mini-repo");
const PROBE_EXTENSION = join(import.meta.dir, "../tests/fixtures/extension/probe.mjs");

/**
 * Copies the mini-repo fixture into a new temp folder, runs `check` on the copy, and removes the
 * folder. The command runs from the temp folder, not from the repo. Returns an error text or
 * undefined.
 */
function inMiniRepo(check: (root: string) => string | undefined): string | undefined {
  const dir = mkdtempSync(join(tmpdir(), "repo-tools-smoke-"));
  try {
    const root = join(dir, "mini-repo");
    cpSync(MINI_REPO, root, { recursive: true });
    return check(root);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Runs `map` on `root` from the parent folder of `root`. */
function map(command: string[], root: string, flags: string[]) {
  return Bun.spawnSync([...command, "map", `--root=${root}`, ...flags], {
    cwd: join(root, ".."),
  });
}

/** Design 12.1 step 2: `map` on the mini-repo fixture equals its goldens, file by file. */
function mapGolden(command: string[]): string | undefined {
  return inMiniRepo((root) => {
    const r = map(command, root, GOLDEN_FLAGS);
    if (r.exitCode !== 0) return `exit ${r.exitCode}`;
    const golden = join(MINI_GOLDEN, "default");
    const want = sortCodeUnits(readdirSync(golden).filter((f) => !f.startsWith("_")));
    const out = join(root, "docs/architecture");
    if (!existsSync(out)) return "no docs/architecture folder";
    const got = sortCodeUnits(readdirSync(out));
    if (got.join() !== want.join())
      return `reports [${got.join(", ")}], expected [${want.join(", ")}]`;
    const differ = want.filter(
      (name) =>
        maskGolden(readFileSync(join(out, name), "utf8"), root) !==
        readFileSync(join(golden, name), "utf8"),
    );
    return differ.length === 0 ? undefined : `differs from the golden: ${differ.join(", ")}`;
  });
}

/** Design 12.1 step 3: `map --api-surface=out.json` equals the API-surface golden. */
function apiSurfaceGolden(command: string[]): string | undefined {
  return inMiniRepo((root) => {
    const r = map(command, root, [...GOLDEN_FLAGS, "--api-surface=out.json"]);
    if (r.exitCode !== 0) return `exit ${r.exitCode}`;
    const file = join(root, "out.json");
    if (!existsSync(file)) return "no out.json";
    return maskGolden(readFileSync(file, "utf8"), root) ===
      readFileSync(join(MINI_GOLDEN, API_SURFACE_FILE), "utf8")
      ? undefined
      : "out.json differs from the golden";
  });
}

/**
 * Design 12.1 step 7: the tool loads the fixture `.mjs` extension of the config file. Both hooks
 * must run: `preflight` writes a marker under the root, and `report` writes a file through
 * `ctx.write` into the output folder.
 */
function extensionHooks(command: string[]): string | undefined {
  return inMiniRepo((root) => {
    mkdirSync(join(root, "ext"));
    copyFileSync(PROBE_EXTENSION, join(root, "ext/probe.mjs"));
    writeFileSync(
      join(root, "repo-tools.config.json"),
      JSON.stringify({ map: { extensions: ["ext/probe.mjs"] } }),
    );
    const r = map(command, root, []);
    if (r.exitCode !== 0) return `exit ${r.exitCode}`;
    const problems: string[] = [];
    if (!existsSync(join(root, "preflight-ran.txt"))) problems.push("preflight did not run");
    const report = join(root, "docs/architecture/probe-report.txt");
    if (!existsSync(report)) problems.push("report did not write its file");
    else if (readFileSync(report, "utf8") !== "report ran with a graph\n") {
      problems.push("the report file has the wrong text");
    }
    return problems.length === 0 ? undefined : problems.join("; ");
  });
}

/**
 * The drift gate: `map` writes the reports of the mini-repo, then `check` reads a document that
 * states the file total. A matching claim must exit 0, and a claim that is one too high must exit
 * 1 with the drift line.
 */
function checkGate(command: string[]): string | undefined {
  return inMiniRepo((root) => {
    const made = map(command, root, GOLDEN_FLAGS);
    if (made.exitCode !== 0) return `map: exit ${made.exitCode}`;
    const graph = JSON.parse(
      readFileSync(join(root, "docs/architecture/dependency-graph.json"), "utf8"),
    ) as { metadata: { totalFiles: number } };
    const total = graph.metadata.totalFiles;
    const doc = join(root, "docs/architecture/CHECK.md");
    const table = (value: number): string =>
      `## Verification\n\n| Claim | Value | Source |\n|---|---|---|\n| totalFiles | ${value} | dependency-graph.json |\n`;
    const check = () =>
      Bun.spawnSync([...command, "check", `--root=${root}`, "--docs=docs/architecture"], {
        cwd: join(root, ".."),
      });
    writeFileSync(doc, table(total));
    const match = check();
    if (match.exitCode !== 0) return `a matching claim: exit ${match.exitCode}, expected 0`;
    writeFileSync(doc, table(total + 1));
    const drift = check();
    if (drift.exitCode !== 1) return `a drifting claim: exit ${drift.exitCode}, expected 1`;
    const line = `CHECK.md: totalFiles claims ${total + 1} but actual is ${total}`;
    return drift.stderr.toString().includes(line)
      ? undefined
      : `the drift line is missing from ${JSON.stringify(drift.stderr.toString())}`;
  });
}

/**
 * The doc-comment gate: `docs check` reads a temp folder with a TypeScript, a TSX and a Python
 * file, so one run loads all three grammars of the product. Documented source must exit 0. A new
 * exported symbol with no doc comment must exit 1 with its M1 line.
 */
/**
 * One documented file per grammar that `docs` reads, each with one exported symbol. Each file
 * loads its grammar from the shipped files, so a grammar that the build fails to ship fails here.
 */
const DOCUMENTED: Readonly<Record<string, string>> = {
  "a.ts": "/** Returns one. */\nexport function a() {}\n",
  "b.tsx": "/** Draws it. */\nexport function B() {\n  return <i />;\n}\n",
  "c.py": 'def c():\n    """Returns one."""\n',
  "D.cs": "/// <summary>Holds one.</summary>\npublic class D {}\n",
  "e.rs": "/// Returns one.\npub fn e() {}\n",
  "f.go": "package p\n\n// F returns one.\nfunc F() {}\n",
  "G.java": "/** Holds one. */\npublic class G {}\n",
  "h.kt": "/** Returns one. */\nfun h() {}\n",
  "i.h": "/** Returns one. */\nint i(void);\n",
  "j.h": "/** Holds nothing. */\nstruct J {};\n",
  "k.php": "<?php\n/** Returns one. */\nfunction k() {}\n",
  "l.rb": "# Returns one.\ndef l; end\n",
};

function docsGate(command: string[]): string | undefined {
  const dir = mkdtempSync(join(tmpdir(), "repo-tools-smoke-"));
  try {
    for (const [name, text] of Object.entries(DOCUMENTED)) writeFileSync(join(dir, name), text);
    const check = () => Bun.spawnSync([...command, "docs", "check", dir]);
    const pass = check();
    if (pass.exitCode !== 0) return `documented source: exit ${pass.exitCode}, expected 0`;
    const n = Object.keys(DOCUMENTED).length;
    const line = `PASS -- ${n}/${n} exported symbols documented, 0 MUST issues`;
    if (!pass.stdout.toString().includes(line)) {
      return `the pass line is missing from ${JSON.stringify(pass.stdout.toString())}`;
    }
    writeFileSync(join(dir, "d.ts"), "export function d() {}\n");
    const fail = check();
    if (fail.exitCode !== 1) return `an undocumented symbol: exit ${fail.exitCode}, expected 1`;
    return fail.stdout.toString().includes("d.ts:1 d: M1")
      ? undefined
      : `the M1 line is missing from ${JSON.stringify(fail.stdout.toString())}`;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * The API reference: `api` documents a temp folder with the compiler of this repository. The page
 * must hold an inferred type, and `--check` must pass. The run loads a module by its path at run
 * time, which can differ between the source, the bundle and the compiled executable.
 */
function apiGate(command: string[]): string | undefined {
  const dir = mkdtempSync(join(tmpdir(), "repo-tools-smoke-"));
  try {
    mkdirSync(join(dir, "src"));
    writeFileSync(join(dir, "package.json"), '{"name":"demo","version":"1.0.0"}');
    writeFileSync(
      join(dir, "src/index.ts"),
      "/** Adds one. */\nexport function add(n: number) {\n  return n + 1;\n}\n",
    );
    // The temp folder gets the compiler as an installed package, so the run has to find it.
    mkdirSync(join(dir, "node_modules"));
    const compiler = join(import.meta.dir, "../node_modules/typescript");
    symlinkSync(compiler, join(dir, "node_modules/typescript"), "junction");
    for (const extra of [["--html=site"], ["--html=site", "--check"]]) {
      const run = Bun.spawnSync([...command, "api", dir, ...extra]);
      if (run.exitCode !== 0) return `exit ${run.exitCode}, expected 0: ${run.stderr.toString()}`;
    }
    const page = readFileSync(join(dir, "docs/reference/exports/demo/root/add.md"), "utf8");
    const want = "function add(n: number): number";
    return page.includes(want) ? undefined : `${JSON.stringify(want)} is missing from the page`;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * The clone finder: `clones` reads a temp folder with two functions that differ only in names and
 * literals, and a third function of another shape. The run must exit 0 and report one exact group
 * of two units among three. The run loads the TypeScript grammar and hashes with `node:crypto`,
 * the two parts of the command that differ between the source and the shipped files.
 */
function clonesGate(command: string[]): string | undefined {
  const dir = mkdtempSync(join(tmpdir(), "repo-tools-smoke-"));
  try {
    mkdirSync(join(dir, "src"));
    const lines = (...rows: string[]): string => `${rows.join("\n")}\n`;
    const body = (name: string, list: string, item: string, start: number, bound: number): string =>
      lines(
        `export function ${name}(${list}: number[]) {`,
        `  let sum = ${start};`,
        `  for (const ${item} of ${list}) {`,
        `    if (${item} > ${bound}) {`,
        `      sum += ${item} * 2;`,
        "    }",
        "  }",
        "  return sum;",
        "}",
      );
    writeFileSync(join(dir, "src/a.ts"), body("a", "xs", "x", 0, 1));
    writeFileSync(join(dir, "src/b.ts"), body("b", "ys", "y", 5, 9));
    writeFileSync(
      join(dir, "src/c.ts"),
      lines(
        "export function c(zs: string[]) {",
        "  while (zs.length > 0) {",
        "    zs.pop();",
        "  }",
        "  return zs;",
        "}",
      ),
    );
    const run = Bun.spawnSync([...command, "clones", dir, "--min-nodes=5"]);
    if (run.exitCode !== 0) return `exit ${run.exitCode}, expected 0: ${run.stderr.toString()}`;
    const out = run.stdout.toString();
    for (const line of ["units(minNodes=5)=3", "exact groups=1 (units in them=2)"]) {
      if (!out.includes(line))
        return `${JSON.stringify(line)} is missing from ${JSON.stringify(out)}`;
    }
    return undefined;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * The Rust reader of `clones`: a temp crate (a `Cargo.toml` and no `package.json`) with two functions
 * that differ only in names and literals, a function of another shape, and a test function that the
 * run must leave out. The run loads the Rust grammar from the shipped files and reads the crate.
 */
function clonesRustGate(command: string[]): string | undefined {
  const dir = mkdtempSync(join(tmpdir(), "repo-tools-smoke-"));
  try {
    mkdirSync(join(dir, "src"));
    const lines = (...rows: string[]): string => `${rows.join("\n")}\n`;
    const body = (name: string, list: string, item: string, start: number, bound: number): string =>
      lines(
        `pub fn ${name}(${list}: &[i32]) -> i32 {`,
        `    let mut sum = ${start};`,
        `    for ${item} in ${list} {`,
        `        if *${item} > ${bound} {`,
        `            sum += ${item} * 2;`,
        "        }",
        "    }",
        "    sum",
        "}",
      );
    writeFileSync(join(dir, "Cargo.toml"), '[package]\nname = "smoke"\n');
    writeFileSync(join(dir, "src/a.rs"), body("a", "xs", "x", 0, 1));
    writeFileSync(join(dir, "src/b.rs"), body("b", "ys", "y", 5, 9));
    writeFileSync(
      join(dir, "src/c.rs"),
      lines(
        "pub fn c(zs: &mut Vec<u8>) -> usize {",
        "    while let Some(_) = zs.pop() {",
        "        zs.clear();",
        "    }",
        "    zs.len()",
        "}",
        "",
        "#[test]",
        "fn left_out() {",
        "    let mut v = vec![1, 2];",
        "    while let Some(_) = v.pop() {",
        "        v.clear();",
        "    }",
        "}",
      ),
    );
    const run = Bun.spawnSync([...command, "clones", dir, "--min-nodes=5"]);
    if (run.exitCode !== 0) return `exit ${run.exitCode}, expected 0: ${run.stderr.toString()}`;
    const out = run.stdout.toString();
    for (const line of [
      "units(minNodes=5)=3",
      "test units left out=1",
      "exact groups=1 (units in them=2)",
    ]) {
      if (!out.includes(line))
        return `${JSON.stringify(line)} is missing from ${JSON.stringify(out)}`;
    }
    return undefined;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * The C and C++ reader of `map`, and the order report: a temp repository with a public header, its
 * source file and a program. The header and the source file are one unit, so the unit graph has two
 * rows, and the unit that the program needs is first.
 */
function cppGate(command: string[]): string | undefined {
  const dir = mkdtempSync(join(tmpdir(), "repo-tools-smoke-"));
  try {
    mkdirSync(join(dir, "include"));
    mkdirSync(join(dir, "src"));
    writeFileSync(join(dir, "include/area.h"), "#pragma once\nAPI double area(double r);\n");
    writeFileSync(
      join(dir, "src/area.c"),
      '#include "area.h"\ndouble area(double r) { return r; }\n',
    );
    writeFileSync(
      join(dir, "src/main.c"),
      '#include <stdio.h>\n#include "area.h"\nint main(void) { return (int)area(0); }\n',
    );
    const steps: [string[], string[]][] = [
      [["map"], ["Language: cpp; 3 source files", "Includes: 2 in the census"]],
      [["query", "order", "--units"], ["include/area\t1\t1\t1\t0\t\t\nsrc/main\t0\t0\t0\t1\t\t\n"]],
    ];
    for (const [words, texts] of steps) {
      const run = Bun.spawnSync([...command, ...words, `--root=${dir}`]);
      if (run.exitCode !== 0) return `exit ${run.exitCode}, expected 0: ${run.stderr.toString()}`;
      const out = run.stdout.toString();
      for (const text of texts) {
        if (!out.includes(text))
          return `${JSON.stringify(text)} is missing from ${JSON.stringify(out)}`;
      }
    }
    return undefined;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * The C and C++ reader of `clones`: a temp folder with two C++ functions that differ only in names and
 * literals, a C function of another shape, a function that an export macro precedes, and a test file that
 * the run must leave out. The run loads the C and C++ grammars from the shipped files.
 */
function clonesCppGate(command: string[]): string | undefined {
  const dir = mkdtempSync(join(tmpdir(), "repo-tools-smoke-"));
  try {
    mkdirSync(join(dir, "src"));
    const lines = (...rows: string[]): string => `${rows.join("\n")}\n`;
    const body = (name: string, list: string, item: string, start: number, bound: number): string =>
      lines(
        `int ${name}(const std::vector<int>& ${list}) {`,
        `    int sum = ${start};`,
        `    for (int ${item} : ${list}) {`,
        `        if (${item} > ${bound}) {`,
        `            sum += ${item} * 2;`,
        "        }",
        "    }",
        "    return sum;",
        "}",
      );
    writeFileSync(join(dir, "src/a.cpp"), body("a", "xs", "x", 0, 1));
    writeFileSync(join(dir, "src/b.cpp"), `class API Shape;\n${body("b", "ys", "y", 5, 9)}`);
    writeFileSync(
      join(dir, "src/c.c"),
      lines(
        "int c(char *buf, int n) {",
        "    int i = 0;",
        "    while (i < n) {",
        "        buf[i] = 0;",
        "        i++;",
        "    }",
        "    return i;",
        "}",
      ),
    );
    writeFileSync(join(dir, "src/d_test.cc"), body("left_out", "zs", "z", 2, 3));
    const run = Bun.spawnSync([...command, "clones", dir, "--src=src", "--min-nodes=5"]);
    if (run.exitCode !== 0) return `exit ${run.exitCode}, expected 0: ${run.stderr.toString()}`;
    const out = run.stdout.toString();
    for (const line of [
      "files=4 parseErrors=0 units(minNodes=5)=3",
      "functions with a parse error=0",
      "test units left out=1",
      "exact groups=1 (units in them=2)",
    ]) {
      if (!out.includes(line))
        return `${JSON.stringify(line)} is missing from ${JSON.stringify(out)}`;
    }
    return undefined;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Checks that run a command more than once and check files. */
const FILE_STEPS: { name: string; run: (command: string[]) => string | undefined }[] = [
  { name: "map golden (12.1 step 2)", run: mapGolden },
  { name: "api surface golden (12.1 step 3)", run: apiSurfaceGolden },
  { name: "chunk round trip", run: chunkRoundTrip },
  { name: "compress JSON round trip", run: jsonRoundTrip },
  { name: "extension hooks (12.1 step 7)", run: extensionHooks },
  { name: "check drift gate", run: checkGate },
  { name: "docs gate", run: docsGate },
  { name: "clones gate", run: clonesGate },
  { name: "api gate", run: apiGate },
  { name: "clones rust gate", run: clonesRustGate },
  { name: "clones cpp gate", run: clonesCppGate },
  { name: "map C and C++ gate", run: cppGate },
];

/** The number of checks that `smoke` runs. */
export const STEP_COUNT = STEPS.length + FILE_STEPS.length;

/** Runs every step against `command`. Returns the failure texts. */
export function smoke(given: string[]): string[] {
  // Some steps run from a temp folder, so a relative file of the command (the executable or the
  // script) must become absolute first. A word that names no file (`node`, `bun`) stays as is.
  const command = given.map((word) => (existsSync(word) ? resolve(word) : word));
  const failures: string[] = [];
  for (const step of FILE_STEPS) {
    const problem = step.run(command);
    if (problem) failures.push(`${step.name}: ${problem}`);
  }
  for (const step of STEPS) {
    const r = Bun.spawnSync([...command, ...step.args]);
    const out = r.stdout.toString();
    if (r.exitCode !== step.exit) {
      failures.push(`${step.name}: exit ${r.exitCode}, expected ${step.exit}`);
      continue;
    }
    const problem = step.check?.(out);
    if (problem) failures.push(`${step.name}: ${problem}`);
  }
  return failures;
}

if (import.meta.main) {
  // Bun can drop a leading "--" from argv, so accept the command with or without it.
  const args = process.argv.slice(2);
  const command = args[0] === "--" ? args.slice(1) : args;
  if (command.length === 0) {
    console.error("usage: smoke.ts -- <command...>");
    process.exit(1);
  }
  const failures = smoke(command);
  for (const f of failures) console.error(`smoke FAILED: ${f}`);
  if (failures.length === 0) console.log(`smoke passed: ${STEP_COUNT} steps.`);
  process.exitCode = failures.length > 0 ? 1 : 0;
}
