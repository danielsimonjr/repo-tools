/**
 * Test helper: the environment of a git child process that a test starts.
 *
 * A git call of a test must not read the git config of the machine that runs the test. A global
 * `core.hooksPath` runs the hooks of the machine on the commits of a scratch repository, a global
 * `init.templateDir` copies hooks into each new repository, and an identity or an `autocrlf` value
 * changes what the test sees. `isolatedGitEnv` points `GIT_CONFIG_GLOBAL` at an empty file and
 * turns the system config off, so a test gives the same result on each machine.
 *
 * The isolation holds for scratch repositories only. No test turns off a guard of a real
 * repository: a test that must read or change a global config (the `hooks` tests of the privacy
 * command) builds its own temporary home.
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { makeTempDir } from "./temp.ts";

/** The empty config file of this process, made on the first call. */
let emptyConfig: string | undefined;

/** The path of an empty git config file. The folder of the file is removed at exit. */
function emptyConfigFile(): string {
  if (emptyConfig === undefined) {
    const dir = makeTempDir("gitenv");
    mkdirSync(dir, { recursive: true });
    emptyConfig = join(dir, "gitconfig");
    writeFileSync(emptyConfig, "");
    process.on("exit", () => rmSync(dir, { recursive: true, force: true }));
  }
  return emptyConfig;
}

/**
 * Returns a copy of `base` (default: the environment of this process) in which git reads no
 * global config and no system config. A repository keeps its own local config.
 */
export function isolatedGitEnv(base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  return { ...base, GIT_CONFIG_GLOBAL: emptyConfigFile(), GIT_CONFIG_NOSYSTEM: "1" };
}
