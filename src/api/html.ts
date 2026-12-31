/**
 * Writes the HTML pages of `repo-tools api` (design section 18.6). Each page is one self-contained
 * file. The text of the repository is escaped, and a link keeps its address only when the address
 * is relative or has a safe scheme.
 */
import { posix } from "node:path";
import { type Category, importLine } from "./markdown.ts";
import { type ApiSymbol, type Example, type ProjectMeta, pageOf, slugify } from "./model.ts";
import { INDEX_CSS, PAGE_CSS } from "./theme.ts";

/** The mark of a generated page. The run deletes an old page only when it has this mark. */
export const HTML_MARKER = '<meta name="generator" content="repo-tools api">';

/** Escapes text for HTML content and for an attribute value in double quotes. */
export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** Changes the address of a link in the text of a page. */
type Link = (href: string) => string;

const INLINE =
  /(`+)([\s\S]*?[^`])\1(?!`)|\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*|(?<![\w*])\*(?![\s*])([^*\n]*[^\s*])\*(?![\w*])/g;

/** Returns `href` when it is relative, a fragment, http, https or mailto. */
function safeHref(href: string): string | undefined {
  // A browser drops control characters and spaces before it reads the scheme.
  const bare = [...href].filter((c) => c > " " && c !== "\u007f").join("");
  const scheme = /^([^/?#]*?):/.exec(bare)?.[1]?.toLowerCase();
  return scheme === undefined || ["http", "https", "mailto"].includes(scheme) ? href : undefined;
}

/** Renders the inline Markdown of one line: code, links, bold and italic. */
export function inline(text: string, link: Link = (href) => href): string {
  let out = "";
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    out += escapeHtml(text.slice(last, m.index));
    last = m.index + m[0].length;
    const [all, , code, label, href, bold, italic] = m;
    if (code !== undefined) out += `<code>${escapeHtml(code.replace(/^ (.*) $/, "$1"))}</code>`;
    else if (label !== undefined && href !== undefined) {
      const safe = safeHref(href);
      const body = inline(label, link);
      out += safe === undefined ? body : `<a href="${escapeHtml(link(safe))}">${body}</a>`;
    } else if (bold !== undefined) out += `<strong>${inline(bold, link)}</strong>`;
    else if (italic !== undefined) out += `<em>${inline(italic, link)}</em>`;
    else out += escapeHtml(all);
  }
  return out + escapeHtml(text.slice(last));
}

const codeBlock = (code: string, language: string): string =>
  `<pre><code class="language-${escapeHtml(language)}">${escapeHtml(code)}</code></pre>`;

/** Renders text of more than one line: paragraphs, lists and fences. */
export function prose(text: string, link?: Link): string {
  const out: string[] = [];
  const parts = text.split(/^(`{3,})(\w*)[^\n]*\n([\s\S]*?)\n?^\1`*[ \t]*$/m);
  for (let i = 0; i < parts.length; i += 4) {
    for (const block of (parts[i] ?? "").split(/\n\s*\n/).filter((b) => b.trim())) {
      const lines = block.trim().split("\n");
      if (lines.every((line) => /^\s*[-*]\s+/.test(line))) {
        const items = lines.map(
          (line) => `<li>${inline(line.replace(/^\s*[-*]\s+/, ""), link)}</li>`,
        );
        out.push(`<ul>${items.join("\n")}</ul>`);
      } else out.push(`<p>${inline(lines.join(" "), link)}</p>`);
    }
    const code = parts[i + 3];
    if (code !== undefined) out.push(codeBlock(code, parts[i + 2] || "text"));
  }
  return out.join("\n");
}

const htmlPage = (sym: ApiSymbol): string => `exports/${pageOf(sym).replace(/\.md$/, ".html")}`;

const relativeTo = (from: string, to: string): string => posix.relative(posix.dirname(from), to);

const SEARCH_SCRIPT = `<script>
(() => {
  const input = document.getElementById("ref-search");
  if (!input) return;
  const status = document.getElementById("ref-status");
  const items = [...document.querySelectorAll("[data-search]")];
  const groups = [...document.querySelectorAll("[data-group]")];
  input.addEventListener("input", () => {
    const query = input.value.trim().toLowerCase();
    let count = 0;
    for (const item of items) {
      item.hidden = query !== "" && !item.dataset.search.includes(query);
      if (!item.hidden) count++;
    }
    for (const group of groups) group.hidden = !group.querySelector("[data-search]:not([hidden])");
    status.textContent = query ? (count ? count + " matches" : "No matches") : "";
  });
})();
</script>`;

const REVEAL_SCRIPT = `<script>
function revealSection() {
  const target = document.getElementById(location.hash.slice(1));
  for (let box = target?.closest("details"); box; box = box.parentElement.closest("details")) box.open = true;
}
window.addEventListener("hashchange", revealSection);
revealSection();
</script>`;

function shell(title: string, css: string, body: string, script: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
${HTML_MARKER}
<title>${escapeHtml(title)}</title>
<style>${css}</style>
</head>
<body>
<main>
${body}
</main>
${script}
</body>
</html>
`;
}

