/**
 * The config file `repo-tools.config.json` (design section 5): every key with its default and
 * type, the rejection of an unknown key, an absolute path, an unreadable file and invalid JSON,
 * the precedence (command line, then config file, then default) and the resolution of paths
 * against the root.
 */
import { afterAll, describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";
import {
  CONFIG_FILE,
  type DepgraphConfig,
  loadConfigFile,
  loadConfigSections,
  mergeDepgraphConfig,
  mergeQueryConfig,
  parseConfig,
  parseConfigSections,
} from "../../src/config.ts";
import { DEFAULT_VENDOR_DIRS } from "../../src/map/discovery.ts";
import { DEFAULT_HEADER_FOLDERS, DEFAULT_SOURCE_FOLDERS } from "../../src/map/units.ts";
import { makeTree, removeTrees, runDepgraph } from "./tree.ts";

afterAll(removeTrees);

/** The defaults of design section 5 (the test folders keep both spellings; see `tests`). */
const DEFAULTS: DepgraphConfig = {
  src: "auto",
  tests: ["test", "tests"],
  out: "docs/architecture",
  exclude: ["node_modules", "dist", "build", "coverage", ".git"],
  alsoExclude: [],
  strictOrphans: false,
  dispatchCalls: ["mathTyped"],
  duplicateAllowlist: "docs/architecture/duplicate-allowlist.json",
  duplicateBaseline: "docs/architecture/duplicate-baseline.json",
  coveragePolicy: "docs/architecture/coverage-policy.json",
  regenerateCommand: "repo-tools depgraph",
  verificationMarker: "<!-- repo-map:no-verification -->",
  apiSurface: {
    out: null,
    entry: "src/index.ts",
    stabilityTags: ["public", "internal", "experimental", "beta", "alpha"],
  },
  extensions: [],
  skipReports: [],
  language: null,
  headerSuffixes: [],
  sourceSuffixes: [],
  vendorDirs: [...DEFAULT_VENDOR_DIRS],
  includeDirs: [],
  buildDirs: [],
  generatedHeaders: [],
  externalHeaders: [],
  headerFolders: [...DEFAULT_HEADER_FOLDERS],
  sourceFolders: [...DEFAULT_SOURCE_FOLDERS],
};

/** A config that sets every key to a value other than its default. */
const EVERY_KEY = {
  depgraph: {
    src: ["lib", "app"],
    tests: ["spec"],
    out: "out/arch",
    exclude: ["vendor"],
    alsoExclude: ["gen"],
    strictOrphans: true,
    dispatchCalls: ["defineTyped", "registry.define"],
    duplicateAllowlist: "cfg/allow.json",
    duplicateBaseline: "cfg/base.json",
    coveragePolicy: "cfg/policy.json",
    regenerateCommand: "npm run docs:deps",
    verificationMarker: null,
    apiSurface: { out: "api.json", entry: "lib/index.ts", stabilityTags: ["stable"] },
    extensions: ["tools/ext.mjs"],
    skipReports: ["TEST_COVERAGE.md"],
    language: "rust" as const,
    headerSuffixes: [".txx"],
    sourceSuffixes: [".ino"],
    vendorDirs: ["deps"],
    includeDirs: ["src", "gen/include"],
    buildDirs: ["out"],
    generatedHeaders: ["*.pb.h"],
    externalHeaders: ["mpi.h"],
    headerFolders: ["public"],
    sourceFolders: ["private"],
  },
};

/** A small valid package, with `extra` files. */
function pkg(extra: Record<string, string> = {}): string {
  return makeTree({
    "package.json": JSON.stringify({ name: "cfg", version: "1.0.0" }),
    "src/index.ts": "/** Entry. */\nexport const main = 1;\n",
    ...extra,
  });
}

describe("config file: keys, defaults and types", () => {
  test("with no config file, every key has its default", () => {
    expect(loadConfigFile(pkg())).toEqual({});
    expect(mergeDepgraphConfig({}, {})).toEqual(DEFAULTS);
  });

  test("every key of the table loads with its type", () => {
    const root = pkg({ [CONFIG_FILE]: JSON.stringify(EVERY_KEY) });
    const merged = mergeDepgraphConfig({}, loadConfigFile(root));
    expect(merged).toEqual(EVERY_KEY.depgraph);
  });

  test("the file defaults of the allowlist, baseline and policy follow the output folder", () => {
    const merged = mergeDepgraphConfig({}, { out: "reports" });
    expect([merged.duplicateAllowlist, merged.duplicateBaseline, merged.coveragePolicy]).toEqual([
      "reports/duplicate-allowlist.json",
      "reports/duplicate-baseline.json",
      "reports/coverage-policy.json",
    ]);
  });

  const invalid: Array<[string, unknown, RegExp]> = [
    ["an unknown top-level key", { depgraf: {} }, /unknown key 'depgraf'/],
    ["an unknown depgraph key", { depgraph: { sources: [] } }, /unknown key 'depgraph.sources'/],
    [
      "an unknown apiSurface key",
      { depgraph: { apiSurface: { file: "x" } } },
      /unknown key 'depgraph.apiSurface.file'/,
    ],
    ["a boolean of the wrong type", { depgraph: { strictOrphans: "yes" } }, /strictOrphans/],
    ["a list of the wrong type", { depgraph: { tests: "tests" } }, /depgraph.tests/],
    ["a src value that is not auto", { depgraph: { src: "all" } }, /depgraph.src/],
    ["an empty list item", { depgraph: { exclude: [""] } }, /depgraph.exclude/],
    ["a null out", { depgraph: { out: null } }, /depgraph.out/],
    ["a file that is not an object", [], /JSON object/],
    [
      "a dispatchCalls value that is not a list",
      { depgraph: { dispatchCalls: "mathTyped" } },
      /'depgraph.dispatchCalls' must be a list of call names/,
    ],
    [
      "an empty dispatchCalls item",
      { depgraph: { dispatchCalls: [""] } },
      /'depgraph.dispatchCalls' must be a list of call names/,
    ],
    [
      "a dispatchCalls item that is not a call name",
      { depgraph: { dispatchCalls: ["define typed"] } },
      /'depgraph.dispatchCalls' must be a list of call names/,
    ],
    [
      "a dispatchCalls item with a call or a backtick",
      { depgraph: { dispatchCalls: ["f(...)", "`x`"] } },
      /'depgraph.dispatchCalls' must be a list of call names/,
    ],
  ];
  for (const [label, value, message] of invalid) {
    test(`${label} is an error`, () => {
      expect(() => parseConfig(value, "<root>/x.json")).toThrow(message);
    });
  }

  test("an empty dispatchCalls list is valid and switches the tag off", () => {
    const file = parseConfig({ map: { dispatchCalls: [] } }, "<root>/x.json");
    expect(file.dispatchCalls).toEqual([]);
    expect(mergeDepgraphConfig({}, file).dispatchCalls).toEqual([]);
  });

  test("a call name holds identifier characters joined by dots", () => {
    const file = parseConfig(
      { depgraph: { dispatchCalls: ["a", "_b$", "ns.reg.define", "a1.b2"] } },
      "<root>/x.json",
    );
    expect(file.dispatchCalls).toEqual(["a", "_b$", "ns.reg.define", "a1.b2"]);
  });

  const absolute: Array<[string, unknown]> = [
    ["out", { out: "/abs/out" }],
    ["src", { src: ["C:\\abs\\src"] }],
    ["tests", { tests: ["C:/abs/tests"] }],
    ["coveragePolicy", { coveragePolicy: "\\\\host\\share\\p.json" }],
    ["apiSurface.entry", { apiSurface: { entry: "/abs/index.ts" } }],
    ["apiSurface.out", { apiSurface: { out: "D:\\api.json" } }],
    ["extensions", { extensions: ["/abs/ext.mjs"] }],
  ];
  for (const [key, depgraph] of absolute) {
    test(`an absolute path in ${key} is rejected`, () => {
      expect(() => parseConfig({ depgraph }, "<root>/x.json")).toThrow(/absolute path/);
    });
  }
});

describe("config file: the query section (design section 5)", () => {
  test("query.out loads, and the depgraph settings are unchanged", () => {
    const root = pkg({ [CONFIG_FILE]: JSON.stringify({ query: { out: "q/out" } }) });
    expect(loadConfigSections(root).query).toEqual({ out: "q/out" });
    expect(loadConfigFile(root)).toEqual({});
  });

  const invalid: Array<[string, unknown, RegExp]> = [
    ["an unknown query key", { query: { output: "x" } }, /unknown key 'query.output'/],
    ["a query section that is not an object", { query: [] }, /'query' must be an object/],
    ["an absolute query.out", { query: { out: "/abs" } }, /'query.out' holds an absolute path/],
    ["an empty query.out", { query: { out: "" } }, /'query.out' must be/],
    [
      "a query.nodeRuntimes that is not a list",
      { query: { nodeRuntimes: "core" } },
      /'query.nodeRuntimes' must be a list of non-empty strings/,
    ],
    [
      "an empty query.nodeRuntimes item",
      { query: { nodeRuntimes: [""] } },
      /'query.nodeRuntimes' must be/,
    ],
  ];
  for (const [label, value, message] of invalid) {
    test(`${label} is an error, also for a depgraph run`, () => {
      expect(() => parseConfigSections(value, "<root>/x.json")).toThrow(message);
      expect(() => parseConfig(value, "<root>/x.json")).toThrow(message);
    });
  }

  test("a top-level $schema key is accepted", () => {
    const sections = parseConfigSections(
      { $schema: "https://example.com/schema.json", map: { out: "reports" } },
      "<root>/x.json",
    );
    expect(sections.depgraph.out).toBe("reports");
  });

  test("the report folder: --out, then query.out, then depgraph.out, then the default", () => {
    const file = { depgraph: { out: "dg" }, query: { out: "q" }, clones: {}, ste: {}, api: {} };
    expect(mergeQueryConfig({ out: "cli" }, file).out).toBe("cli");
    expect(mergeQueryConfig({}, file).out).toBe("q");
    expect(
      mergeQueryConfig({}, { depgraph: { out: "dg" }, query: {}, clones: {}, ste: {}, api: {} })
        .out,
    ).toBe("dg");
    expect(
      mergeQueryConfig({}, { depgraph: {}, query: {}, clones: {}, ste: {}, api: {} }).out,
    ).toBe("docs/architecture");
  });

  test("the Node runtimes: --node-runtime, then query.nodeRuntimes, then none", () => {
    const file = { depgraph: {}, query: { nodeRuntimes: ["a"] }, clones: {}, ste: {}, api: {} };
    expect(mergeQueryConfig({ nodeRuntimes: ["b"] }, file).nodeRuntimes).toEqual(["b"]);
    expect(mergeQueryConfig({}, file).nodeRuntimes).toEqual(["a"]);
    expect(
      mergeQueryConfig({}, { depgraph: {}, query: {}, clones: {}, ste: {}, api: {} }).nodeRuntimes,
    ).toEqual([]);
  });
});

describe("config file: precedence", () => {
  test("a command-line value wins over the config file, which wins over the default", () => {
    const file = { out: "file-out", tests: ["file-tests"], verificationMarker: null };
    const cli = { out: "cli-out" };
    const merged = mergeDepgraphConfig(cli, file);
    expect(merged.out).toBe("cli-out");
    expect(merged.tests).toEqual(["file-tests"]);
    expect(merged.verificationMarker).toBeNull();
    expect(merged.exclude).toEqual(DEFAULTS.exclude);
    expect(merged.duplicateAllowlist).toBe("cli-out/duplicate-allowlist.json");
  });

  test("an apiSurface key merges key by key", () => {
    const merged = mergeDepgraphConfig(
      { apiSurface: { out: "cli.json" } },
      { apiSurface: { out: "file.json", entry: "lib/index.ts" } },
    );
    expect(merged.apiSurface).toEqual({
      out: "cli.json",
      entry: "lib/index.ts",
      stabilityTags: DEFAULTS.apiSurface.stabilityTags,
    });
  });
});

describe("config file: the run", () => {
  /** Runs depgraph on `root`, expects exit 1, no output folder and no absolute root in stderr. */
  async function expectFailure(root: string, flags: string[], message: RegExp): Promise<void> {
    const r = await runDepgraph(root, flags);
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(message);
    expect(r.stderr).not.toContain(root);
    expect(r.stderr).not.toContain(root.replace(/\\/g, "/"));
    expect(existsSync(join(root, "docs"))).toBe(false);
  }

  test("an unknown key in repo-tools.config.json exits 1 and writes nothing", async () => {
    const root = pkg({ [CONFIG_FILE]: JSON.stringify({ depgraph: { sources: [] } }) });
    await expectFailure(root, [], /<root>\/repo-tools\.config\.json: unknown key/);
  });

  test("invalid JSON exits 1 and writes nothing", async () => {
    await expectFailure(pkg({ [CONFIG_FILE]: "{ depgraph: " }), [], /not valid JSON/);
  });

  test("an absolute path in the config exits 1 and writes nothing", async () => {
    const root = pkg({ [CONFIG_FILE]: JSON.stringify({ depgraph: { out: "/tmp/x" } }) });
    await expectFailure(root, [], /absolute path/);
  });

  test("--config names a file relative to the root, not to the current folder", async () => {
    const root = pkg({ "cfg/c.json": JSON.stringify({ depgraph: { sources: [] } }) });
    await expectFailure(root, ["--config=cfg/c.json"], /<root>\/cfg\/c\.json: unknown key/);
  });

  test("--config that names a missing file exits 1 and writes nothing", async () => {
    await expectFailure(
      pkg(),
      ["--config=missing.json"],
      /<root>\/missing\.json: .*cannot be read/,
    );
  });

  test("--config with an absolute path exits 1", async () => {
    const root = pkg();
    await expectFailure(root, [`--config=${join(root, CONFIG_FILE)}`], /absolute path/);
  });

  // Ruling (b) of D10a: the error text tells the user to pass a path relative to the root.
  const PASS_RELATIVE = "holds an absolute path; pass a path relative to the root";

  test("each path flag with an absolute path gives the pass-relative message", async () => {
    const root = pkg();
    const abs = join(root, "x");
    for (const flag of ["--config", "--src", "--tests", "--out", "--api-surface", "--api-entry"]) {
      const r = await runDepgraph(root, [`${flag}=${abs}`]);
      expect(r.code).toBe(1);
      const prefix = `repo-tools map: flag ${flag} `;
      if (flag === "--src" || flag === "--tests") {
        expect(r.stderr.startsWith(`${prefix}has no effect in 2.0.0`)).toBe(true);
      } else {
        expect(r.stderr).toBe(`${prefix}${PASS_RELATIVE}\n`);
      }
    }
    expect(existsSync(join(root, "docs"))).toBe(false);
  });

  test("a config path with an absolute path gives the pass-relative message", async () => {
    const root = pkg({ [CONFIG_FILE]: JSON.stringify({ depgraph: { out: "/tmp/x" } }) });
    const r = await runDepgraph(root);
    expect(r.code).toBe(1);
    expect(r.stderr).toBe(
      `repo-tools map: config <root>/${CONFIG_FILE}: 'depgraph.out' ${PASS_RELATIVE}\n`,
    );
  });

  test("a valid config file runs", async () => {
    const root = pkg({ [CONFIG_FILE]: JSON.stringify({ depgraph: { strictOrphans: false } }) });
    expect((await runDepgraph(root)).code).toBe(0);
  });
});
