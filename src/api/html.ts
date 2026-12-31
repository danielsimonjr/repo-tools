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
    for (const group of groups) group.hidden = query !== "" && !group.querySelector("[data-search]:not([hidden])");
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
${body}
${script}
</body>
</html>
`;
}

/** A page with a header, a search field and a list: the frame of the MathTS reference. */
function indexPage(
  page: string,
  title: string,
  parts: { header: string; search: string; body: string; narrow?: boolean },
  meta: ProjectMeta,
): string {
  const npm = `https://www.npmjs.com/package/${escapeHtml(meta.packageName)}`;
  const links = [
    `<a href="${relativeTo(page, API_PAGE)}">API index</a>`,
    ...(meta.repository ? [`<a href="${escapeHtml(meta.repository)}">Source</a>`] : []),
    `<a href="${npm}">npm</a>`,
  ];
  const label = escapeHtml(parts.search);
  const body = `<div class="container${parts.narrow ? " narrow" : ""}">
<header>
${parts.header}
</header>
<main>
<input type="search" class="search-box" id="ref-search" aria-label="${label}" placeholder="${label}">
<p id="ref-status" class="status" role="status"></p>
${parts.body}
</main>
<footer><p>${links.join(" · ")}</p></footer>
</div>`;
  return shell(title, INDEX_CSS, body, SEARCH_SCRIPT);
}

const API_PAGE = "api/index.html";

/** The number of export names that the card of a category shows. */
const CARD_NAMES = 12;

const count = (n: number): string => n.toLocaleString("en-US");

/** True when the call form is a call. The call form of a type is only its kind and its name. */
const hasSyntax = (sym: ApiSymbol): boolean => sym.callForm.includes("(");

const describe = (sym: ApiSymbol): string =>
  sym.unverified
    ? '<span class="undocumented">No doc comment in the source.</span>'
    : inline(sym.definition.split("\n\n")[0] ?? "");

const searchText = (...text: string[]): string =>
  escapeHtml(text.join(" ").replace(/\s+/g, " ").toLowerCase());

const categoryPath = (category: Pick<Category, "entryId" | "slug">): string =>
  `exports/${category.entryId}/${category.slug}/index.html`;

/** The specifier that imports the exports of a category. */
function specifierOf(symbols: readonly ApiSymbol[]): string {
  const [first] = symbols;
  return first ? (/ from '(.*)';$/.exec(importLine(first))?.[1] ?? first.packageName) : "";
}

function homePage(categories: readonly Category[], meta: ProjectMeta): string {
  const total = categories.reduce((sum, c) => sum + c.symbols.length, 0);
  const name = escapeHtml(meta.name);
  const stat = (value: string, label: string): string =>
    `<div class="stat"><div class="stat-value">${value}</div><div class="stat-label">${label}</div></div>`;
  const stats = [
    stat(count(total), "Exports"),
    stat(count(categories.length), "Categories"),
    ...(meta.version ? [stat(`v${escapeHtml(meta.version)}`, "Version")] : []),
  ];
  const header = `<h1><span>${name}</span> API Reference</h1>
<p class="subtitle">Every public export of <code>${escapeHtml(meta.packageName)}</code>, grouped by category and linked to its reference page.</p>
<div class="stats">${stats.join("\n")}</div>
<div class="install"><code>npm install ${escapeHtml(meta.packageName)}</code><a href="${API_PAGE}">Public API index</a></div>`;
  const cards = categories.map((c) => {
    const names = c.symbols.map((s) => s.name);
    const more = names.length - CARD_NAMES;
    const shown = `${names.slice(0, CARD_NAMES).join(", ")}${more > 0 ? `, ... (+${count(more)} more)` : ""}`;
    return `<div class="cat-card" data-search="${searchText(c.name, ...names)}"><a href="${categoryPath(c)}">
<div class="cat-title">${escapeHtml(c.name)} <span class="count">${count(names.length)}</span></div>
<div class="cat-desc">${escapeHtml(specifierOf(c.symbols))}</div>
<div class="cat-funcs">${escapeHtml(shown)}</div>
</a></div>`;
  });
  const body = `<div class="categories">${cards.join("\n")}</div>`;
  const title = `${meta.name} API Reference`;
  return indexPage("index.html", title, { header, search: "Search exports", body }, meta);
}

