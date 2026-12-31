/** The style sheets of the HTML pages: one light and one dark palette, and no external file. */

const LIGHT = `--bg: #f2f4f8; --surface: #eff0f1; --surface-active: #d6d8da; --border: #c5c7c9;
  --text: #222; --text-strong: #000; --text2: #5e5e5e; --accent: #1f70c2; --focus: #3584e4;
  --green: #108024; --purple: #572be7; --orange: #a55c0e; --pink: #be3989; --red: #cf222e;
  --code-bg: #eff0f1; color-scheme: light;`;

const DARK = `--bg: #2b2e33; --surface: #1e2024; --surface-active: #5d5d6a; --border: #9096a2;
  --text: #f5f5f5; --text-strong: #fff; --text2: #dddddd; --accent: #00aff4; --focus: #4c97f2;
  --green: #6cff87; --purple: #a280ff; --orange: #e07d13; --pink: #ff4db8; --red: #ff6b6b;
  --code-bg: #1e2024; color-scheme: dark;`;

const THEME_CSS = `:root { ${LIGHT} }
@media (prefers-color-scheme: dark) { :root { ${DARK} } }
* { margin: 0; padding: 0; box-sizing: border-box; }
html { scroll-behavior: smooth; }
body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Noto Sans', Helvetica, Arial, sans-serif, 'Apple Color Emoji', 'Segoe UI Emoji'; font-size: 16px; background: var(--bg); color: var(--text); line-height: 1.6; }
h1, h2, h3 { line-height: 1.2; color: var(--text-strong); }
a { color: var(--accent); text-decoration: none; }
a:hover { text-decoration: underline; }
*:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
code, pre { font-family: Menlo, Monaco, Consolas, 'Courier New', monospace; }
code { background: var(--code-bg); padding: 0.2em 0.4em; border-radius: 0.8em; font-size: 0.875rem; }
`;

/** The style of the home page, the API index and the category pages. */
export const INDEX_CSS = `${THEME_CSS}
.container { max-width: 1200px; margin: 0 auto; padding: 2rem; overflow-wrap: anywhere; }
.container.narrow { max-width: 960px; }
header { border-bottom: 1px solid var(--border); padding-bottom: 1.5rem; margin-bottom: 1.5rem; }
h1 { font-size: 2rem; font-weight: 600; }
h1 span { color: var(--accent); }
.breadcrumb, .nav { font-size: 0.9rem; color: var(--text2); margin: 0.5rem 0; }
.subtitle { color: var(--text2); margin-top: 0.5rem; }
.stats { display: flex; gap: 1rem 2rem; margin-top: 1rem; flex-wrap: wrap; }
.stat { border: 1px solid var(--border); border-radius: 0.8em; padding: 1rem 1.5rem; }
.stat-value { font-size: 1.5rem; font-weight: 700; color: var(--accent); }
.stat-label { font-size: 0.85rem; color: var(--text2); }
.install { margin-top: 1.25rem; display: flex; gap: 1rem; flex-wrap: wrap; align-items: center; font-size: 0.9rem; }
.install code { font-size: 0.95rem; padding: 0.5rem 0.9rem; border: 1px solid var(--border); }
.search-box { width: 100%; padding: 0.75rem 1rem; font-size: 1rem; background: var(--bg); border: 1px solid var(--border); border-radius: 0.8em; color: var(--text); }
.search-box:focus { outline: 1px solid var(--accent); border-color: var(--accent); }
.status { min-height: 1.5rem; margin: 0.25rem 0 0.75rem; font-size: 0.85rem; color: var(--text2); }
.categories { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 350px), 1fr)); gap: 1rem; }
.cat-card { border: 1px solid var(--border); border-radius: 0.8em; padding: 1.25rem; transition: border-color 0.2s; min-width: 0; }
.cat-card:hover { border-color: var(--accent); background: var(--surface); }
.cat-card a { display: block; color: var(--text); text-decoration: none; }
.cat-title { font-size: 1.1rem; font-weight: 600; display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; }
.count { background: var(--surface-active); color: var(--text-strong); font-size: 0.75rem; padding: 0.15rem 0.5rem; border-radius: 12px; font-weight: 700; white-space: nowrap; }
.cat-desc { color: var(--text2); font-size: 0.85rem; margin-top: 0.5rem; }
.cat-funcs { color: var(--text2); font-size: 0.8rem; margin-top: 0.75rem; font-family: Menlo, Monaco, Consolas, 'Courier New', monospace; }
.cat-heading { font-size: 1.2rem; margin: 1.75rem 0 0.75rem; padding-bottom: 0.25rem; border-bottom: 1px solid var(--border); }
.func-card { border: 1px solid var(--border); border-radius: 0.8em; padding: 1.25rem; margin-bottom: 1rem; }
.func-card:target { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent); }
.func-name { font-size: 1.15rem; font-weight: 700; font-family: Menlo, Monaco, Consolas, 'Courier New', monospace; }
.func-name a { color: var(--purple); }
.func-desc { margin: 0.5rem 0; }
.func-section-title { font-size: 0.8rem; font-weight: 700; text-transform: uppercase; color: var(--text2); letter-spacing: 0.05em; margin: 0.75rem 0 0.25rem; }
.example { background: var(--code-bg); border: 1px solid var(--border); padding: 10px; border-radius: 0.8em; font-family: Menlo, Monaco, Consolas, 'Courier New', monospace; font-size: 0.875rem; white-space: pre-wrap; }
.undocumented { color: var(--text2); font-style: italic; }
.pkg { background: var(--surface); border: 1px solid var(--border); border-radius: 0.8em; padding: 1.25rem 1.5rem; margin-bottom: 1.25rem; }
.pkg h2 { font-size: 1.25rem; font-weight: 600; }
.pkg h3 { font-size: 1rem; margin: 1rem 0 0.4rem; }
.cat-rows { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 340px), 1fr)); gap: 0.35rem 1rem; }
.entry-row { font-size: 0.88rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.kind { color: var(--text2); font-size: 0.72rem; margin-left: 0.4rem; text-transform: uppercase; letter-spacing: 0.04em; }
.kind-class { color: var(--purple); }
.kind-function { color: var(--green); }
.sig { color: var(--text2); font-family: Menlo, Monaco, Consolas, 'Courier New', monospace; margin-left: 0.4rem; font-size: 0.76rem; }
footer { margin-top: 3rem; padding: 1rem 0; border-top: 1px solid var(--border); color: var(--text2); font-size: 0.85rem; text-align: center; }
@media (max-width: 540px) { .container { padding: 1rem; } h1 { font-size: 1.4rem; } }`;

