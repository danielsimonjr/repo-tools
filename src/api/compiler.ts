/**
 * Loads the TypeScript compiler of the documented repository (design section 18.2).
 *
 * repo-tools does not depend on a compiler. This module finds the `typescript` package that the
 * repository has installed and imports its `typescript/sync` entry. That entry is stable from
 * TypeScript 7.1, so an older version is an error with a clear text. The import runs code of the
 * repository, as each `tsc` run there does.
 */
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type * as Sync from "typescript/sync";

/** The first version whose `typescript/sync` entry this command can use. */
export const MIN_TYPESCRIPT = [7, 1] as const;

/** The loaded compiler module and its version. */
export interface Compiler {
  ts: typeof Sync;
  version: string;
}

/** Returns the folder of the `typescript` package that `dirs` resolve, or undefined. */
function findPackage(dirs: readonly string[]): string | undefined {
  for (const dir of dirs) {
    try {
      const from = createRequire(join(dir, "package.json"));
      return dirname(from.resolve("typescript/package.json"));
    } catch {
      // The next folder can hold the package.
    }
  }
  return undefined;
}

/**
 * Loads the compiler. `explicit` names the folder of the package; without it, `dirs` are the
 * folders whose `node_modules` chain is searched, in order. Throws when there is no package or
 * the version is too old.
 */
export async function loadCompiler(dirs: readonly string[], explicit?: string): Promise<Compiler> {
  const [needMajor, needMinor] = MIN_TYPESCRIPT;
  const need = `TypeScript ${needMajor}.${needMinor} or later`;
  const dir = explicit === undefined ? findPackage(dirs) : resolve(explicit);
  if (dir === undefined || !existsSync(join(dir, "package.json"))) {
    throw new Error(
      `no 'typescript' package found. This command uses the compiler of the repository: install ${need} there, or name its folder with --typescript=<dir>`,
    );
  }
  const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as {
    version?: string;
    exports?: Record<string, unknown>;
  };
  const version = pkg.version ?? "0.0.0";
  const [major = 0, minor = 0] = version.split(".").map((part) => Number.parseInt(part, 10));
  const entry = pkg.exports?.["./sync"];
  const old = major < needMajor || (major === needMajor && minor < needMinor);
  if (old || typeof entry !== "string") {
    throw new Error(`the repository has TypeScript ${version}; this command needs ${need}`);
  }
  const ts = (await import(pathToFileURL(join(dir, entry)).href)) as typeof Sync;
  return { ts, version };
}