function apiIndex(categories: readonly Category[], meta: ProjectMeta): string {
  const ids = [...new Set(categories.map((c) => c.entryId))];
  const total = categories.reduce((sum, c) => sum + c.symbols.length, 0);
  const row = (s: ApiSymbol): string =>
    `<div class="entry-row" data-search="${searchText(s.name, s.kind, s.definition)}"><a href="${relativeTo(API_PAGE, htmlPage(s))}"><code>${escapeHtml(s.name)}</code></a><span class="kind kind-${s.kind}">${s.kind}</span>${hasSyntax(s) ? `<span class="sig">${escapeHtml(s.callForm)}</span>` : ""}</div>`;
  const sections = ids.map((id) => {
    const list = categories.filter((c) => c.entryId === id);
    const size = list.reduce((sum, c) => sum + c.symbols.length, 0);
    const groups = list.map(
      (c) =>
        `<div data-group><h3 id="cat-${slugify(id)}-${c.slug}"><a href="${relativeTo(API_PAGE, categoryPath(c))}">${escapeHtml(c.name)}</a> <span class="count">${count(c.symbols.length)}</span></h3><div class="cat-rows">${c.symbols.map(row).join("\n")}</div></div>`,
    );
    const name = specifierOf(list.flatMap((c) => c.symbols));
    return `<section class="pkg" data-group><h2>${escapeHtml(name)} <span class="count">${count(size)}</span></h2>${groups.join("\n")}</section>`;
  });
  const header = `<h1><span>${escapeHtml(meta.name)}</span> Public API</h1>
<p class="subtitle">${count(total)} exports in ${count(categories.length)} categories.</p>
<p class="nav"><a href="${relativeTo(API_PAGE, "index.html")}">${escapeHtml(meta.name)} Reference</a></p>`;
  const parts = { header, search: "Search exports", body: sections.join("\n") };
  return indexPage(API_PAGE, `${meta.name} Public API`, parts, meta);
}

/** The groups of a category page, in the order of the page. */
const KIND_GROUPS: ReadonlyArray<readonly [ApiSymbol["kind"], string]> = [
  ["class", "Classes"],
  ["function", "Functions"],
  ["const", "Constants"],
  ["enum", "Enums"],
  ["namespace", "Namespaces"],
  ["interface", "Interfaces"],
  ["type", "Types"],
];