function indexShell(page: string, title: string, body: string, meta: ProjectMeta): string {
  const home = relativeTo(page, "index.html");
  const bar = `<nav class="topbar" aria-label="Main">
<a href="${home}">${escapeHtml(meta.name)}</a>
<a href="${home}">Reference home</a>
<a href="${relativeTo(page, "api/index.html")}">API index</a>
</nav>`;
  const foot = `<footer><span>${escapeHtml(meta.name)} API reference</span></footer>`;
  return shell(title, INDEX_CSS, `${bar}\n${body}\n${foot}`, SEARCH_SCRIPT);
}

const search = (label: string): string =>
  `<label for="ref-search">${label}</label><input id="ref-search" class="search-box" type="search"><p id="ref-status" class="status" role="status"></p>`;

const hero = (title: string, text = ""): string =>
  `<section class="hero"><h1>${escapeHtml(title)}</h1>${text ? `<p>${text}</p>` : ""}</section>`;

function install(meta: ProjectMeta): string {
  const name = escapeHtml(meta.packageName);
  const version = meta.version
    ? `<p class="version-note">This reference documents <code>${name}</code> ${escapeHtml(meta.version)}.</p>`
    : "";
  return `<section class="install" aria-label="Install"><h2>Install</h2><pre><code>npm install ${name}\nbun add ${name}</code></pre>${version}</section>`;
}

const describe = (sym: ApiSymbol): string =>
  sym.unverified
    ? "<em>Unverified: no doc comment</em>"
    : inline(sym.definition.split("\n\n")[0] ?? "");

const searchText = (sym: ApiSymbol): string =>
  escapeHtml(`${sym.name} ${sym.kind} ${sym.definition}`.replace(/\s+/g, " ").toLowerCase());

const categoryId = (category: Pick<Category, "entryId" | "slug">): string =>
  `cat-${slugify(category.entryId)}-${category.slug}`;

function homePage(categories: readonly Category[], meta: ProjectMeta): string {
  const count = categories.reduce((sum, c) => sum + c.symbols.length, 0);
  const rows = categories.map(
    (c) =>
      `<tr data-search="${escapeHtml(c.name.toLowerCase())}"><td><a href="exports/${c.entryId}/${c.slug}/index.html">${escapeHtml(c.name)}</a></td><td>${c.symbols.length}</td></tr>`,
  );
  const title = `${meta.name} API Reference`;
  const text = `${count} public exports of <strong>${escapeHtml(meta.packageName)}</strong> in ${categories.length} categories.`;
  const table = `<div class="table-wrap"><table><thead><tr><th>Category</th><th>Exports</th></tr></thead><tbody>${rows.join("\n")}</tbody></table></div>`;
  const body = `${hero(title, text)}\n${install(meta)}\n<h2 id="categories">Categories</h2>\n${search("Filter categories")}\n${table}`;
  return indexShell("index.html", title, body, meta);
}

function apiIndex(categories: readonly Category[], meta: ProjectMeta): string {
  const page = "api/index.html";
  const groups = categories.map((c) => {
    const items = c.symbols.map(
      (s) =>
        `<li data-search="${searchText(s)}"><a href="${relativeTo(page, htmlPage(s))}"><code>${escapeHtml(s.name)}</code></a> (${s.kind}) — ${describe(s)}</li>`,
    );
    return `<section data-group><h2 id="${categoryId(c)}">${escapeHtml(c.name)}</h2><ul>${items.join("\n")}</ul></section>`;
  });
  const title = `${meta.name} Public API Index`;
  const body = [hero(title), install(meta), search("Search the API reference"), ...groups];
  return indexShell(page, title, body.join("\n"), meta);
}

