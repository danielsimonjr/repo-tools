/**
 * The privacy config file (design section 10.3). One JSON file holds every setting. Each setting
 * has one default, in `DEFAULT_PRIVACY_CONFIG`.
 */
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { CATEGORIES, DEFAULT_RULE_OPTIONS, type RuleCategory, type RuleOptions } from "./rules.ts";

/** What a finding of one category does. `visibility` blocks on a public remote and warns otherwise. */
export type Action = "block" | "warn" | "visibility";

/** The full privacy config. */
export interface PrivacyConfig {
  rules: RuleOptions;
  /** The action of each category. */
  policy: Record<RuleCategory, Action>;
  /** Denylist files. A relative path is read from the scanned repository (index or commit). */
  denylistFiles: string[];
  /** The fewest denylist hashes that `scan` accepts. 0 turns the floor off. */
  denylistFloor: number;
  /** The tracked accept-list of commit-message findings, relative to the repository root. */
  acceptedHistoryFile: string;
  /** The tracked accept-list of file findings, relative to the repository root. */
  acceptFile: string;
  /** The visibility provider: argv; `{owner}` and `{repo}` are replaced in each element. */
  visibilityCommand: string[];
  /** The visibility of a remote that is a local path: `private` or `public`. */
  localRemoteVisibility: "private" | "public";
  /** The visibility cache file. Empty means `<config folder>/privacy-visibility.json`. */
  visibilityCacheFile: string;
  /** The time to live of a cached "public" answer, in seconds. A stale "public" only blocks more. */
  visibilityCacheSeconds: number;
  /** The time to live of a cached "private" answer, in seconds. 0 never caches "private". */
  visibilityCachePrivateSeconds: number;
  /** The time limit of the visibility command, in milliseconds. */
  commandTimeoutMs: number;
  /**
   * A tracked file larger than this is a `binary` finding (scan). An added binary file larger
   * than this is an `unscanned` finding (hooks): content over a limit never counts as clean.
   */
  maxFileBytes: number;
  /** The largest diff output that a hook command reads. A larger diff refuses with exit 2: never clean. */
  maxDiffBytes: number;
  /** The command that the hook files run. */
  hookCommand: string;
  /** The machine hook folder. Empty means `<home>/.config/repo-tools/git-hooks`. */
  hooksDir: string;
}

/** The defaults. The config file overrides each top-level key, and each key of `rules`/`policy`. */
export const DEFAULT_PRIVACY_CONFIG: PrivacyConfig = {
  rules: DEFAULT_RULE_OPTIONS,
  policy: {
    secret: "block",
    "user-path": "visibility",
    email: "visibility",
    "session-url": "visibility",
    denylist: "visibility",
    binary: "visibility",
    unscanned: "block",
  },
  denylistFiles: [],
  denylistFloor: 0,
  acceptedHistoryFile: "",
  acceptFile: ".privacy-accept",
  visibilityCommand: ["gh", "api", "repos/{owner}/{repo}", "--jq", ".visibility"],
  localRemoteVisibility: "private",
  visibilityCacheFile: "",
  visibilityCacheSeconds: 86_400,
  visibilityCachePrivateSeconds: 300,
  commandTimeoutMs: 10_000,
  maxFileBytes: 5 * 1024 * 1024,
  maxDiffBytes: 256 * 1024 * 1024,
  hookCommand: "repo-tools",
  hooksDir: "",
};

/** The environment variable that names the config file. */
export const CONFIG_ENV = "REPO_TOOLS_PRIVACY_CONFIG";

/** Returns the home folder: `HOME`, then `USERPROFILE`, then the OS value. */
export function homeDir(env: NodeJS.ProcessEnv = process.env): string {
  return env.HOME || env.USERPROFILE || homedir();
}

/** Returns the machine config folder `<home>/.config/repo-tools`. */
export function configFolder(env: NodeJS.ProcessEnv = process.env): string {
  return join(homeDir(env), ".config", "repo-tools");
}