/** The style of the page of one export. */
export const PAGE_CSS = `${THEME_CSS}
:root { --paper: #fff; --ink: #202939; --muted: #57657a; --rule: #d8dfe7;
  --accent: #135e9c; --symbol: #ad4314; --highlight: #f4f7fb; --code-bg: #eff3f8;
  --warn-bg: #fff8e6; --warn-border: #d4a72c; --warn-ink: #6a4c00; }
@media (prefers-color-scheme: dark) {
  :root { --paper: #1b2029; --ink: #e6ebf4; --muted: #b5c0d2; --rule: #404d61;
    --accent: #86caff; --symbol: #ffad7d; --highlight: #222b37; --code-bg: #2a3545;
    --warn-bg: #332b16; --warn-border: #a67c00; --warn-ink: #ffd670; }
}
@media (prefers-reduced-motion: reduce) { html { scroll-behavior: auto; } }
body { background: var(--paper); color: var(--ink); }
main { max-width: 1090px; margin: auto; padding: 0 32px 4rem; overflow-wrap: anywhere; }
:target { scroll-margin-top: 1rem; }
a { text-underline-offset: .17em; }
a:focus-visible, summary:focus-visible, button:focus-visible { outline-offset: 3px; }
.breadcrumb { padding: 1rem 0; border-bottom: 1px solid var(--rule); color: var(--muted); font-size: .875rem; }
.breadcrumb a { margin: 0 .35rem; }
.breadcrumb a:first-child { font-weight: 650; margin-left: 0; }
.symbol-layout { display: grid; grid-template-columns: minmax(0,1fr) 196px; column-gap: clamp(2rem,6vw,5rem); align-items: start; }
.symbol-nav { grid-column: 2; grid-row: 1; position: sticky; top: 1rem; margin-top: 2.5rem; border-left: 1px solid var(--rule); padding: 0 0 0 1.25rem; max-height: calc(100vh - 2rem); overflow: auto; font-size: .875rem; }
.symbol-nav strong { display: block; margin-bottom: .5rem; font-size: .75rem; color: var(--muted); text-transform: uppercase; letter-spacing: .09em; }
.symbol-nav a { display: block; padding: .23rem 0; }
.symbol-nav .sub { padding-left: .85rem; font-size: .8125rem; color: var(--muted); }
article { grid-column: 1; grid-row: 1; min-width: 0; }
h1 { font-size: clamp(2.1rem,5vw,2.9rem); font-weight: 600; color: var(--symbol); letter-spacing: -.04em; margin: 1.75rem 0 1rem; }
h2 { font-size: 1.375rem; letter-spacing: -.02em; font-weight: 600; margin-bottom: .85rem; }
h3 { font-size: 1.06rem; font-weight: 600; margin: 1.5rem 0 .75rem; }
h2 + h3 { margin-top: 1rem; }
p { margin: .6rem 0; }
ul, ol { padding-left: 1.25rem; }
li { padding-left: .25rem; margin: .45rem 0; }
li::marker { color: var(--symbol); }
section { margin-top: 1.6rem; padding-top: 1.25rem; border-top: 1px solid var(--rule); }
code { padding: .1em .3em; border-radius: .25em; }
a code { color: inherit; }
pre { white-space: pre-wrap; overflow-wrap: anywhere; font-size: .9rem; line-height: 1.65; padding: .75rem 1rem; margin: .6rem 0; background: var(--highlight); }
pre code { background: none; padding: 0; font-size: inherit; }
.usage { border-left: 3px solid var(--symbol); padding: .25rem 0 .25rem 1.1rem; margin: 1.15rem 0; }
.usage code.call { padding: 0; background: none; font-size: 1.2rem; font-weight: 600; color: var(--text-strong); }
.usage p { margin: .15rem 0 0; font-size: 1.075rem; }
.unverified-note { background: var(--warn-bg); border: 1px solid var(--warn-border); color: var(--warn-ink); border-radius: .375rem; padding: .5rem .85rem; font-size: .92rem; margin: .6rem 0; }
.member-item { padding: .6rem 0; border-bottom: 1px solid var(--rule); }
.member-item:last-child { border-bottom: none; }
.member-item:target { background: var(--highlight); padding-left: .5rem; border-left: 3px solid var(--accent); }
.member-sig { font-size: .92rem; font-weight: 600; }
.member-doc { margin: .25rem 0 0; font-size: .92rem; color: var(--muted); }
details { margin-top: 1rem; }
summary { cursor: pointer; color: var(--accent); font-weight: 550; }
summary:hover { text-decoration: underline; }
summary h2 { display: inline; color: inherit; }
details[open] > summary { margin-bottom: .675rem; }
table { border-collapse: collapse; margin: 1rem 0; width: 100%; }
th, td { border: 1px solid var(--rule); padding: .45rem .65rem; text-align: left; }
th { background: var(--highlight); }
.example { margin: .85rem 0; border: 1px solid var(--rule); border-radius: .375rem; }
.cell { display: grid; grid-template-columns: 5.75rem minmax(0,1fr); align-items: baseline; padding: .65rem .85rem; }
.cell pre { margin: 0; padding: 0; background: none; }
.cell .prompt { color: var(--muted); font: .8rem/1.6 Menlo,Consolas,monospace; }
.input { background: var(--highlight); border-radius: .375rem; }
.input .prompt { color: var(--accent); }
.output { border-top: 1px solid var(--rule); }
.output .prompt { color: var(--symbol); }
.not-executed { font-size: .82rem; color: var(--muted); font-style: italic; padding: .35rem .85rem; border-top: 1px solid var(--rule); }
.related { display: flex; flex-wrap: wrap; list-style: none; padding: 0; gap: .35rem 1rem; }
.related li { padding: 0; margin: 0; }
.related a { display: inline-block; padding: .15rem 0; }
.related a code { background: none; padding: 0; }
.metadata { font-size: .9rem; }
.metadata strong { font-weight: 600; color: var(--muted); }
@media (max-width: 800px) {
  main { padding: 0 1.1rem 3rem; }
  .symbol-layout { display: flex; flex-direction: column; }
  .symbol-nav { display: flex; flex-wrap: wrap; gap: 0 1rem; position: static; margin: .5rem 0 0; border: none; padding: 0; max-height: none; }
  .symbol-nav strong, .symbol-nav .sub { display: none; }
  article { width: 100%; }
  h1 { margin-top: 1.1rem; }
}
@media (max-width: 520px) {
  .cell { grid-template-columns: minmax(0,1fr); gap: .25rem; padding: .55rem .65rem; }
  .cell .prompt { font-size: .75rem; }
  pre { font-size: .84rem; }
}
@media print {
  .symbol-nav { display: none; }
  .symbol-layout { display: block; }
  .example { break-inside: avoid; }
}`;