function categoryPage(category: Category, page: string, meta: ProjectMeta): string {
  const rows = category.symbols.map(
    (s) =>
      `<tr data-search="${searchText(s)}"><td><a href="${relativeTo(page, htmlPage(s))}"><code>${escapeHtml(s.name)}</code></a></td><td>${s.kind}</td><td>${describe(s)}</td></tr>`,
  );
  const table = `<div class="table-wrap"><table><thead><tr><th>Export</th><th>Kind</th><th>Description</th></tr></thead><tbody>${rows.join("\n")}</tbody></table></div>`;
  const text = `${category.symbols.length} public exports.`;
  const body = `${hero(category.name, text)}\n${search("Filter this category")}\n${table}`;
  return indexShell(page, `${category.name} — ${meta.name} Reference`, body, meta);
}

function exampleCells(example: Example, number: number): string {
  const cell = (kind: string, prompt: string, code: string): string =>
    `<div class="cell ${kind}"><span class="prompt">${prompt}</span><pre><code>${escapeHtml(code)}</code></pre></div>`;
  const has = example.output !== undefined && example.output !== null;
  const output = has ? cell("output", `Out[${number}]=`, String(example.output)) : "";
  const note =
    example.executed === false
      ? `<div class="not-executed">${has ? "Expected output (not executed during generation)" : "Not executed during generation"}</div>`
      : "";
  return `<div class="example">${cell("input", `In[${number}]:=`, example.input)}${output}${note}</div>`;
}

function examplesHtml(sym: ApiSymbol, link: Link): string {
  const out: string[] = [];
  if (sym.exampleImports) {
    out.push(`<p>Additional imports for these examples</p>${codeBlock(sym.exampleImports, "ts")}`);
  }
  let section = "";
  sym.examples.forEach((example, index) => {
    const heading = example.section ?? example.title ?? "";
    if (heading && heading !== section) {
      out.push(`<h3 id="example-${index + 1}">${inline(heading)}</h3>`);
      section = heading;
    }
    if (example.description) out.push(prose(example.description, link));
    out.push(exampleCells(example, index + 1));
  });
  return out.join("\n");
}

const folded = (label: string, code: string, count: number): string =>
  `<details><summary>${label} (${count})</summary>${codeBlock(code, "ts")}</details>`;

function detailsHtml(sym: ApiSymbol, link: Link): string {
  const { doc } = sym;
  const items = [
    ...(doc.deprecated ? [`<strong>Deprecated:</strong> ${inline(doc.deprecated, link)}`] : []),
    ...sym.details.map((d) => inline(d.replace(/^- /, ""), link)),
    ...doc.params.map((p) => `<strong>Param:</strong> ${inline(p, link)}`),
    ...(doc.returns ? [`<strong>Returns:</strong> ${inline(doc.returns, link)}`] : []),
    ...doc.throws.map((t) => `<strong>Throws:</strong> ${inline(t, link)}`),
  ];
  const list = items.length > 0 ? `<ul>${items.map((i) => `<li>${i}</li>`).join("\n")}</ul>\n` : "";
  return `${list}${folded("TypeScript signatures", sym.signatures.join("\n"), sym.signatures.length)}`;
}

function membersHtml(sym: ApiSymbol, link: Link): string {
  return sym.members
    .map((m) => {
      const lines = m.signatures.map(
        (s) => `<div class="member-sig"><code>${escapeHtml(s)}</code></div>`,
      );
      const text = m.summary ? inline(m.summary, link) : "<em>Unverified: no doc comment</em>";
      return `<div class="member-item" id="${escapeHtml(m.anchor)}">\n${lines.join("\n")}\n<p class="member-doc">${text}</p>\n</div>`;
    })
    .join("\n");
}

function seeAlsoHtml(sym: ApiSymbol, page: string, link: Link): string {
  const items = sym.seeAlso.map((ref) => {
    const label = `<code>${escapeHtml(ref.member ? `${ref.name}.${ref.member}` : ref.name)}</code>`;
    if (!ref.page) return `<li>${label}</li>`;
    const href = relativeTo(page, `exports/${ref.page.replace(/\.md$/, ".html")}`);
    return `<li><a href="${escapeHtml(href)}${ref.anchor ? `#${ref.anchor}` : ""}">${label}</a></li>`;
  });
  const text = sym.seeAlsoText ? prose(sym.seeAlsoText, link) : "";
  return `${text}${items.length > 0 ? `<ul class="related">${items.join("\n")}</ul>` : ""}`;
}

