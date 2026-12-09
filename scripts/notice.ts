// Writes NOTICE: the hand-written head (scripts/notice-head.txt), then one section for each package
// that dist/cli.js and the compiled executables bundle (scripts/notice-packages.json). Each section
// holds the license text of the installed package, so NOTICE follows the lockfile.
// Usage: bun scripts/notice.ts [--check]   (--check exits 1 when NOTICE differs)
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** The package lists of scripts/notice-packages.json. */
export interface NoticeConfig {
  /** Packages whose code or .wasm files ship in dist/cli.js or the executables. */
  bundled: string[];
  /** devDependencies that ship nothing (build, lint and type tools). */
  devOnly: string[];
}

/** Reads scripts/notice-packages.json under `root`. */
export function readNoticeConfig(root: string): NoticeConfig {
  return JSON.parse(readFileSync(join(root, "scripts", "notice-packages.json"), "utf8"));
}

function licenseText(dir: string): string {
  const file = readdirSync(dir).find((f) => /^(licen[cs]e|copying)(\.(md|txt))?$/i.test(f));
  if (!file) throw new Error(`no license file in ${dir}`);
  return readFileSync(join(dir, file), "utf8").replace(/\r\n/g, "\n").trim();
}

/** Returns the NOTICE text: the head, then one section with the license of each bundled package. */
export function noticeText(root: string): string {
  const head = readFileSync(join(root, "scripts", "notice-head.txt"), "utf8")
    .replace(/\r\n/g, "\n")
    .trimEnd();
  const sections = readNoticeConfig(root).bundled.map((name) => {
    const dir = join(root, "node_modules", name);
    if (!existsSync(dir)) throw new Error(`${name} is not installed: run bun install`);
    const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    return `This product bundles ${name} ${pkg.version} in dist/cli.js and in the compiled executables. ${name} is under the ${pkg.license} license:\n\n---\n\n${licenseText(dir)}`;
  });
  return `${[head, ...sections].join("\n\n")}\n`;
}

if (import.meta.main) {
  const root = join(import.meta.dir, "..");
  const want = noticeText(root);
  const path = join(root, "NOTICE");
  if (process.argv.includes("--check")) {
    const have = readFileSync(path, "utf8").replace(/\r\n/g, "\n");
    if (have !== want) {
      console.error("NOTICE is stale: run bun scripts/notice.ts");
      process.exit(1);
    }
  } else {
    writeFileSync(path, want);
  }
}
