/**
 * The npm package as a user gets it (design 2, 11.1 and 12).
 *
 * The test builds the bundle, packs it with `npm pack`, installs the tarball into an empty
 * folder, and checks what that folder holds. The npm package declares no dependency, so the
 * install fetches nothing. The bundle holds js-yaml, so `NOTICE` must carry the licence text of
 * js-yaml. The installed `map` command reads `pnpm-workspace.yaml` and writes
 * `dependency-graph.yaml` with the js-yaml code inside the bundle.
 */
import { afterAll, describe, expect, test } from "bun:test";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { load } from "js-yaml";
import pkg from "../../package.json" with { type: "json" };
import { SLOW_TEST_TIMEOUT_MS } from "./slow-test.ts";
import { makeTempDir } from "./temp.ts";

const root = join(import.meta.dir, "../..");
const work = makeTempDir("tarball");
afterAll(() => rmSync(work, { recursive: true, force: true }));

/** The time budget of the whole chain: build, pack, install and one `map` run. */
const CHAIN_TIMEOUT_MS = 3 * SLOW_TEST_TIMEOUT_MS;

const npm = Bun.which("npm");

/** Runs npm with no user config file and no update notice, so that the run is the same everywhere. */
function runNpm(args: string[], cwd: string): { code: number; out: string; err: string } {
  if (!npm) throw new Error("npm is not on the PATH");
  const noConfig = join(work, "empty.npmrc");
  writeFileSync(noConfig, "");
  const r = Bun.spawnSync([npm, ...args], {
    cwd,
    env: { ...process.env, npm_config_userconfig: noConfig, npm_config_update_notifier: "false" },
  });
  return { code: r.exitCode, out: r.stdout.toString(), err: r.stderr.toString() };
}

/** The text with LF line ends, so that the comparison does not depend on the checkout. */
function lf(text: string): string {
  return text.replace(/\r\n/g, "\n");
}

const installDir = join(work, "install");
const packageDir = join(installDir, "node_modules", ...pkg.name.split("/"));
let tarball = "";

describe("the packed npm package (design 11.1)", () => {
  test(
    "the build, the pack and the install of the tarball work in an empty folder",
    () => {
      // The stage holds the files of the `files` list of package.json: the bundle (built here,
      // because the test job does not build `dist/`) and the files in the repository root.
      const stage = join(work, "stage");
      const build = Bun.spawnSync(
        [process.execPath, "scripts/build.ts", `--outfile=${join(stage, "dist", "cli.js")}`],
        { cwd: root },
      );
      expect(build.stderr.toString()).toBe("");
      expect(build.exitCode).toBe(0);
      copyFileSync(join(root, "package.json"), join(stage, "package.json"));
      for (const file of pkg.files.filter((f) => !f.startsWith("dist/"))) {
        copyFileSync(join(root, file), join(stage, file));
      }

      const pack = runNpm(["pack", "--json", "--pack-destination", work], stage);
      expect(pack.err).toBe("");
      expect(pack.code).toBe(0);
      tarball = join(work, (JSON.parse(pack.out) as { filename: string }[])[0]?.filename ?? "");
      expect(existsSync(tarball)).toBe(true);

      mkdirSync(installDir, { recursive: true });
      writeFileSync(join(installDir, "package.json"), '{"name": "consumer", "private": true}\n');
      const install = runNpm(
        ["install", tarball, "--no-audit", "--no-fund", "--ignore-scripts"],
        installDir,
      );
      expect(install.err).not.toContain("npm error");
      expect(install.code).toBe(0);
    },
    CHAIN_TIMEOUT_MS,
  );

  test("the install has no dependency: the package is the only folder in node_modules", () => {
    const installed = JSON.parse(readFileSync(join(packageDir, "package.json"), "utf8")) as Record<
      string,
      unknown
    >;
    for (const key of ["dependencies", "optionalDependencies", "peerDependencies"]) {
      expect(installed[key]).toBeUndefined();
    }
    const folders = readdirSync(join(installDir, "node_modules")).filter((n) => !n.startsWith("."));
    expect(folders).toEqual([pkg.name.split("/")[0] as string]);
  });

  test("npm ls --all --omit=dev shows the package with no child", () => {
    const ls = runNpm(["ls", "--all", "--omit=dev", "--json"], installDir);
    expect(ls.code).toBe(0);
    const tree = JSON.parse(ls.out) as {
      dependencies: Record<string, { version: string; dependencies?: unknown }>;
    };
    expect(Object.keys(tree.dependencies)).toEqual([pkg.name]);
    expect(tree.dependencies[pkg.name]?.version).toBe(pkg.version);
    expect(tree.dependencies[pkg.name]?.dependencies).toBeUndefined();
  });

  test("NOTICE in the package holds the full licence text of the bundled js-yaml", () => {
    const licence = lf(readFileSync(join(root, "node_modules/js-yaml/LICENSE"), "utf8")).trim();
    expect(licence).toContain("Permission is hereby granted");
    expect(lf(readFileSync(join(packageDir, "NOTICE"), "utf8"))).toContain(licence);
  });

  test(
    "the installed map reads pnpm-workspace.yaml and writes dependency-graph.yaml",
    () => {
      const repo = join(work, "workspace");
      for (const name of ["a", "b"])
        mkdirSync(join(repo, "pkgs", name, "src"), { recursive: true });
      writeFileSync(join(repo, "pnpm-workspace.yaml"), 'packages:\n  - "pkgs/*"\n');
      writeFileSync(join(repo, "package.json"), '{"name": "root", "private": true}\n');
      writeFileSync(join(repo, "pkgs/a/package.json"), '{"name": "a", "main": "src/index.ts"}\n');
      writeFileSync(
        join(repo, "pkgs/b/package.json"),
        '{"name": "b", "main": "src/index.ts", "dependencies": {"a": "workspace:*"}}\n',
      );
      writeFileSync(join(repo, "pkgs/a/src/index.ts"), "export const a = 1;\n");
      writeFileSync(
        join(repo, "pkgs/b/src/index.ts"),
        'import { a } from "a";\nexport const b = a + 1;\n',
      );

      const r = Bun.spawnSync(
        ["node", join(packageDir, "dist", "cli.js"), "map", `--root=${repo}`],
        {
          cwd: installDir,
        },
      );
      expect(r.stderr.toString()).toBe("");
      expect(r.exitCode).toBe(0);

      const out = join(repo, "docs/architecture");
      const json = JSON.parse(readFileSync(join(out, "dependency-graph.json"), "utf8")) as {
        modules: Record<string, Record<string, { internalDependencies: { file: string }[] }>>;
      };
      // The edge of b to a exists only when the workspace list of the YAML file was read. A
      // failed read falls back to the structure rule, which does not name `pkgs/`.
      const edges = json.modules.src?.["pkgs/b/src/index.ts"]?.internalDependencies ?? [];
      expect(edges.map((e) => e.file)).toEqual(["pkgs/a/src/index.ts"]);
      // The YAML file is the written report: it parses to the same object as the JSON file.
      expect(load(readFileSync(join(out, "dependency-graph.yaml"), "utf8"))).toEqual(json);
    },
    SLOW_TEST_TIMEOUT_MS,
  );
});
