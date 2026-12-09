import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { noticeText, readNoticeConfig } from "../../scripts/notice.ts";

const ROOT = join(import.meta.dir, "..", "..");

describe("NOTICE", () => {
  it("is the text that scripts/notice.ts generates", () => {
    const current = readFileSync(join(ROOT, "NOTICE"), "utf8").replace(/\r\n/g, "\n");
    expect(current).toBe(noticeText(ROOT));
  });

  it("names every devDependency that is not on the dev-only list", () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
    const config = readNoticeConfig(ROOT);
    const listed = new Set([...config.bundled, ...config.devOnly]);
    const missing = Object.keys(pkg.devDependencies).filter((name) => !listed.has(name));
    expect(missing).toEqual([]);
  });

  it("holds the license text of each bundled package", () => {
    const notice = noticeText(ROOT);
    for (const name of readNoticeConfig(ROOT).bundled) {
      expect(notice).toContain(`This product bundles ${name} `);
    }
    expect(notice).toContain("BSD-3-Clause");
  });
});
