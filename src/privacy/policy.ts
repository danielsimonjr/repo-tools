/**
 * The policy of the hook commands (design section 10.5): what a finding does, from the
 * visibility of the remote repository.
 *
 * An unknown visibility counts as public: the check fails closed. A remote that is a local path
 * gets `localRemoteVisibility` (default private).
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { configFolder, type PrivacyConfig } from "./config.ts";
import { categoryOf, type Finding } from "./rules.ts";

/** The visibility of a remote repository. */
export type Visibility = "public" | "private" | "unknown";

/** A remote URL: a network URL with its GitHub owner and repository, or a local path. */
export type RemoteKind =
  | { kind: "local" }
  | { kind: "github"; owner: string; repo: string }
  | { kind: "other" };

/** Classifies a remote URL. A scp-like `host:path` and a URL with a scheme are network remotes. */
export function classifyRemote(url: string): RemoteKind {
  const u = url.trim();
  if (/^file:/i.test(u)) return { kind: "local" };
  const gh =
    /^(?:[a-z+]+:\/\/(?:[^@/]+@)?(?:www\.)?github\.com(?::\d+)?\/|(?:[^@/]+@)?github\.com:)([^/]+)\/([^/]+?)(?:\.git)?\/?$/i.exec(
      u,
    );
  if (gh?.[1] && gh[2]) return { kind: "github", owner: gh[1], repo: gh[2] };
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(u)) return { kind: "other" };
  // A scp-like address has a colon before the first slash, and more than one letter before it
  // (`C:` is a Windows drive).
  const colon = u.indexOf(":");
  const slash = u.search(/[\\/]/);
  if (colon > 1 && (slash === -1 || colon < slash)) return { kind: "other" };
  return { kind: "local" };
}

interface CacheFile {
  [key: string]: { visibility: Visibility; at: number };
}

/**
 * The time to live of a cached answer. "public" keeps for long: a stale "public" only blocks
 * more. "private" keeps for a short time, so a repository made public is judged public soon.
 * "unknown" is never cached.
 */
function ttlSeconds(v: Visibility, config: PrivacyConfig): number {
  if (v === "public") return config.visibilityCacheSeconds;
  return v === "private" ? config.visibilityCachePrivateSeconds : 0;
}

/** Returns the visibility cache path. */
export function cachePath(config: PrivacyConfig, env: NodeJS.ProcessEnv = process.env): string {
  return config.visibilityCacheFile || join(configFolder(env), "privacy-visibility.json");
}

function readCache(path: string): CacheFile {
  try {
    const raw = JSON.parse(readFileSync(path, "utf8")) as unknown;
    return typeof raw === "object" && raw !== null ? (raw as CacheFile) : {};
  } catch {
    return {};
  }
}

/**
 * Returns the visibility of a GitHub repository: from the cache when the entry is younger than
 * the time to live, else from the provider command. A known answer is written to the cache; an
 * unknown answer is not, so the next push asks again.
 */
export function githubVisibility(
  owner: string,
  repo: string,
  config: PrivacyConfig,
  env: NodeJS.ProcessEnv = process.env,
  now = Date.now(),
): Visibility {
  const file = cachePath(config, env);
  const key = `github.com/${owner}/${repo}`.toLowerCase();
  const cache = readCache(file);
  const hit = cache[key];
  // An entry stamped in the future (a clock that moved back, or an edited file) is not trusted.
  const age = hit === undefined ? -1 : now - hit.at;
  if (hit && age >= 0 && age < ttlSeconds(hit.visibility, config) * 1000) return hit.visibility;
  const [cmd, ...args] = config.visibilityCommand.map((a) =>
    a.replaceAll("{owner}", owner).replaceAll("{repo}", repo),
  );
  const r = spawnSync(cmd ?? "", args, {
    timeout: config.commandTimeoutMs,
    windowsHide: true,
    env,
    encoding: "utf8",
  });
  const answer = r.status === 0 ? String(r.stdout).trim().toLowerCase() : "";
  const visibility: Visibility =
    answer === "public"
      ? "public"
      : answer === "private" || answer === "internal"
        ? "private"
        : "unknown";
  if (ttlSeconds(visibility, config) > 0) {
    try {
      mkdirSync(dirname(file), { recursive: true });
      const tmp = `${file}.${process.pid}.tmp`;
      writeFileSync(
        tmp,
        `${JSON.stringify({ ...cache, [key]: { visibility, at: now } }, null, 2)}\n`,
      );
      renameSync(tmp, file);
    } catch {
      // A cache that cannot be written costs one more provider call next time, nothing more.
    }
  }
  return visibility;
}

/** Returns the visibility of a remote URL. */
export function remoteVisibility(
  url: string,
  config: PrivacyConfig,
  env: NodeJS.ProcessEnv = process.env,
): Visibility {
  const remote = classifyRemote(url);
  if (remote.kind === "local") return config.localRemoteVisibility;
  if (remote.kind === "other") return "unknown";
  return githubVisibility(remote.owner, remote.repo, config, env);
}

/** Splits findings into the ones that block and the ones that warn. */
export function applyPolicy(
  findings: readonly Finding[],
  config: PrivacyConfig,
  visibility: Visibility,
): { block: Finding[]; warn: Finding[] } {
  const block: Finding[] = [];
  const warn: Finding[] = [];
  for (const f of findings) {
    const action = config.policy[categoryOf(f.rule)];
    const blocks = action === "block" || (action === "visibility" && visibility !== "private");
    (blocks ? block : warn).push(f);
  }
  return { block, warn };
}
