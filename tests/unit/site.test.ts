import { expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { SUBCOMMANDS } from "../../src/cli.ts";
import { SLOW_TEST_TIMEOUT_MS } from "./slow-test.ts";
import { makeTempDir } from "./temp.ts";

test(
  "the website lists the live commands and builds the same pages twice",
  () => {
    const out = makeTempDir("site");
    function generate() {
      execFileSync(process.execPath, ["scripts/generate-site.mjs", out]);
      return {
        home: readFileSync(join(out, "index.html"), "utf8"),
        api: readFileSync(join(out, "api/index.html"), "utf8"),
      };
    }
    try {
      const { home, api } = generate();
      expect(generate()).toEqual({ home, api });
      expect(home).toContain("npm i -g @danielsimonjr/repo-tools");
      expect(home).toContain("repo-tools map");
      expect(home).toContain('href="api/"');
      expect(api).toContain('href="../"');
      for (const page of [home, api]) {
        expect(page).toContain(
          'href="https://buymeacoffee.com/danielsimonjr" target="_blank" rel="noopener">Buy me a coffee</a>',
        );
        expect(page).not.toMatch(/(?:href|src)="\/|<script src=/);
      }
      expect(api.match(/<article>/g)).toHaveLength(SUBCOMMANDS.length);
      for (const command of SUBCOMMANDS) {
        expect(api).toContain(`<code>repo-tools ${command}</code>`);
      }
      expect(api).toContain("--api-entry=&lt;path&gt;");
      expect(api).toContain("Deprecated alias of map");
      expect(api).toContain("--include-tests");
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  },
  SLOW_TEST_TIMEOUT_MS,
);