function categoryPage(category: Category, page: string, meta: ProjectMeta): string {
  const card = (s: ApiSymbol): string => {
    const call = hasSyntax(s);
    return `<div class="func-card" id="${escapeHtml(s.name)}" data-search="${searchText(s.name, s.kind, s.definition)}">
<div class="func-name"><a href="${relativeTo(page, htmlPage(s))}">${escapeHtml(s.name)}</a></div>
<div class="func-desc">${describe(s)}</div>
<div class="func-section-title">${call ? "Syntax" : "Import"}</div>
<div class="example">${escapeHtml(call ? s.callForm : importLine(s))}</div>
</div>`;
  };
  const groups = KIND_GROUPS.map(([kind, label]) => {
    const symbols = category.symbols.filter((s) => s.kind === kind);
    if (symbols.length === 0) return "";
    return `<section data-group><h2 class="cat-heading" id="kind-${kind}">${label} <span class="count">${count(symbols.length)}</span></h2>${symbols.map(card).join("\n")}</section>`;
  });
  const name = escapeHtml(category.name);
  const header = `<div class="breadcrumb"><a href="${relativeTo(page, "index.html")}">${escapeHtml(meta.name)} Reference</a> &rsaquo; ${name}</div>
<h1><span>${name}</span> (${count(category.symbols.length)})</h1>
<p class="nav"><a href="${relativeTo(page, API_PAGE)}">Public API index</a> · <code>${escapeHtml(specifierOf(category.symbols))}</code></p>`;
  const parts = {
    header,
    search: `Filter ${category.name}`,
    body: groups.filter(Boolean).join("\n"),
    narrow: true,
  };
  return indexPage(page, `${category.name} — ${meta.name} Reference`, parts, meta);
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
  return list.trimEnd();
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

/** Longer usage text and longer member lists start closed. */
const FOLD_USAGE_LINES = 6;
const FOLD_MEMBERS = 8;

function symbolPage(sym: ApiSymbol, meta: ProjectMeta): string {
  const page = htmlPage(sym);
  // Hand-written text links to the Markdown pages, relative to the Markdown page of the symbol.
  const link: Link = (href) =>
    /^[a-z][a-z0-9+.-]*:/i.test(href) ? href : href.replace(/\.md(?=#|$)/, ".html");
  const imports = sym.otherImports ?? [];
  const usage = sym.signatures.join("\n");
  // The order of the sections is the order of the MathTS reference.
  const parts: Array<{ title: string; html: string; fold?: boolean }> = [
    { title: "Import", html: codeBlock(importLine(sym), "ts") },
    {
      title: "Usage",
      html: codeBlock(usage, "ts"),
      fold: usage.split("\n").length > FOLD_USAGE_LINES,
    },
    { title: "Details", html: detailsHtml(sym, link) },
    { title: "Examples", html: examplesHtml(sym, link) },
    {
      title: "Public members",
      html: membersHtml(sym, link),
      fold: sym.members.length > FOLD_MEMBERS,
    },
    {
      title: "Other imports",
      html: imports.length > 0 ? codeBlock(imports.join("\n"), "ts") : "",
    },
    { title: "See also", html: seeAlsoHtml(sym, page, link) },
    { title: "Reference", html: referenceHtml(sym, meta, link), fold: true },
  ];
  const shown = parts.filter((part) => part.html !== "");
  const sections = shown.map(({ title, html, fold }) => {
    const heading = `<h2 id="${slugify(title)}">${title}</h2>`;
    return fold
      ? `<section><details><summary>${heading}</summary>${html}</details></section>`
      : `<section>${heading}${html}</section>`;
  });
  const nav = shown.map(({ title }) => `<a href="#${slugify(title)}">${title}</a>`);
  const definition = sym.definition ? prose(sym.definition, link) : "";
  const note = sym.unverified
    ? '<p class="unverified-note"><strong>Unverified:</strong> no doc comment in source.</p>'
    : "";
  const list = categoryPath({ entryId: sym.entryId, slug: sym.categorySlug });
  const body = `<main>
<nav class="breadcrumb" aria-label="Breadcrumb"><a href="${relativeTo(page, "index.html")}">${escapeHtml(meta.name)} Reference</a> &rsaquo; <a href="${relativeTo(page, list)}#${escapeHtml(sym.name)}">${escapeHtml(sym.category)}</a> &rsaquo; ${sym.kind}</nav>
<div class="symbol-layout">
<nav class="symbol-nav" aria-label="On this page"><strong>On this page</strong>${nav.join("\n")}</nav>
<article>
<h1>${escapeHtml(sym.name)}</h1>
<div class="usage"><code class="call">${escapeHtml(sym.callForm)}</code>${note}${definition}</div>
${sections.join("\n")}
</article>
</div>
</main>`;
  return shell(`${sym.name} — ${meta.name} Reference`, PAGE_CSS, body, REVEAL_SCRIPT);
}

/** Returns each HTML page by its path, relative to the HTML folder. */
export function htmlPages(categories: readonly Category[], meta: ProjectMeta): Map<string, string> {
  const pages = new Map([
    ["index.html", homePage(categories, meta)],
    [API_PAGE, apiIndex(categories, meta)],
  ]);
  for (const category of categories) {
    const page = categoryPath(category);
    pages.set(page, categoryPage(category, page, meta));
    for (const sym of category.symbols) pages.set(htmlPage(sym), symbolPage(sym, meta));
  }
  return pages;
}