/** Returns the config path: the flag, then `REPO_TOOLS_PRIVACY_CONFIG`, then the default. */
export function configPath(flag: string | undefined, env: NodeJS.ProcessEnv = process.env): string {
  return flag || env[CONFIG_ENV] || join(configFolder(env), "privacy.json");
}

/** A config file that exists but cannot be read or parsed. The hook commands exit 2 on it. */
export class ConfigError extends Error {}

const isStringArray = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((s) => typeof s === "string");
const isCount = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;

/** Merges a parsed JSON object over the defaults. Throws `ConfigError` on a bad key or value. */
export function mergeConfig(
  raw: unknown,
  base: PrivacyConfig = DEFAULT_PRIVACY_CONFIG,
): PrivacyConfig {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new ConfigError("the config is not a JSON object");
  }
  const out: PrivacyConfig = { ...base, rules: { ...base.rules }, policy: { ...base.policy } };
  for (const [key, value] of Object.entries(raw)) {
    const bad = () => new ConfigError(`bad value for '${key}'`);
    switch (key) {
      case "rules": {
        if (typeof value !== "object" || value === null) throw bad();
        for (const [k, v] of Object.entries(value)) {
          if (k === "copyrightLines") {
            if (typeof v !== "boolean") throw new ConfigError(`bad value for 'rules.${k}'`);
            out.rules.copyrightLines = v;
          } else if (
            k === "allowedEmails" ||
            k === "owners" ||
            k === "attributionFiles" ||
            k === "attributionJsonKeys"
          ) {
            if (!isStringArray(v)) throw new ConfigError(`bad value for 'rules.${k}'`);
            if (k === "allowedEmails") {
              for (const s of v) {
                try {
                  new RegExp(s);
                } catch {
                  throw new ConfigError("bad regular expression in 'rules.allowedEmails'");
                }
              }
            }
            out.rules[k] = v;
          } else throw new ConfigError(`unknown key 'rules.${k}'`);
        }
        break;
      }
      case "policy": {
        if (typeof value !== "object" || value === null) throw bad();
        for (const [k, v] of Object.entries(value)) {
          if (!CATEGORIES.includes(k as RuleCategory)) {
            throw new ConfigError(`unknown key 'policy.${k}'`);
          }
          if (v !== "block" && v !== "warn" && v !== "visibility") {
            throw new ConfigError(`bad value for 'policy.${k}'`);
          }
          out.policy[k as RuleCategory] = v;
        }
        break;
      }
      case "denylistFiles":
      case "visibilityCommand":
        if (!isStringArray(value) || (key === "visibilityCommand" && value.length === 0))
          throw bad();
        out[key] = value;
        break;
      case "denylistFloor":
      case "visibilityCacheSeconds":
      case "visibilityCachePrivateSeconds":
      case "commandTimeoutMs":
      case "maxFileBytes":
      case "maxDiffBytes":
        if (!isCount(value)) throw bad();
        out[key] = value;
        break;
      case "acceptedHistoryFile":
      case "acceptFile":
      case "visibilityCacheFile":
      case "hooksDir":
      case "hookCommand":
        if (typeof value !== "string") throw bad();
        out[key] = value;
        break;
      case "localRemoteVisibility":
        if (value !== "private" && value !== "public") throw bad();
        out[key] = value;
        break;
      default:
        throw new ConfigError(`unknown key '${key}'`);
    }
  }
  return out;
}

/**
 * Loads the config. A missing file gives the defaults. A file that exists but cannot be read or
 * parsed throws `ConfigError`: the caller refuses the commit or the push.
 */
export function loadPrivacyConfig(path: string): { config: PrivacyConfig; found: boolean } {
  if (!existsSync(path)) return { config: DEFAULT_PRIVACY_CONFIG, found: false };
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    throw new ConfigError(`cannot read the config file ${path}`);
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/^\ufeff/, ""));
  } catch {
    throw new ConfigError(`the config file ${path} is not valid JSON`);
  }
  try {
    return { config: mergeConfig(raw), found: true };
  } catch (e) {
    throw new ConfigError(`${path}: ${(e as Error).message}`);
  }
}
