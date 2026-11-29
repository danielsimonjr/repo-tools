/**
 * An ambient declaration file is a compiler input, not an orphan.
 *
 * A `.d.ts` file with no top-level `import` or `export` is a script: the compiler reads it
 * through `include`, and no file imports it. `src/assets.d.ts` of this repository is one (it
 * types the `.wasm` imports). map gives such a file the `build-entry` disposition. A `.d.ts`
 * file with a top-level export that nothing imports stays an orphan, and the no-importer list
 * of F44 still lists both.
 */
import { afterAll, describe, expect, test } from "bun:test";
import { makeTree, removeTrees, runDepgraph } from "./tree.ts";

afterAll(removeTrees);

/** The disposition of `file` in file-inventory.json. */
function dispositionOf(inventory: string, file: string): string | undefined {
  const data = JSON.parse(inventory) as { files: { file: string; disposition: string }[] };
  return data.files.find((f) => f.file === file)?.disposition;
}

describe("map: ambient declaration files", () => {
  test("an ambient module declaration is not an orphan; an unimported module .d.ts is", async () => {
    const root = makeTree({
      "package.json": '{ "name": "ambient", "version": "1.0.0" }',
      "src/index.ts": "/** Entry. */\nexport const main = 1;\n",
      "src/assets.d.ts":
        'declare module "*.wasm" {\n  const path: string;\n  export default path;\n}\n',
      "src/globals.d.ts": "declare const BUILD_ID: string;\n",
      "src/dead.d.ts": "export interface Dead {\n  x: number;\n}\n",
    });
    const result = await runDepgraph(root);
    expect(result.code).toBe(0);
    const inventory = result.report("file-inventory.json");
    expect(dispositionOf(inventory, "src/assets.d.ts")).toBe("build-entry");
    expect(dispositionOf(inventory, "src/globals.d.ts")).toBe("build-entry");
    expect(dispositionOf(inventory, "src/dead.d.ts")).toBe("orphan");
    expect(result.stderr + result.stdout).not.toContain("- src/assets.d.ts");
    const unused = result.report("unused-analysis.md");
    expect(unused).toContain("`src/assets.d.ts`");
    expect(unused).toContain("`src/dead.d.ts`");
  });
});