function referenceHtml(sym: ApiSymbol, meta: ProjectMeta, link: Link): string {
  const at = `<code>${escapeHtml(sym.sourceFile)}:${sym.sourceLine}</code>`;
  const url = `${meta.repository}/blob/${meta.sourceRef}/${sym.sourceFile}#L${sym.sourceLine}`;
  const source = meta.repository ? `<a href="${escapeHtml(url)}">${at}</a>` : at;
  const name = escapeHtml(sym.packageName);
  const lines = [
    `<strong>Package:</strong> <a href="https://www.npmjs.com/package/${name}"><code>${name}</code></a>`,
    `<strong>Kind:</strong> ${sym.kind} · <strong>Entry:</strong> <code>${escapeHtml(sym.subpath)}</code> · <strong>Source:</strong> ${source}`,
    ...(sym.surfaces ? [`<strong>Surfaces:</strong> ${inline(sym.surfaces, link)}`] : []),
    ...(sym.optionalDispatch
      ? [`<strong>Optional dispatch:</strong> ${inline(sym.optionalDispatch, link)}`]
      : []),
  ];
  return `<div class="metadata">${lines.map((line) => `<p>${line}</p>`).join("\n")}</div>`;
}

function symbolPage(sym: ApiSymbol, meta: ProjectMeta): string {
  const page = htmlPage(sym);
  // Hand-written text links to the Markdown pages, relative to the Markdown page of the symbol.
  const link: Link = (href) =>
    /^[a-z][a-z0-9+.-]*:/i.test(href) ? href : href.replace(/\.md(?=#|$)/, ".html");
  const imports = sym.otherImports ?? [];
  const parts: Array<[string, string]> = [
    [
      "Import",
      codeBlock(importLine(sym), "ts") +
        (imports.length > 0 ? folded("Other imports", imports.join("\n"), imports.length) : ""),
    ],
    ["Details", detailsHtml(sym, link)],
    ["Public Members", membersHtml(sym, link)],
    ["Examples", examplesHtml(sym, link)],
    ["See Also", seeAlsoHtml(sym, page, link)],
  ];
  const shown = parts.filter(([, html]) => html !== "");
  const sections = shown.map(
    ([title, html]) => `<section><h2 id="${slugify(title)}">${title}</h2>${html}</section>`,
  );
  sections.push(
    `<section><details><summary><h2 id="reference">Reference</h2></summary>${referenceHtml(sym, meta, link)}</details></section>`,
  );
  const nav = [...shown.map(([title]) => title), "Reference"].map(
    (title) => `<a href="#${slugify(title)}">${title}</a>`,
  );
  const definition = sym.definition ? prose(sym.definition, link) : "";
  const note = sym.unverified
    ? '<p class="unverified-note"><strong>Unverified:</strong> no doc comment in source.</p>'
    : "";
  const category = categoryId({ entryId: sym.entryId, slug: sym.categorySlug });
  const body = `<nav class="breadcrumb" aria-label="Breadcrumb"><a href="${relativeTo(page, "index.html")}">${escapeHtml(meta.name)} Reference</a> &rsaquo; <a href="${relativeTo(page, "api/index.html")}#${category}">${escapeHtml(sym.category)}</a> &rsaquo; ${escapeHtml(sym.name)}</nav>
<div class="symbol-layout">
<nav class="symbol-nav" aria-label="On this page"><strong>On this page</strong>${nav.join("\n")}</nav>
<article>
<h1>${escapeHtml(sym.name)}</h1>
<div class="usage"><code class="call">${escapeHtml(sym.callForm)}</code>${note}${definition}</div>
${sections.join("\n")}
</article>
</div>`;
  return shell(`${sym.name} — ${meta.name} Reference`, PAGE_CSS, body, REVEAL_SCRIPT);
}

/** Returns each HTML page by its path, relative to the HTML folder. */
export function htmlPages(categories: readonly Category[], meta: ProjectMeta): Map<string, string> {
  const pages = new Map([
    ["index.html", homePage(categories, meta)],
    ["api/index.html", apiIndex(categories, meta)],
  ]);
  for (const category of categories) {
    const page = `exports/${category.entryId}/${category.slug}/index.html`;
    pages.set(page, categoryPage(category, page, meta));
    for (const sym of category.symbols) pages.set(htmlPage(sym), symbolPage(sym, meta));
  }
  return pages;
}
