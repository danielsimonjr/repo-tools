/**
 * The file reader behind the line-reference rule of `repo-tools check`: it turns the path of a
 * `path:N` reference into the lines of one file of the repository.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { LineSource } from "./line-refs.ts";

/** Folders that hold no source of the repository. */
const SKIPPED = new Set(["node_modules", ".git", "dist", "build", "coverage"]);

/** Every file of `root` as a relative path with `/`, without the skipped folders. */
function listFiles(root: string): string[] {
  const out: string[] = [];
  const walk = (rel: string): void => {
    let entries: string[];
    try {
      entries = readdirSync(join(root, rel));
    } catch {
      return;
    }
    for (const entry of entries) {
      if (SKIPPED.has(entry)) continue;
      const next = rel === "" ? entry : `${rel}/${entry}`;
      let isDir: boolean;
      try {
        isDir = statSync(join(root, next)).isDirectory();
      } catch {
        continue;
      }
      if (isDir) walk(next);
      else out.push(next);
    }
  };
  walk("");
  return out;
}

/**
 * A source of lines for the repository at `root`. A path resolves when it names a file under the
 * root, or when exactly one file of the repository ends with it (`index.ts` for `src/index.ts`).
 * A path with a `..` segment, or one that matches several files, does not resolve.
 */
export function repoLineSource(root: string): LineSource {
  let files: string[] | undefined;
  return (path) => {
    if (path.split("/").includes("..")) return undefined;
    let found: string | undefined;
    try {
      if (statSync(join(root, path)).isFile()) found = path;
    } catch {
      found = undefined;
    }
    if (found === undefined) {
      files ??= listFiles(root);
      const hits = files.filter((file) => file === path || file.endsWith(`/${path}`));
      if (hits.length !== 1) return undefined;
      found = hits[0];
    }
    try {
      return readFileSync(join(root, found as string), "utf8").split(/\r\n|\r|\n/);
    } catch {
      return undefined;
    }
  };
}
