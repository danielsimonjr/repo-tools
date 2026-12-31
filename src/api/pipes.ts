/**
 * Lets the synchronous TypeScript client run under Bun on macOS and Linux (design section 18.2).
 *
 * There the client reads and writes the pipes of its child process by their file descriptors, which
 * it takes from `child.stdout._handle.fd`. Node has that field and Bun has not. So under Bun the
 * child gets two named pipes in place of its standard streams, and the client gets their
 * descriptors. On Windows the client opens a named pipe itself, and no change is necessary.
 */
import type { ChildProcess, SpawnOptions } from "node:child_process";
import { closeSync, mkdtempSync, openSync, rmdirSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

type ChildProcessModule = typeof import("node:child_process");
type Spawn = (exe: string, args: readonly string[], options: SpawnOptions) => ChildProcess;

/** The part of a stream that the client uses, over one open file descriptor. */
function streamOf(fd: number): object {
  let open = true;
  return {
    _handle: { fd },
    pause() {},
    unref() {},
    destroy() {
      if (open) closeSync(fd);
      open = false;
    },
  };
}

/** Starts the child on two named pipes and gives the client the other ends. */
function spawnOnPipes(module: ChildProcessModule, spawn: Spawn): Spawn {
  return (exe, args, options) => {
    const dir = mkdtempSync(join(tmpdir(), "repo-tools-api-"));
    const [input, output] = [join(dir, "in"), join(dir, "out")];
    const made = module.spawnSync("mkfifo", ["-m", "600", input, output]);
    if (made.status !== 0) {
      rmdirSync(dir);
      throw new Error("cannot make the pipes to the compiler: 'mkfifo' failed");
    }
    // An open of one end waits for the other end, so a read-write descriptor holds each pipe.
    const holds = [openSync(input, "r+"), openSync(output, "r+")];
    const childEnds = [openSync(input, "r"), openSync(output, "w")] as const;
    const stdin = streamOf(openSync(input, "w"));
    const stdout = streamOf(openSync(output, "r"));
    try {
      const child = spawn(exe, args, { ...options, stdio: [...childEnds, "inherit"] });
      Object.defineProperties(child, { stdin: { value: stdin }, stdout: { value: stdout } });
      return child;
    } finally {
      // Only the child keeps its ends, so the client sees the end of the stream when it stops.
      for (const fd of [...holds, ...childEnds]) closeSync(fd);
      for (const path of [input, output]) unlinkSync(path);
      rmdirSync(dir);
    }
  };
}

/** Runs `start`, which starts the compiler, with the pipes that the runtime needs. */
export function withCompilerPipes<T>(start: () => T): T {
  if (process.versions.bun === undefined || process.platform === "win32") return start();
  // The client takes `spawn` from this module object at the time of the call.
  const module = process.getBuiltinModule("node:child_process") as ChildProcessModule;
  const spawn = module.spawn;
  module.spawn = spawnOnPipes(module, spawn as Spawn) as ChildProcessModule["spawn"];
  try {
    return start();
  } finally {
    module.spawn = spawn;
  }
}
