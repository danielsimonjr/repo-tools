/**
 * Writes the Markdown pages of `repo-tools api` (design section 18.4). The layout, the markers and
 * the member anchors are a contract: committed pages and the HTML writer depend on them.
 */
import { posix } from "node:path";
import { type ApiSymbol, type Example, type ProjectMeta, pageOf, type SeeAlso } from "./model.ts";

/** The first line of the generated part. A file without it is hand-written. */
export const BEGIN_MARKER = "<!-- BEGIN GENERATED (api-docs-gen) -->";
/** The last line of the generated part. */
export const END_MARKER = "<!-- END GENERATED -->";

/** The most characters of a description in a category table. */
const TABLE_TEXT = 140;

const UNVERIFIED = "*Unverified: no doc comment*";

/** One category of one entry, with its symbols in page order. */
export interface Category {
  entryId: string;
  name: string;
  slug: string;
  symbols: ApiSymbol[];
}

/** The two output places, relative to the root. */
export interface PagePlaces {
  markdownOut: string;
  apiIndexOut: string;
}

/** Returns `code` in a fence that is longer than each fence in it. */
export function fenced(code: string, language: string): string[] {
  const longest = Math.max(2, ...[...code.matchAll(/`{3,}/g)].map((m) => m[0].length));
  const fence = "`".repeat(longest + 1);
  return [`${fence}${language}`, code, fence];
}

/** Returns `code` as an inline code span, also when it holds a backtick. */
export function codeSpan(code: string): string {
  const text = code.replace(/\s*\n\s*/g, " ");
  if (!text.includes("`")) return `\`${text}\``;
  const longest = Math.max(...[...text.matchAll(/`+/g)].map((m) => m[0].length));
  const mark = "`".repeat(longest + 1);
  return `${mark} ${text} ${mark}`;
}

/** Returns the import line of an export. */
export function importLine(sym: ApiSymbol): string {
  const sub = sym.subpath === "." ? "" : `/${sym.subpath.replace(/^\.\//, "")}`;
  const names = sym.name === "default" ? "{ default as value }" : `{ ${sym.name} }`;
  return `import ${sym.typeOnly ? "type " : ""}${names} from '${sym.packageName}${sub}';`;
}

const sourceUrl = (sym: ApiSymbol, meta: ProjectMeta): string =>
  `${meta.repository}/blob/${meta.sourceRef}/${sym.sourceFile}#L${sym.sourceLine}`;

/** A link to the source, or plain code when the project names no repository. */
function sourceLink(label: string, sym: ApiSymbol, meta: ProjectMeta): string {
  return meta.repository ? `[\`${label}\`](${sourceUrl(sym, meta)})` : `\`${label}\``;
}

function seeAlsoLink(sym: ApiSymbol, ref: SeeAlso): string {
  const label = `\`${ref.member ? `${ref.name}.${ref.member}` : ref.name}\``;
  if (!ref.page) return label;
  const href = posix.relative(posix.dirname(pageOf(sym)), ref.page);
  return `[${label}](${href}${ref.anchor ? `#${ref.anchor}` : ""})`;
}

function exampleLines(examples: readonly Example[]): string[] {
  const lines: string[] = [];
  let section = "";
  examples.forEach((example, index) => {
    const heading = example.section ?? example.title ?? "";
    if (heading && heading !== section) lines.push(`### ${heading}`, "");
    section = heading || section;
    if (example.description) lines.push(example.description, "");
    lines.push(`**In[${index + 1}]:=**`, ...fenced(example.input, "ts"));
    if (example.output !== undefined && example.output !== null) {
      const note = example.executed === false ? " *(not executed)*" : "";
      lines.push(`**Out[${index + 1}]=**${note}`, ...fenced(String(example.output), "text"));
    } else if (example.executed === false) {
      lines.push("*Not executed during generation.*");
    }
    lines.push("");
  });
  return lines;
}

function detailLines(sym: ApiSymbol): string[] {
  const { doc } = sym;
  const bullets = [
    ...(doc.deprecated ? [`- **Deprecated:** ${doc.deprecated}`] : []),
    ...sym.details.map((d) => (d.startsWith("- ") ? d : `- ${d}`)),
    ...doc.params.map((p) => `- **Param:** ${p}`),
    ...(doc.returns ? [`- **Returns:** ${doc.returns}`] : []),
    ...doc.throws.map((t) => `- **Throws:** ${t}`),
  ];
  return [
    "## Details",
    "",
    ...bullets,
    ...(bullets.length > 0 ? [""] : []),
    "### TypeScript signatures",
    "",
    ...fenced(sym.signatures.join("\n"), "ts"),
    "",
  ];
}

function memberLines(sym: ApiSymbol): string[] {
  if (sym.members.length === 0) return [];
  const lines = ["## Public Members", ""];
  for (const member of sym.members) {
    lines.push(`<a id="${member.anchor}"></a>`);
    member.signatures.forEach((signature, index) => {
      const text = index > 0 ? "*Overload*" : member.summary || UNVERIFIED;
      lines.push(`- ${codeSpan(signature)} — ${text}`);
    });
  }
  return [...lines, ""];
}

/** Returns the page of one export. */
export function symbolPage(sym: ApiSymbol, meta: ProjectMeta, places: PagePlaces): string {
  const npm = `https://www.npmjs.com/package/${sym.packageName}`;
  const folder = posix.dirname(posix.join(places.markdownOut, pageOf(sym)));
  const at = `${sym.sourceFile}:${sym.sourceLine}`;
  const lines = [
    `[${meta.name} Reference](../../index.md) / [${sym.category}](index.md) / ${sym.name}`,
    "",
    `# ${sym.name}`,
    "",
    BEGIN_MARKER,
    "",
    `**Package:** [\`${sym.packageName}\`](${npm})`,
    "",
    `**Kind:** ${sym.kind} · **Entry:** \`${sym.subpath}\` · **Source:** ${sourceLink(at, sym, meta)}`,
    "",
    ...(sym.surfaces ? [`**Surfaces:** ${sym.surfaces}`, ""] : []),
    ...(sym.optionalDispatch ? [`**Optional dispatch:** ${sym.optionalDispatch}`, ""] : []),
    "**Usage**",
    "",
    ...fenced(sym.callForm, "ts"),
    "",
    ...(sym.unverified
      ? [
          "> **Unverified:** no doc comment in source.",
          ...(sym.definition ? [">", `> ${sym.definition.replaceAll("\n", "\n> ")}`] : []),
        ]
      : [sym.definition]),
    "",
    "## Import",
    "",
    ...fenced(importLine(sym), "ts"),
    "",
    ...(sym.otherImports?.length
      ? ["### Other imports", "", ...fenced(sym.otherImports.join("\n"), "ts"), ""]
      : []),
    ...detailLines(sym),
    ...memberLines(sym),
  ];
  if (sym.examples.length > 0) {
    lines.push("## Examples", "");
    if (sym.exampleImports) {
      lines.push("Additional imports for these examples", "");
      lines.push(...fenced(sym.exampleImports, "ts"), "");
    }
    lines.push(...exampleLines(sym.examples));
  }
  if (sym.seeAlsoText || sym.seeAlso.length > 0) {
    lines.push("## See Also", "");
    if (sym.seeAlsoText) lines.push(sym.seeAlsoText, "");
    if (sym.seeAlso.length > 0) {
      lines.push(sym.seeAlso.map((ref) => seeAlsoLink(sym, ref)).join(" · "), "");
    }
  }
  lines.push(
    "## Reference",
    "",
    `- [Public API index](${posix.relative(folder, places.apiIndexOut)})`,
    `- [${sym.category} category index](index.md)`,
    `- [\`${sym.packageName}\` on npm](${npm})`,
    `- Source ${sourceLink(at.replace(/:(\d+)$/, "#L$1"), sym, meta)}`,
    "",
    END_MARKER,
    "",
  );
  return lines.join("\n");
}

/** Returns the index page of one category. */
export function categoryPage(category: Category, meta: ProjectMeta): string {
  const rows = category.symbols.map((s) => {
    const text = s.unverified ? UNVERIFIED : s.definition.replace(/\s*\n\s*/g, " ");
    const cell = text.replaceAll("|", "\\|").slice(0, TABLE_TEXT);
    return `| [\`${s.name}\`](${s.fileSlug}.md) | ${s.kind} | ${cell} |`;
  });
  return [
    `[${meta.name} Reference](../../index.md) / ${category.name}`,
    "",
    `# ${category.name}`,
    "",
    BEGIN_MARKER,
    "",
    `${category.symbols.length} public exports in category **${category.name}**.`,
    "",
    "| Export | Kind | Description |",
    "| --- | --- | --- |",
    ...rows,
    "",
    END_MARKER,
    "",
  ].join("\n");
}

function installLines(meta: ProjectMeta): string[] {
  return [
    "## Install",
    "",
    "```sh",
    `npm install ${meta.packageName}`,
    `bun add ${meta.packageName}`,
    "```",
    "",
    ...(meta.version
      ? [
          `This reference documents \`${meta.packageName}\` ${meta.version} (from package.json).`,
          "",
        ]
      : []),
  ];
}

/** Returns the index page of the whole reference. It records the ref of the source links. */
export function rootPage(categories: readonly Category[], meta: ProjectMeta): string {
  const symbols = categories.flatMap((c) => c.symbols);
  const unverified = symbols.filter((s) => s.unverified).length;
  return [
    `# ${meta.name} API Reference`,
    "",
    BEGIN_MARKER,
    `<!-- source-ref: ${meta.sourceRef} -->`,
    "",
    `Public API reference for **${meta.packageName}** (${symbols.length} exports across ${categories.length} categories; ${symbols.length - unverified} documented, ${unverified} unverified).`,
    "",
    ...installLines(meta),
    "## Categories",
    "",
    "| Category | Exports |",
    "| --- | ---: |",
    ...categories.map(
      (c) => `| [${c.name}](${c.entryId}/${c.slug}/index.md) | ${c.symbols.length} |`,
    ),
    "",
    END_MARKER,
    "",
  ].join("\n");
}

/** Returns the list of every export, by category. */
export function apiIndexPage(
  categories: readonly Category[],
  meta: ProjectMeta,
  places: PagePlaces,
): string {
  const count = categories.reduce((sum, c) => sum + c.symbols.length, 0);
  const folder = posix.relative(posix.dirname(places.apiIndexOut), places.markdownOut);
  const lines = [
    `# ${meta.name} Public API Index`,
    "",
    BEGIN_MARKER,
    "",
    `Package: [\`${meta.packageName}\`](https://www.npmjs.com/package/${meta.packageName}) · ${count} public exports.`,
    "",
    ...installLines(meta),
  ];
  for (const category of categories) {
    lines.push(`## ${category.name}`, "");
    for (const s of category.symbols) {
      const text = s.unverified ? UNVERIFIED : s.definition.replace(/\s*\n\s*/g, " ");
      lines.push(`- [\`${s.name}\`](${posix.join(folder, pageOf(s))}) (${s.kind}) — ${text}`);
    }
    lines.push("");
  }
  return [...lines, END_MARKER, ""].join("\n");
}
