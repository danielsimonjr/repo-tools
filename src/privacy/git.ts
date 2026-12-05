/**
 * The git runner of the privacy command. Every call passes an argv array: no shell runs.
 */
import { spawnSync } from "node:child_process";

/** The largest output that one git call returns when the caller names no limit. */
const DEFAULT_MAX_BUFFER = 256 * 1024 * 1024;

/** A git call that failed, or whose output was larger than the limit. */
export class GitError extends Error {}

/** Runs git in `cwd` with the options of `git` and returns the result of the process. */
function spawnGit(
  cwd: string,
  args: readonly string[],
  opts: { input?: string | Buffer; maxBuffer?: number } = {},
) {
  return spawnSync("git", ["-c", "core.quotepath=off", ...args], {
    cwd,
    input: opts.input,
    maxBuffer: opts.maxBuffer ?? DEFAULT_MAX_BUFFER,
    windowsHide: true,
  });
}

/** Runs git and returns its exit code, or undefined when git did not run or was killed. */
export function gitExit(cwd: string, args: readonly string[]): number | undefined {
  const r = spawnGit(cwd, args);
  return r.error ? undefined : (r.status ?? undefined);
}

/** Runs git in `cwd` and returns its stdout. Throws `GitError` on a non-zero exit. */
export function git(
  cwd: string,
  args: readonly string[],
  opts: { input?: string | Buffer; maxBuffer?: number } = {},
): Buffer {
  const r = spawnGit(cwd, args, opts);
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

/** One object of a `cat-file --batch` answer. */
export interface GitObject {
  id: string;
  type: string;
  body: Buffer;
}

/**
 * Reads objects with one `git cat-file --batch` call, in the order of `specs`. A spec that git
 * cannot resolve gives undefined. The objects are parsed by their byte sizes, so no content byte
 * can act as a separator.
 */
export function batchObjects(cwd: string, specs: readonly string[]): (GitObject | undefined)[] {
  const out: (GitObject | undefined)[] = [];
  if (specs.length === 0) return out;
  const raw = git(cwd, ["cat-file", "--batch"], { input: `${specs.join("\n")}\n` });
  let at = 0;
  while (at < raw.length) {
    const eol = raw.indexOf(0x0a, at);
    const header = raw.subarray(at, eol).toString("utf8").split(" ");
    const [id, type, size] = header;
    if (type === "missing" || type === "ambiguous" || size === undefined) {
      out.push(undefined);
      at = eol + 1;
      continue;
    }
    const start = eol + 1;
    const end = start + Number(size);
    out.push({ id: id ?? "", type: type ?? "", body: raw.subarray(start, end) });
    at = end + 1; // Skip the LF after the content.
  }
  if (out.length !== specs.length) throw new GitError("git cat-file: object count mismatch");
  return out;
}

/** Reads git objects by id. A missing object is left out of the result. */
export function readObjects(cwd: string, ids: readonly string[]): Map<string, Buffer> {
  const out = new Map<string, Buffer>();
  for (const o of batchObjects(cwd, ids)) if (o) out.set(o.id, o.body);
  return out;
}

/** Reads one file of a tree-ish (`<rev>:<path>`, or `:<path>` for the index), or undefined. */
export function readRevFile(cwd: string, spec: string): Buffer | undefined {
  return batchObjects(cwd, [spec])[0]?.body;
}
