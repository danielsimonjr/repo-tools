/**
 * The git runner of the privacy command. Every call passes an argv array: no shell runs.
 */
import { spawnSync } from "node:child_process";

/** The largest output that one git call returns when the caller names no limit. */
const DEFAULT_MAX_BUFFER = 256 * 1024 * 1024;

/** A git call that failed, or whose output was larger than the limit. */
export class GitError extends Error {}

/** Runs git in `cwd` and returns its stdout. Throws `GitError` on a non-zero exit. */
export function git(
  cwd: string,
  args: readonly string[],
  opts: { input?: string | Buffer; maxBuffer?: number } = {},
): Buffer {
  const r = spawnSync("git", ["-c", "core.quotepath=off", ...args], {
    cwd,
    input: opts.input,
    maxBuffer: opts.maxBuffer ?? DEFAULT_MAX_BUFFER,
    windowsHide: true,
  });
  if (r.error) {
    const code = (r.error as NodeJS.ErrnoException).code;
    throw new GitError(
      code === "ENOBUFS"
        ? `git ${args[0]}: the output is larger than the limit (maxDiffBytes)`
        : `git ${args[0]}: ${r.error.message}`,
    );
  }
  if (r.status !== 0) {
    throw new GitError(`git ${args[0]} failed: ${r.stderr.toString().trim()}`);
  }
  return r.stdout;
}

/** Runs git and returns trimmed text, or undefined on a non-zero exit. */
export function gitTry(cwd: string, args: readonly string[]): string | undefined {
  try {
    return git(cwd, args).toString("utf8").trim();
  } catch {
    return undefined;
  }
}

/**
 * Reads git objects with `git cat-file --batch`. The objects are parsed by their byte sizes, so
 * no content byte can act as a separator. A missing object is left out of the result.
 */
export function readObjects(cwd: string, ids: readonly string[]): Map<string, Buffer> {
  const out = new Map<string, Buffer>();
  if (ids.length === 0) return out;
  const raw = git(cwd, ["cat-file", "--batch"], { input: `${ids.join("\n")}\n` });
  let at = 0;
  while (at < raw.length) {
    const eol = raw.indexOf(0x0a, at);
    const header = raw.subarray(at, eol).toString("utf8").split(" ");
    const [id, type, size] = header;
    if (type === "missing") {
      at = eol + 1;
      continue;
    }
    if (!id || size === undefined) throw new GitError("git cat-file: bad header");
    const start = eol + 1;
    const end = start + Number(size);
    out.set(id, raw.subarray(start, end));
    at = end + 1; // Skip the LF after the content.
  }
  return out;
}

/** Reads one file of a tree-ish (`<rev>:<path>`, or `:<path>` for the index), or undefined. */
export function readRevFile(cwd: string, spec: string): Buffer | undefined {
  return [...readObjects(cwd, [spec]).values()][0];
}
