/** Build the command reference from the same registry and help as the shipped CLI. */
import { readFileSync } from "node:fs";
import pkg from "../package.json" with { type: "json" };
import { main, SUBCOMMANDS } from "../src/cli.ts";
import { writeSite } from "./site.mjs";

const github = pkg.repository.url.replace(/^git\+|\.git$/g, "");
const readme = readFileSync("README.md", "utf8").replaceAll("\r\n", "\n");
const install = readme.match(/^### npm package\n[\s\S]*?^```sh\n([\s\S]+?)\n```/m)?.[1];
const map = readme.match(/^repo-tools map$/m)?.[0];
const cycles = readme.match(/^repo-tools query cycles$/m)?.[0];
if (!install || !map || !cycles)
  throw new Error("Check the README installation and query examples");

const entries = [];
for (const command of SUBCOMMANDS) {
  let output = "";
  const code = await main([command, "--help"], {
    stdout: (text) => {
      output += text;
    },
    stderr: (text) => {
      throw new Error(text);
    },
  });
  const name = `repo-tools ${command}`;
  const prefix = `${name}: `;
  const [heading, ...usage] = output.trim().split("\n");
  if (code || !heading.startsWith(prefix) || !usage.join("").trim()) {
    throw new Error(`Missing help for ${name}`);
  }
  entries.push({
    group: "Subcommands",
    name,
    description: heading.slice(prefix.length),
    signature: usage.join("\n").trim(),
    href: `${github}/blob/main/src/cli.ts`,
  });
}

writeSite(process.argv[2] ?? "site", {
  name: "repo-tools",
  pitch: pkg.description,
  github,
  docs: `${github}/blob/main/docs/README.md`,
  npm: `https://www.npmjs.com/package/${pkg.name}`,
  features: [
    [
      "Dependency graphs",
      "Map the files in a repository. Query the graph to find cycles and dependents.",
    ],
    ["Documentation", "Check documentation against the source. Find missing doc comments."],
    ["Privacy", "Scan staged changes and outgoing commits for secrets and private paths."],
  ],
  install,
  quickStart: `# From the root of a repository\n${map}\n${cycles}`,
  entries,
});
