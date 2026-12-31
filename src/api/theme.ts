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
main { max-width: 1120px; margin: auto; padding: 0 24px 4rem; overflow-wrap: anywhere; }
.topbar { display: flex; flex-wrap: wrap; align-items: center; gap: .75rem 1.4rem; padding: 1.1rem 0; border-bottom: 1px solid var(--border); }
.topbar a:first-child { font-weight: 700; font-size: 1.05rem; color: var(--text-strong); margin-right: auto; }
.hero { padding: 2rem 0 .5rem; }
.hero h1 { font-size: clamp(2rem, 5vw, 3rem); letter-spacing: -.03em; margin-bottom: .5rem; }
.hero p { font-size: 1.1rem; color: var(--text2); max-width: 70ch; }
h2 { font-size: 1.3rem; margin: 2rem 0 .85rem; padding-bottom: .35rem; border-bottom: 1px solid var(--border); }
p { margin: .5rem 0; }
pre { white-space: pre-wrap; overflow-wrap: anywhere; margin: .3rem 0; }
.crumb { font-size: .875rem; color: var(--text2); padding-top: 1rem; }
.install { background: var(--surface); border: 1px solid var(--border); border-radius: .65rem; padding: 1rem 1.25rem; margin: 1.25rem 0; }
.install h2 { margin: 0 0 .6rem; border: none; padding: 0; font-size: 1rem; text-transform: uppercase; letter-spacing: .06em; color: var(--text2); }
.install pre { background: var(--bg); border: 1px solid var(--border); border-radius: .45rem; padding: .6rem .85rem; }
.version-note { font-size: .92rem; color: var(--text2); }
label { display: block; font-weight: 600; margin-top: .75rem; }
.search-box { width: 100%; padding: .7rem .95rem; color: var(--text); background: var(--surface); border: 1px solid var(--border); border-radius: .5rem; font-size: 1rem; margin: .5rem 0; }
.status { font-size: .9rem; color: var(--text2); }
.table-wrap { overflow-x: auto; }
table { border-collapse: collapse; margin: .75rem 0; width: 100%; }
th, td { border: 1px solid var(--border); padding: .4rem .65rem; text-align: left; vertical-align: top; }
th { background: var(--surface); }
ul { padding-left: 1.25rem; }
li { margin: .3rem 0; }
footer { margin-top: 3rem; padding-top: 1.25rem; border-top: 1px solid var(--border); display: flex; flex-wrap: wrap; justify-content: space-between; gap: 1rem; font-size: .9rem; color: var(--text2); }
@media (max-width: 520px) { main { padding: 0 1rem 3rem; } th, td { padding: .35rem .45rem; font-size: .9rem; } }`;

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
