# todo

## Part 1

- [x] ~~T1 Scaffold and CLI shell (design 3.1, 11.1).~~ (done, fb010db)
- [x] ~~T2 Privacy check, commit-msg hook and CI on three operating systems (design 10.2).~~ (done, 63601c7)
- [x] ~~T3 Bundle, compiled executables and the smoke test (design 11.1-11.3, 13.3).~~ (done, f97397c)
- [x] ~~T4 `chunk` port with fixes K1-K4 (design 3.3, 6.3).~~ (done, dc36733)
- [x] ~~T5 `compress` port with fixes K5 and K6 (design 3.4, 6.4).~~ (done, 5743c5d)
  - [x] ~~Port with characterization goldens from the original tool.~~ (done, 7e3ec93)
  - [x] ~~K5: validate `--level` and `--format`.~~ (done, ca14713)
  - [x] ~~K6: sort the batch walk in code-unit order.~~ (done, 1a5d219)
  - [x] ~~Batch mode skips `.compact` files.~~ (done, 135b3ba)
  - [x] ~~A directory without `--batch`, and `--batch` without a directory, exit 1 with a message.~~ (done, 4b56066)
  - [x] ~~JSON `-d` restores keys by structure (the original corrupts values).~~ (done, 5d8e8f5)
  - [x] ~~Round trip tests and a smoke step.~~ (done, 5743c5d)
- [x] ~~T6 Public design document `docs/design.md`.~~ (done, 9a8e40e)

## Part 2

- [x] ~~D0 Fixture repositories and the characterization goldens of the pre-port generator.~~ (done, 2818e74)
- [x] ~~D1-D8 `depgraph` port to byte parity with the goldens (reviewed; one fidelity fix).~~ (done, 863c5f4)
- [x] ~~D9 API-surface module. Landed in 486d8f3; the CLI flag comes with D10.~~ (done, 85ce541)
- [x] ~~D10a `depgraph` config file, strict flags, path and exclude flags, `--api-surface` (8b974ea).~~ (done, 85ce541)
- [x] ~~D10b the duplicate gate (`--check-duplicates`, `--no-regen`, `--write-duplicate-baseline`), the
  extension loader with `--no-extensions`, and `.tsx` input. Also: `--src` in a monorepo exits 1
  with a clear message, and the absolute-path error says to pass a root-relative path.~~ (done, b24baa2)
- [x] ~~D10 `depgraph` config, full CLI flags, the exit table (with the empty-output-folder row) and
  the extension loader.~~ (done, b24baa2)
- [x] ~~The `--write-duplicate-baseline` help line says it reads the last run's
  `duplicate-symbols.json` (run depgraph first), so a stale baseline is no surprise.~~ (done, 08c0396)
- [x] ~~D13 `repo-tools query`, the fourth subcommand (owner scope addition): dependents,
  symbol-users, is-public, node-safety, cycles, the browser-safety gate, and the derived files
  `dependency-reverse.json` and `node-safety.json`. After D10b, before D11.~~ (done, 08c0396)
- [x] ~~D11 Golden and determinism CI on Linux and Windows; smoke steps 2, 3 and 7 on the product.
  Also: `bun run compile` refuses to build when `node_modules` does not match `bun.lock`
  (a frozen install does not prune a stale nested package), proven with a planted stale nested
  package, RED then GREEN; the README build step matches.
  Also: the golden sets run with `--no-extensions`, and `tests/fixtures/extension/probe.mjs` moves
  to the section 5.2 extension shape when smoke step 7 runs the product.~~ (done, f35a46b)
- [x] ~~D11 An interrupted test run leaves its `repo-tools-*` temp folders (a killed `bun test` never
  runs `afterAll`). Every test temp folder carries the PID of its run, and the next run removes the
  folders of runs that are no longer alive.~~ (done, 8520599)
- [x] ~~D11 `repo-tools query --config=<file>`, on the same path as `depgraph --config`
  (ruling 2026-09-24).~~ (done, 9dc50ad)
- [x] ~~D11 Criterion 5: on UPT at a commit at or after 673504a, `repo-tools depgraph
  --api-surface=a.json` is byte-identical to UPT's own `create-dependency-graph.ts
  --api-surface=a.json` at the same commit.~~ (done, 81f51b2)
- [x] ~~D12 Public design document and the release-candidate report.
  The design document says that the extension `ctx.write` is a convenience boundary, not a
  security one: an extension is trusted repo code that can call the file system directly.~~ (done, 9a8e40e)
- [x] ~~depgraph fixes, one commit each: F1-F12, F13 (with a `pnpm-repo` fixture), F14 (with
  `tsup.config.*` read when it exists), F15-F26, F27-F32, F33 (script roots), F34 (link-safe
  walk), F35 (package.json guards), F36 (negated workspace patterns), F37 (tsup object-form
  `entry`), M1.~~ (done, 7794a5e)
- [x] ~~depgraph batch 3 follow-ups before push: the `benchmarks/` census folder (a `bench`
  disposition), F41 (both census walks skip folders that a negated workspace pattern excludes),
  F42 (a census gap warns and exits 0; `--strict-census` makes it fail).~~ (done, 7794a5e)
- [x] ~~depgraph fixes, batch 4: F38 (a runtime `import()` edge records `["*"]`), F39 (a
  regex-aware comment stripper), F40 (`import().then<T>(...)` is a runtime edge), F43
  (self-imports in single-package mode), F44 (a `.d.ts` file never counts as an unused file).~~ (done, 542943a)

## 1.1.0: `repo-tools ste`

- [x] ~~The tool stays offline: a static test fails when `src/` imports a network module or uses a
  network global.~~ (done, 4b6ec72)
- [x] ~~`repo-tools ste`: port `ste_check.py` and `ste_rules.py` from the architecture-docs skill, test-first.~~ (done, 2eab26a)
- [x] ~~`repo-tools ste --prose`: the docstring harness of the code-docs skill, over the same rule module.~~ (done, 2eab26a)
- [x] ~~A table of every behavioral difference between the two STE checkers, in `docs/design.md`.~~ (done, 2eab26a)
- [x] ~~STE parity: `repo-tools ste` and `ste_check.py` give the same output on a real document corpus.~~ (done, 2eab26a)

## 2.0.0: the unified engine (repo_map port)

- [x] ~~The Rust `use` reader cuts a name at the letters `as` inside a word (`HashMap` becomes `H`):
  the Python source splits on `as` after it removes white space. Fix it as a whole-word alias,
  with its own parity verdict (repo_map-wrong), after the side-1 parity record.~~ (done, bbd6581)
- [x] ~~`repo-tools map` (D8): the command that writes every 2.0.0 output. `depgraph` stays a
  deprecated alias through 2.x. The scan-scope flags follow the review decision (asked for on
  2026-09-26).~~ (done, 61efa71)
- [x] ~~The gates of `map`: `--check-census`, `--strict-orphans`, `--strict-census`,
  `--check-duplicates`, `--no-regen`, `--write-duplicate-baseline`, and the extension hooks.~~ (done, 61efa71)
- [x] ~~`--api-surface` on the graph (D5): TypeScript as in 1.x, Python `__all__`, Rust `pub`. For
  C#, exit 1 with a message.~~ (done, 61efa71)
- [x] ~~`repo-tools query` reads the core graph (D8): `dependents`, `symbol-users` and `cycles`
  get repo_map's meaning, and `cycles --components` lists the components.~~ (done, ecad213)
- [x] ~~Build (D7): the four `.wasm` files go into `dist/` and into the package `files`. Smoke
  test the exe and the Node bundle on Node 20 and 22.~~ (done, 2a06cd9)
- [x] ~~Parity record in the repository (public repositories only): side 1 against `repo_map.py`,
  and side 2 against depgraph 1.x.~~ (done, b7b3986)
- [x] ~~Decision for the PR review: dynamic `import()` edges in the core graph (D1). Verdict
  `repo_map-wrong`: a literal relative `import()` is an edge. A runtime call is a namespace use
  (`*`). A type-position `import('./c').Name` records that name. `typeof import()` records no
  names. A template with `${`, and a non-relative specifier, are not edges.~~ (done, fc930a3)
- [x] ~~A bodiless `export function f(): T;` (an overload signature or an ambient declaration in a
  `.d.ts` file) is not an export of the reader, as in the Python tool. Verdict `repo_map-kept`.
  An overload plus an implementation records the name once.~~ (done, fc930a3)
- [x] ~~Remove the 1.x depgraph pipeline, which the product no longer calls (`depgraph` is an
  alias of `map`). Each 1.x fix test (F1 to F44, M1, R1) is ported to `map`, or recorded in
  `docs/fix-ledger-2.0.0.md` when the fix has no 2.0.0 meaning. The 1.x runner, parser, scanner
  and goldens are deleted.~~ (done, fc930a3)
- [x] ~~Workspace roots: in a workspace monorepo the graph has 0 roots, so each workspace source
  file shows as an orphan (a repo_map defect that 1.x did not have). Read the entry files of
  each workspace package, and list the change as a deliberate difference from repo_map.~~ (done, 8ecf188)

## 2.1.0: `repo-tools check`

- [x] ~~Gate findings of the merged engine change, in one pull request: the test e-mail address, the
  three STE findings, and a privacy accept-list for history that no new commit can change. An entry
  names a full commit sha, one finding kind and one line, and it carries a reason. A stale entry
  fails the check.~~ (done, 76613b9)
- [x] ~~`repo-tools check [root] --docs <dir>`: port `check.py` (claims parser, Verification section,
  metrics from the map engine, truncation and warning taint, the no-verification marker). Read the
  root and scan scope from the config file, as `map` does. A root-relative `../` `--out` is pinned
  by a test. Exit 0 when every claim matches, exit 1 with the problem list otherwise.~~ (done, 76613b9)
- [x] ~~`check` parity record against `check.py` on public repositories, then a smoke step.~~ (done, 76613b9)
- [x] ~~The namespace rule (`import * as ns` counts every export of its target as used) and the
  comment rule (a name in a comment is not an in-module reference): the parity check found them
  missing from section 14.4 of the design document. A test locks the namespace rule.~~ (done, 76613b9)
- [x] ~~PR #8 review, two fixes on `feat/check`: (1) spell the byte-order mark as an escape in
  `claims.ts` and `check-claims.test.ts`, and add a test that fails on any literal U+FEFF under
  `src/`, `tests/` or `scripts/`; (2) opt a document out only when a trimmed line equals the
  marker, with the divergence from `check.py` recorded in `docs/parity-check.md`.~~ (done, ba50db5)
- [x] ~~Fix-ledger audit, after `check`: a script reverts each fix (F1 to F44, M1, R1) in a scratch
  worktree and records whether a `map` test fails. Each fix that no test catches gets a test.~~ (done, 9f1b94a)
- [x] ~~Workflow comments: `.github/workflows/build.yml` line 4 ("design 11.3, 11.4") and `ci.yml`
  line 90 ("design 11.4") name subsections that `docs/design.md` section 11 does not have. Add
  the subsections (no release step, publish from the CI tarball after a hash check, no token in
  CI) or point the comments at section 11. Add a check that fails on a dangling section
  reference.~~ (done, 1b569c2)
- [x] ~~`docs` C/C++ scope key: a nested qualified name `S::Inner::in` keys on `S` only. A documented
  `S::Inner::in` can hide an undocumented `void in(int)` in a namespace `S`. Key on the full
  qualifier chain.~~ (done, e87909b)
- [x] ~~`docs` C/C++ multi-declarator declarations make the file unparsed. Measure on `antirez/sds`
  and `fmtlib/fmt`; if any file is hit, add a driver hook that returns one symbol per declarator.
  Measured: 0 files. The unparsed verdict stands (design 16.3).~~ (done, 06a928e)
- [ ] Names of private decisions (`D2`, `D8`, `D10b`, `criterion 4`) appear about 74 times in
  comments and test titles. `docs/parity-2.0.0.md` defines the 2.0.0 ones. A reader of the public
  repository cannot resolve the 1.x ones. Replace each with a statement of the rule, or with a
  section of `docs/design.md`. Find them with the pattern `\bD[0-9]+[a-z]?\b|criterion [0-9]+`
  over `src`, `tests` and `scripts`: it finds 99 hits in 44 files, and some hits can be other
  uses. The largest counts: `tests/unit/map-artifacts.test.ts` 13, `src/map/artifacts.ts` 7,
  `tests/unit/map-command.test.ts` 6, `src/config.ts` 4. (counts re-measured 2026-12-28)
- [ ] `check:design` cannot tell a right section number from a wrong one that exists
  (`scripts/design-refs.ts`). Four references named section 4 for the chunk and compress modules,
  and section 4 exists. Read the references to sections 3 to 9 once by hand, or give each section
  a one-line summary that a check can compare.
- [ ] Dead code in `src/depgraph/analysis.ts`: `findReachableFiles` (line 124), `detectUnused`
  (line 202), `generateStatistics` (line 302) and `splitDormant` (line 373) have no caller outside
  that file and the tests. Remove them with their tests, or wire them in.
- [ ] Single-package roots do not use the `./x` to `src/x.ts` or `src/x/index.ts` fallback of an
  `exports` subpath whose target has no source. Workspace packages use it
  (`exportsSubpathEntries`, `src/depgraph/roots.ts` line 201), and the public surface of a single
  package uses it (`rootPackageEntries`, `src/depgraph/roots.ts` line 327). Compare with the 1.x
  and Python behavior before any change.
- [ ] The F36 and F41 tests exercise one code path:
  `tests/unit/depgraph-f36.test.ts` line 22 and `tests/unit/depgraph-f41.test.ts` line 11, both
  about a negated workspace pattern. Keep one, or give F41 a case that F36 does not reach.
  `tests/unit/fix-ledger-audit.test.ts` line 267 lists both as locked, so change it with them.
- [ ] Tests that run the whole pipeline or spawn git lose the 5 s default deadline under load.
  Symptom on this host (other sessions and Defender): two full runs lost 4 different tests
  (`--check-duplicates` in `tests/unit/depgraph-duplicate-gate.test.ts`, the accept-list,
  R1 in `tests/unit/depgraph-r1.test.ts` and one unnamed test), and each test passes alone.
  Symptom on CI: the Windows runner of PR #12 (push run 37028571343, head `bf98770`) failed one
  test, `JSON: every number keeps its text ... 0.12345678901234567890123 in an array at medium`
  (`tests/unit/compress.test.ts` lines 503 to 539: 6274 ms against 5000 ms). The `pull_request`
  run of the same commit passed, so the cause is load and not a defect of the change. That test
  runs `compress` in process and writes files to a temp folder, so the slow part is not measured.
  ~~A named limit with a stated basis now exists: `SLOW_TEST_TIMEOUT_MS` (20 s) in
  `tests/unit/slow-test.ts`, used by 13 test files.~~ (done, 144668a)
  Still open: the tests named above (`depgraph-duplicate-gate`, `depgraph-r1`, `compress`) keep
  the 5 s default. Read the `[N ms]` time that `bun test` prints for each test, list the slowest
  ones, and give each an explicit deadline as the third argument of `test(...)`, or cut its work.
  Do not widen the global deadline blind.

## 2.2.0: `repo-tools docs`

- [x] ~~`repo-tools docs`: port `code_docs.py` (scan, stub, check). `stub --apply` stays a dry run by
  default.~~ (done, ce6909e)
  - [x] ~~The TSX grammar joins `src/map/grammars.ts`, so a `.tsx` or `.jsx` file parses.~~ (done, 4f329e9)
  - [x] ~~`src/docs/`: the model, the discovery with `.code-docs.json`, the Python analyser, the
    TypeScript analyser, the report, the stub writer and the command.~~ (done, 4f329e9)
  - [x] ~~Tests: the 7 test files of the Python tool, plus the new cases of each deliberate
    difference (CRLF files, `.tsx` stubs, test-file stubs, a missing root, no source file).~~ (done, 4f329e9)
  - [x] ~~Parity run: both tools on real repositories; the result goes in `docs/parity-docs.md`.~~ (done, 4f329e9)
  - [x] ~~`docs/design.md` section 16, the README, the CHANGELOG, the smoke test and the version
    (2.2.0).~~ (done, 4f329e9)
  - [x] ~~File the open findings of the port (the `COVERAGE.md` Verification block is not a
    checked claim; the stub planner reverts a file with a one-line body or 2-space indent).~~ (done, 4f329e9)
- [x] ~~Copilot review of PR #12 (9 inline comments on `bf98770`). For each one, reproduce it with a
  failing test and fix it, or refute it against the code. A comment that the Python tool shares
  gets a row in `docs/parity-docs.md`, not a silent divergence.~~ (done, b84dc49)
  - [x] ~~1. `docs stub --apply` follows a source symlink (`src/docs/index.ts` line 268).~~ (done, b84dc49)
  - [x] ~~2. A git-quoted path in `--paths-from` (`src/docs/index.ts` line 295).~~ (done, b84dc49)
  - [x] ~~3. The TypeScript stub inserts at the start of the anchor line (`src/docs/stub.ts` line 92).~~ (done, b84dc49)
  - [x] ~~4. `docs stub` on a root with no source exits 0 (`src/docs/index.ts` line 234).~~ (done, b84dc49)
  - [x] ~~5. `docs stub --path=.` plans nothing (`src/docs/index.ts` line 235).~~ (done, b84dc49)
  - [x] ~~6. A typed reST field `:param int x:` (`src/docs/python.ts` line 23).~~ (done, b84dc49)
  - [x] ~~7. A Python header with a trailing comment (`src/docs/stub.ts` line 63).~~ (done, b84dc49)
  - [x] ~~8. A JSDoc `@param` with `$` or `[opt]` (`src/docs/typescript.ts` line 36).~~ (done, b84dc49)
  - [x] ~~9. `sanitise` rewrites parameter names; nested binding patterns (`src/docs/typescript.ts`
    lines 81 and 100).~~ (done, b84dc49)
- [ ] `COVERAGE.md` ends with a `## Verification` list (`src/docs/report.ts` line 255), and the
  footer names `check`. The list has no `| claim | value | source |` rows, so
  `repo-tools check --docs` reports a section without a row if you point it at `docs/code-docs`.
  Give the report the opt-out marker, or write rows that a command verifies. The Python tool
  writes the same list.
- [x] ~~The Python stub planner writes the docstring at the indent of the last `def` line plus 4
  spaces. It now reads the indent of the body line (`bodyIndent`, `src/docs/stub.ts` line 105), so
  a file that indents by 2 spaces or by tabs keeps its own indent.~~ (done, 9075b88)
- [ ] `docs stub` cannot document a one-line body: a `def f(): pass` on one line has no line to
  insert after. The writer reverts such a file and says `REVERTED` (`src/docs/stub.ts` line 181),
  so no source is lost. Handle the one-line body. The Python tool has the same limit.
- [ ] The Python analyser (`syntaxError`, `src/docs/python.ts` line 388) accepts a few errors that
  CPython finds while it builds the tree (`def f(*)`, `del f()`), and it rejects a name that
  continues on the next line inside round brackets (`(bar.` then `baz)`). The second case fails
  closed. See `docs/parity-docs.md`. Report the grammar case to `tree-sitter-python`, and add a
  check for each error that a real file shows.
- [x] ~~The TypeScript grammar (0.23.2) rejects an invalid escape in a tagged template, for example
  ``String.raw`a\x` ``. ES2018 allows it, and `tsc` accepts it. The doc gate reported such a file as
  unparsed. `sanitise` (`src/docs/typescript.ts` line 102) now rewrites the backslash of such an
  escape to an underscore, with text of equal length, so the file parses.~~ (done, 74d08ca)
- [ ] Two symbols on one line (compact or generated source) list in file order here
  (`src/docs/typescript.ts` line 590) and in reverse order in the Python tool. No gate reads the
  order. Close this item only if a consumer of `coverage.json` needs the Python order.

## Post-release list (filed, not worked in v1)

Scope closed after batch 4: a finding enters v1 only if it makes a real repo exit 1 or can lose
data. Other findings are filed here.

- [x] ~~A named re-export writes one edge per `export ... from` statement. It does not add a second
  empty-imports edge to the same file.~~ (done, fc930a3)
- [x] ~~The extension `write` refuses a link inside the output folder that points outside it.~~ (done, fc930a3)
- [x] ~~Mathts migration note: set `map.duplicateAllowlist` (or `depgraph.duplicateAllowlist`) to
  Mathts' own allowlist path, or the duplicate gate fails on 283 names. The default is
  `docs/architecture/duplicate-allowlist.json`. The note is in the README.~~ (done, fc930a3)
- [x] ~~The skip list (`node_modules, dist, build, coverage, .git`) also skips a real source folder
  such as `src/build/`. The run warns when that folder holds a source file. A root `build/` or
  `dist/` folder stays silent.~~ (done, fc930a3)
- [x] ~~The census messages and the TEST_COVERAGE note name the configured regenerate command and
  coverage-policy path.~~ (done, fc930a3)
- [x] ~~The walk skip list is not module state. Each walk builds its own skip set. The 1.x scanner
  that held the list is deleted.~~ (done, fc930a3)
- [x] ~~The config file accepts a top-level `$schema` key.~~ (done, fc930a3)
- [x] ~~A type-position `import('./c').C` records the name `C`. `typeof import()` records no names.~~ (done, fc930a3)
- [x] ~~Single-package mode: `main` and `exports` targets are roots after `dist/` maps to `src/`,
  including when the file is not `src/index.ts`. A subpath root is the source of the export
  target.~~ (done, fc930a3)
- [x] ~~Test coverage follows package-name imports (self or workspace), including side-effect
  imports of the resolved file.~~ (done, fc930a3)
- [x] ~~Monorepo workspace subpaths use the `exports` target, then `<sub>.ts`, then
  `<sub>/index.ts`.~~ (done, fc930a3)
- [x] ~~Import edges by package name (self or workspace) are in the cycle detection, including the
  components in `dependency-layers.json`.~~ (done, fc930a3)
- [x] ~~The comment stripper treats `a++ / b / c` as division, and `if (x) /re/.test(s)` as a
  regular expression.~~ (done, fc930a3)
- [x] ~~A bare `import './x'` together with `import('./x')` is one side-effect edge whose names are
  `["*"]`.~~ (done, fc930a3)
- [x] ~~D10 exit rows: a `--root` that is not an existing directory exits 1 before any folder is
  created; standard error shows the root as `<root>`, never an absolute path.~~ (done, 85ce541)

## Review fixes for `chunk` and `compress` (review of 486d8f3..5743c5d)

- [x] ~~chunk: refuse a manifest chunk file name that leaves the chunk folder, refuse an absolute
  `sourceFile` in a 2.x manifest, confirm a merge target outside the parent folder, and validate
  the manifest shape.~~ (done, 040a228)
- [x] ~~chunk K7: no data loss on merge (JSON array and invalid JSON; no smaller or empty result over
  a non-empty source without `--allow-shrink`).~~ (done, eeaf4a7)
- [x] ~~chunk K8: split then merge is byte-identical for every supported type (property test),
  including top-level TypeScript statements and `export default`.~~ (done, 03360e1)
- [x] ~~chunk: keep a `__proto__` key on JSON merge; restore CRLF line endings on merge.~~ (done, df3087d)
- [x] ~~compress: no key collision between an abbreviation and an existing short key.~~ (done, ddbd21f)
- [x] ~~compress: keep the shape of a top-level JSON array or single value.~~ (done, 6bc25f8)
- [x] ~~compress K9: `-d` supports JSON only; other formats exit 1 with a message.~~ (done, a4fa139)
- [x] ~~compress: batch `-d` never writes to its input; `-d` changes only the file base name.~~ (done, ecbf34d)
- [x] ~~compress: keep a `__proto__` key; escape every glob metacharacter; refuse an unsafe integer.~~ (done, 90a762d)
- [x] ~~chunk and compress: exit 1 on an unknown flag, a flag without a value, a missing batch
  input, and a second input without `-b`.~~ (done, f306c04)
- [x] ~~Second review of the chunk and compress fixes: link-safe paths, line-ending round trips, number safety, output overwrite guard.~~ (done, 1db3025)

- [x] ~~2026-10-19 · five-axis pass (release v2.2.4): speed — 1748 tests run in 191.5 s on one Windows
  machine and nothing in the release touches that path; stability — 1747 pass, 0 fail, 1 skip (a test that
  needs a platform feature); reliability — the shipped Windows executable, the registry package in a clean
  directory and the global install on two machines each report 2.2.4, and a map of this repository gives 0
  Simplified Technical English findings where 2.2.3 gave 4; security — 0 open Dependabot alerts and
  `bun audit` finds no vulnerability in 43 packages; maintainability — the version is written in 3 places
  (`package.json` and twice in the README) and all three read 2.2.4. NOT done: the three open items below.~~ (done, c88b55d)
- [x] ~~`docs/design.md`: split the 4 sentences over the Simplified Technical English limit (near lines 650 and
  669). `repo-tools ste docs/design.md` reports them, and they pre-date 2.2.4.~~ (done, f572436)
- [ ] README: the version line and the release link repeat the version of `package.json`. Remove the second
  copy, or write a test that fails when the two differ. (both copies were refreshed to 2.17.0 on 2026-12-28,
  so the drift was live: the README read 2.12.0)
- [ ] Write the release steps in the repository. The executable artifacts use `archive: false`, so
  `gh run download` fails on them with "not a valid zip file"; the REST artifact endpoint returns the raw
  file. A local `dist/` is older than the version bump, so the publish must use the tarball that CI built.
- [ ] The release assets stopped landing (measured 2026-12-28 against the GitHub API): `v2.10.0`,
  `v2.11.0` and `v2.12.0` each hold the three executables and `SHA256SUMS`; `v2.13.0` through `v2.16.0`
  hold no asset at all; `v2.17.0` holds the npm tarball and `SHA256SUMS` only. The README tells a reader
  to download an executable from the release, so the download path is broken for every current version.
  Find the upload step that stopped after `v2.12.0` and restore it. Do not add a publish job.

## 2.3.0: `repo-tools clones`

- [x] ~~Add `repo-tools clones`: the read-only function inventory and clone detector, its `clones` config section,
  `docs/design.md` section 17, the unit tests, the smoke step and `docs/parity-clones.md`. Published as 2.3.0:
  the registry package and the CI tarball have the same SHA-1, and the release holds the 3 executables and `SHA256SUMS`.~~ (done, b54b4a0)
- [x] ~~2026-10-22 · five-axis pass (feature `clones`): speed — the command reads the 292 files of memoryjs in 2.6 to
  4.2 s when warm; stability — 1868 tests pass, 0 fail, 1 skip, and the node and bun runs of the shipped bundle write
  the same bytes; reliability — the smoke test passes 11 steps against `dist/cli.js` with Node and with Bun;
  security — `bun audit` finds no vulnerability in 43 packages and no Dependabot alert is open; maintainability —
  the defaults are in `src/clones/settings.ts` only, and the feature adds no dependency. NOT done: the two open
  items below.~~ (done, f86d9dd)
- [ ] `clones` reports false containment pairs for a unit whose shingles are only one object literal. Measured on
  universal-physics-tensor (2026-11-08): 13 of 35 near pairs were the field-copy literal of one function contained in
  large builders. Cap the containment weight of a shingle set that comes from object-literal fields only. Do not filter
  on `jNames < 0.1`: a real duplicate in the same run had `jNames` 0.096.
- [ ] `clones` reads TypeScript, JavaScript, Rust, C and C++ (the language table of
  `src/clones/languages.ts`). Python is the next language: its grammar is already bundled for
  `docs`, so add Python units.
- [x] ~~`map` reads C and C++ (one language, `cpp`): the census, the includes with their include folders, the exports, the
  units (a header and its source file), the reports for C++, and `query order`, which sorts the files or the units of any
  language by the files that depend on them.
  Done. Measured on `chrono-rs` (3,853 C and C++ files, 865,448 lines): `map` 13.7 s and 16.2 s wall, 11 s user, peak 556 MB;
  `query order --units` 0.5 s, 116 MB. The graph has 2,374 units, 12,234 unit edges and 19 unit cycles (175, 79, 42, 13, 10, 8,
  6, 5, 5, 3, 3, 3, 3 and six of 2). An independent script reads 3,251 of these files. On that set, both give 1,793 units, and
  no edge of the script is missing. The graph has 533 more edges: 531 over an include folder that the script does not know, and
  2 with a double slash in the path. A separate text search confirms 10 of 11 sampled names of
  the unused report; only a string names the other one, and the report states that limit.
  Reports of 2.16.0 and of this version are byte-identical on this repository, `memoryjs`, `Windows-mcp` and the fixtures
  `cs-repo`, `rs-repo` and `mono-repo`.
  Five axes. Speed: the dependency matrix went from the square of the files to the number of imports (25.9 s to 0.2 s for
  these 3,853 files). Stability: two runs give the same bytes; no wall-clock test. Reliability: a lost include is a count and
  a warning, and a smoke step runs the reader in the shipped bundle. Security: no new dependency, no process, no new write.
  Maintainability: one scan table for the languages; clones 0 exact and 3 near pairs before and after. Left: the build files are
  not read, so a source file that no target compiles does not show; the text of the disposition table names TypeScript forms.~~ (done, e891fe4)
- [x] ~~`clones` reads Rust: units for `fn` items, methods of `impl` and `trait` blocks, nested functions and
  closures bound with `let`; the Rust normal form; test code left out by default (`includeTests`); a language table
  keyed by file extension, so the Python reader needs no new branch; crate discovery without `package.json`; a report of
  public functions that no other place names (`unreferenced`); the time and memory of a run on 785 files.
  Done. The report of unreferenced public functions is in `clones` (opt-in `--unreferenced`) and not in `query`, because
  `query` parses no source and has no function inventory. Measured on `chrono-rs/rust` (956 files: 814 Rust crate sources,
  142 JavaScript; 5,160 units; 1,641 test units left out): 39.1 s user and 6.5 s system CPU, peak 552 MB, on a host at 100%
  load, so the 298 s wall time is no speed figure. Of the CPU, the pair search takes 4 to 6 s: it is not the bottleneck. Parsing
  and the unit walk are. TypeScript output is byte-identical to 2.15.0 (summary, `inventory.jsonl`, `clones.json`) on this
  repository (107 files) and on memoryjs (442 files). Five axes. Speed: the figures above. Stability: the new tests and the
  executable smoke step run in CI on three systems. Reliability: smoke has 12 steps, one reads a Rust crate with the compiled
  executable. Security: no new dependency, and the word search reads files only. Maintainability: one language table, the
  defaults in `settings.ts`, and the doc and attribute walks of `repo-tools docs` reused. NOT done: `#[path]` attributes and
  `[lib] path` in `Cargo.toml` are not followed; the Python reader (row above).~~ (done, 7c2326e)
- [x] ~~`clones` reads C and C++ (one language, `cpp`): units for free functions, methods in a class and out of line,
  constructors, destructors, operators, templates, `extern "C"` functions and lambdas that a name holds; the normal form
  (what keeps two alike functions apart); the macros that break the grammar; the counts of files and functions with a
  parse error; test code; `--unreferenced` with the header declaration as no use; a run on a large C++ repository.
  Done. Measured on `chrono-rs/src` (3,862 files: 3,846 C and C++, 16 JavaScript; 9,275 units of 50 labels or more; 1,192
  test units left out; 687 exact groups; 10,468 near pairs): 62.2 s wall, 62.6 s user and 5.6 s system CPU, peak 1,001 MB,
  with `--unreferenced`, on an idle host; the same run gives byte-identical files a second time. Without `--unreferenced`: 40.1 s
  wall, peak 906 MB. Parse errors: the grammar alone fails on 1,850 of 4,194 tracked files (44%, vendored folders included);
  after the text rewrite, 146 of the 3,846 census files (3.8%) and 92 units fail, and the summary prints both counts. A
  `macros` list outside the source (4 more names) lowers them to 140 files and 76 units. A hand count of four files gives the
  tool figure: 3 units (a header with inline members), 6 (a source with out-of-line members), 6 (a `.cu` file) and 0 (a
  header with declarations only). Of 15 exact groups (taken at equal steps from the list), 14 are copies that one author made
  and edited; the other is `MinVec` and `MaxVec`. Of 15 near pairs, 11 are copy-and-edit, 2 share a run of statements inside
  longer functions, and 2 share a layout only (a table of numbers, generated code). The sensor filters give 21 exact groups
  and 92 near pairs across files; the multicore solvers give `UpdateR` in three files as one group. TypeScript output is
  byte-identical to 2.16.0 (summary, `inventory.jsonl`, `clones.json`, with and without `--unreferenced`) on this repository
  (110 files) and on memoryjs (442 files). Five axes. Speed: the figures above; parse, the unit walk and the text rewrite take
  about 50 s of CPU, the word search about 20 s. Stability: 64 new tests, and 32 planted faults in the reader each fail a test;
  the order of the output does not change between runs. Reliability: the smoke script has 14 steps, one reads a `.cpp` and a
  `.c` file with the compiled executable; a file with a parse error is counted and printed. Security: no new dependency.
  Maintainability: one language table, the defaults in `settings.ts`, the declarator walk of `repo-tools docs` reused.
  NOT done: a `#if` group with balanced branches keeps all its branches; a function inside an error region of the parse
  is in no count; a project macro that no rule and no `macros` name covers still gives a parse error; an out-of-line member
  with no declaration in the run is not exported.~~ (done, 4badc5c)
- [x] ~~2026-10-25 `docs/parity-clones.md` covers one repository. Add a second repository with other naming habits.
  Done: deepthinking-mcp at `9e04da7` (243 files). 1,172 of 1,201 units are the same. The 29 other units lie at the
  cutoff, except 2 functions that are mostly template strings. The prototype is not published, so a reader cannot
  repeat its run (the record says so).~~ (done, 6429366)
- [x] ~~2026-10-25 `clones` prints the number of files with a parse error and no file name. Print the paths, up to a limit, so
  a reader can act on the count. The 2.3.0 build on 2026-10-25 gave 3 of 249 files in one repository and 5 of 1,188
  in another.~~ (done, 451a731)
- [x] ~~`tree-sitter-typescript` 0.23.2 reports an error for a property named `abstract` in an interface
  (`abstract?: boolean;`) and for `export type * from './x.js';`. Both are valid TypeScript. `sanitise`
  (`src/docs/typescript.ts` line 102) now rewrites both forms to text of equal length before the parse, so
  neither form removes a unit or an export. Upstream: `tree-sitter/tree-sitter-typescript#348`
  covers `export type *`; `#377` covers the property `abstract`.~~ (done, 4f329e9)
- [ ] Both upstream issues are open on 2026-12-28 (`tree-sitter-typescript#348` and `#377`), and
  version 0.23.2 is still the newest release on npm. Watch both, move to a grammar release that
  fixes them, and then drop the two rewrites of `sanitise`.
- [x] ~~2026-10-25 `map` wrote `typeOnly: false` for the edge of `export type * from 'm'` and `export type * as ns from
  'm'`. The grammar puts the word `type` inside an error node. The edge is type-only now, because the reader tests the
  text of the statement. A cycle through the edge is a type-only cycle. Tests: 6 in `tests/unit/map-parsing-ts.test.ts`
  and 1 end-to-end in `tests/unit/map-artifacts.test.ts`. Six of seven mutants fail a test. The seventh is equivalent.
  A line comment between `export` and `type` gives no export statement in the tree. The tool reads no edge there.~~ (done, 43443f6)
- [x] ~~2026-10-25 · five-axis pass (feature `dispatchCalls`): speed — one alternation in the existing regular
  expression of a constant definer, and no extra file read; stability — 1889 tests pass, 0 fail, 1 skip, and the
  golden reports are unchanged; reliability — the smoke test passes 11 steps with Node and with Bun, and the built
  bundle gives the expected tag for a default, a configured, an empty and an invalid list; security — a call name
  must match an identifier pattern and is escaped before it enters the regular expression, and the change adds no
  dependency; maintainability — the default list is in `src/depgraph/duplicates.ts` only. NOT done: the two
  `clones` items above.~~ (done, 5e98c3f)
- [x] ~~2026-10-25 · five-axis pass (change: `TEST_COVERAGE.md` list headings): speed — text change only, no extra read;
  stability — 1890 tests pass, 0 fail, 1 skip, and the two golden reports changed by the headings only; reliability —
  the headings now say what the analyzer measures (an import from a test file), so a repository covered by end-to-end
  specs is no longer told that it has no coverage; security — no new input and no dependency; maintainability — one
  test pins the headings and the empty-list text. NOT done: an end-to-end signal (no spec imports the source, so the
  tool cannot derive one), and the two `ste` items below.~~ (done, 692f307)
- [x] ~~2026-10-25 `repo-tools ste <dir>` passes when a document is deleted inside a folder that still exists. Add a repeatable
  `--require=<path>` option that exits 2 with an error when a required file does not exist.~~ (done, 511a894)
- [x] ~~2026-10-25 `repo-tools ste --since=<rev>`: report only the findings on lines added since `<rev>`, so a long document with
  old findings can gate a new edit. The sentence-length problems carry a start line (`name:~START:`), so the option
  needs the line span of a sentence.~~ (done, 511a894)
- [x] ~~2026-10-25 · five-axis pass (feature `ste --require` and `--since`): speed — two git calls per checked file
  (`cat-file`, `diff -U0`) and two per folder and revision, only with `--since`, and no change for a run without the options; stability
  — 1911 tests pass, 1 skip, 1 fail (the privacy-scan test times out at 5 s on this machine, outside this change), and 5
  mutants of the new code each fail a test; reliability — a deleted document, a document outside the paths of
  the run, an unknown revision, a folder outside a git work tree and a revision that starts with a dash each give exit
  2 with a message; security — git receives the revision only after `git rev-parse --verify` accepts it as a commit,
  and a value with a leading dash never reaches git; maintainability — the git calls are in `src/ste/since.ts` only,
  and `checkMarkdown` keeps its output because it maps the structured findings. NOT done: a `--since` base other than
  the working tree.~~ (done, 511a894)
- [x] ~~2026-10-25 · five-axis pass (privacy check speed). Speed: a bounded memo keeps the hashes of each word. The scan of
  423 files and 249 commit messages took 4.5 s and takes about 1.5 s. Before the change, SHA-256 took 2.1 s and
  `tokenCandidates` took 1.5 s. Stability: the test "this repository scans clean" no longer sits at the 5 s default of
  `bun test`. Reliability: a differential run of the old and the new scanner gave 0 mismatches. The run covered 672 files
  and commit messages under a denylist of 304 common words. Four mutants of the memo each fail a test. Security: the memo
  holds hashes of word tokens in memory only, at most 20,000 words. Maintainability: one exported function,
  `memoByToken`, with 6 tests. NOT done: the git calls of the scan (`spawnSync` in the profile) still take about 1.2 s.~~ (done, 924541d)
- [ ] 2026-10-25 tests that sit near the 5 s default of `bun test` time out when the machine is busy. Two cases were
  measured on a Windows machine. The privacy scan test took 5.2 s. The memo fixed it, and it takes about 2 s now. The test
  "D4: a tracked folder link in a git repo is listed" is in `tests/unit/map-artifacts.test.ts`. It took 7.5 s in a full
  run with other work on the machine. It takes 0.7 s alone.
  ~~A per-test limit with a stated reason now exists: `SLOW_TEST_TIMEOUT_MS` (20 s) in
  `tests/unit/slow-test.ts`.~~ (done, 144668a)
  Still open: `D4` (line 357 of `tests/unit/map-artifacts.test.ts`) keeps the 5 s default. Give it
  that limit, or cut its work, and state the number in the file.
- [x] ~~2026-10-25 · five-axis pass (clones parse-error paths). Speed: one sort of the paths of the failed files, and no
  extra file read. Stability: the clones tests pass (66 in the two files), and five mutants of the list each fail a test.
  Reliability: a file that gives no tree is in the list too. A run without parse errors gives the output of before.
  Security: the paths are relative to the root, so the summary holds no absolute path. Maintainability: the limit is a
  setting with one default in `src/clones/settings.ts`, and `clones.json` leaves the display setting out. NOT done: the
  units inside an error span, and the `typeOnly` edge of `export type *` (open rows above).~~ (done, 451a731)
- [x] ~~2026-10-25 · five-axis pass (map `export type *`). Speed: one anchored test on the text of each re-export
  statement, and no extra parse. Stability: 1932 tests pass, 0 fail, 1 skip in a full run, and the new tests use no
  clock. Reliability: the edge flag now matches `tsc`, which erases a type-only star re-export. Security: the code reads
  text only. Maintainability: one pattern in `src/map/parsing.ts`, and `docs/design.md` section 14.4 states the rule.
  Upstream: see the row above.~~ (done, 43443f6)
- [x] ~~2026-10-25 · five-axis pass (parity record, second repository). Speed: the record states 4.0 to 4.2 s for 243 files.
  Stability: the numbers come from one fresh clone at a fixed commit. Reliability: a copy with the three invalid lines
  rewritten gives the same output. Security: the
  record holds no path outside the repository. Maintainability: one section per repository, and the same method as the
  first. NOT done: a third repository with a JavaScript majority. A Python repository waits for the open row
  that adds Python units to `clones`.~~ (done, 6429366)
- [x] ~~2026-10-25 · scope of `clones`: the command is a refactoring aid for the owner of one repository. State it in the
  README, in `docs/design.md` section 17 and in `docs/parity-clones.md`. A score ranks the pairs of one run. A count
  or a score does not compare between repositories, settings or versions. The parity record stays a regression
  record for the choice of parser. No third parity repository.~~ (done, 6c4cb6a)
- [x] ~~2026-10-25 · limit of `clones`: a decorator before a top-level function (AssemblyScript `@inline`) is a parse error
  in tree-sitter-typescript. The summary lists the file. State in `docs/design.md` section 17.8 that the
  functions of the file still give units. Measured on the AssemblyScript sources of MathTS: 26 files, 1 file with the
  error. All 16 functions of that file give units at `--min-nodes=1`.~~ (done, 1d9068a)
- [x] ~~2026-10-26 · five-axis pass (refactor, `clones` findings): speed — no hot path changed, and the helpers keep
  the same algorithm; stability — 1941 tests (6 new for the shared helpers), 0 fail, 1 skip; reliability — the
  reports under `docs/architecture` are regenerated and `repo-tools check` passes; security — no new dependency and no
  new input; maintainability — 2 exact groups and 7 of 8 near pairs of `clones` are gone. NOT done: `statsJson` and
  `symbolJson` in `src/docs/report.ts` stay, because they map different fields to snake_case keys and a merge would
  hide the mapping.~~ (done, a485513)
- [x] ~~2026-10-26 · five-axis pass (architecture documents): speed — no code changed; stability — no test changed; reliability — `repo-tools check` and `repo-tools ste` pass on `docs/architecture`; security — no new input or dependency; maintainability — the five hand-written documents exist, and each number has a Verification row or a stated source. NOT done: the signature blocks in `COMPONENTS.md` copy declarations by hand, so a changed signature needs a manual edit.~~ (done, 66ec1b9)
- [ ] `src/ste/prose.ts` (the docstring harness, advisory) has no identifier-list rule. The docstring harness counts each whitespace token
  of a sentence. A code span with a space counts once for each token. A list marker counts as a word. Give `src/ste/prose.ts`
  the rule of `markdown.ts`, or state the token count in `docs/design.md` section 9.
- [x] ~~2026-11-03 · five-axis pass (STE identifier lists): speed — the rule runs only on a sentence over the limit; one `ste docs` run (17 files) took 5.3 s of wall time, measured once, with no before run; stability — 5 new tests, and the full run gives 1945 pass, 1 skip, 0 fail for 1946 tests (1940 pass and 1941 tests before); reliability — `repo-tools ste` gives 0 problems on the architecture folder of another repository (1 before) and on `docs/architecture`, `repo-tools check` passes, `repo-tools docs check` passes on the 84 tracked source files, and the smoke test passes 11 steps; security — no new input and no new dependency; maintainability — one rule, `isIdentifierList`, reuses the three patterns of `markdown.ts`, and `docs/design.md` section 9 and the help text state it. NOT done: the docstring harness (open row above).~~ (done, b4642ef)

## map writes the Verification values

`repo-tools check` reads the Verification tables but nothing writes them, so each stale count is edited by hand from the check message.

- [x] ~~Test first: `tests/unit/map-verification.test.ts` (a stale value is written; prose and CRLF are kept; a matching document, an unknown claim, an unusable metric and an opted-out document are not written).~~ (done, d6425e5)
- [x] ~~`measureReports` in `src/check/metrics.ts`: one reader of the four metric reports, for `check` and for `map`.~~ (done, d6425e5)
- [x] ~~One `judge` of a claim in `src/check/verify.ts`; `verifyDocs` and the new `syncClaims` both use it.~~ (done, d6425e5)
- [x] ~~`map` updates the Verification values of the Markdown documents in its report folder and logs each change.~~ (done, d6425e5)
- [x] ~~Review, simplify, clones, full suite, doc gates, help text and `docs/design.md`, CHANGELOG. Review fixes: the BOM is kept, an unreadable document only warns, only a rewritable cell is reported.~~ (done, d6425e5)
- 2026-11-05 five-axis: speed - map reuses its own reports, no second graph build; stability - 9 tests incl. BOM, CRLF, non-UTF-8, U+2028; reliability - a bad document warns, the gates and hooks still run; security - n/a; maintainability - one `judge` and one `walkRows` for check and map. clones 0, 0, 1 before and after; declined: `statsJson`/`symbolJson` in `src/docs/report.ts` (JSON shapes differ).

## docs: more languages and docstring formats (from mintlify/writer, MIT)

- [x] ~~L0 Language registry for `docs`: one analyser and one grammar entry per language. `analyse.ts`, `index.ts` and `discovery.ts` stop branching on `python`.~~ (done, 06a928e)
- [x] ~~L1 Grammars: bundle nine tree-sitter grammars (C#, Rust, Go, Java, C, C++, PHP, Ruby, Kotlin). Each loads from source, the Node bundle and the compiled executable. Dart dropped: its npm package does not load under web-tree-sitter 0.27.0 and names no repository. C# and Rust are bundled. Go, Java and Kotlin are bundled. C, C++, PHP and Ruby are bundled (12 grammars). Each other grammar is added in the PR of its analyser, so no release ships a grammar that nothing reads.~~ (done, 06a928e)
- [x] ~~L2 C# and Rust analysers first (map reads both; docs refuses them today). Exported rule, doc-comment form, parameters, stub anchor, dialect.~~ (done, 3ed7b8a)
- [x] ~~L3 Go, Java, Kotlin analysers.~~ (done, 2d38364)
- [x] ~~L4 C, C++, PHP, Ruby analysers; drop a language whose exported rule cannot be decided, with the reason.~~ (done, b8e09ab)
- [x] ~~F1 Docstring formats for `docs stub --style=`: port the writer templates as plain TypeScript, without type slots where the signature has types. Every stub keeps `STUB_MARKER`.~~ (done, 06a928e)
- [x] ~~F2 Widen dialect detection and M5. Compare old and new detection over a real corpus; the five existing dialect results must not change.~~ (done, 06a928e)
- [x] ~~N1 Mintlify MIT copyright notice for ported code. Update `docs/parity-docs.md`, `docs/design.md`, README. Measure the package size growth for the PR body.~~ (done, 06a928e)
- [ ] Measured on okio: 0 one-line body files and 0 delegation files of 327 (`docs/parity-docs.md`). Re-measure the Kotlin one-line class body defect (tree-sitter-grammars/tree-sitter-kotlin#10 and #12) and the delegation defect on the next grammar release. In PR 5, measure on square/okio how many files each defect makes unparsed, and how many of the delegation hits are the valid `by lazy { }` form. If PR 5 shows a bad unparsed rate, evaluate the equal-length sanitise precedent in `src/docs/typescript.ts`.
- [x] ~~C and C++: macros, file-scope variables and data members are not symbols. Measured on sds and fmt (pooled): function-like macros 18 of 96 header functions (18.8%), data members 18 of 96 (18.8%), `extern` variables 1 of 96 (1.0%). The 10% rule reports function-like macros and public data members; `extern` variables stay unreported. Source files keep exporting nothing (no header-less library in the sample; see `docs/parity-docs.md`).~~ (done, 683c1c0)
- [ ] Measured on sds and fmt: 0 array-reference files; export macros in 1 of 29 headers, below the 10% rule. Re-measure the C++ array-reference misread (`void g(int (&arr)[3]);`) and the rate of the export macro error (`EXPORT_API int f();`) on the next release of the C and C++ grammars. In PR 5, measure both on antirez/sds and fmtlib/fmt.
- [x] ~~Ruby: `private_constant` and the `# :nodoc:` comment are not read. Measured on rack: 18 `private_constant` calls, 11 `:nodoc:` marks. Both are now read; `:nodoc: all` also hides the members.~~ (done, 7cd85ee)
- [x] ~~L0a Registry for the two current languages (`src/docs/languages.ts`): discovery, analysis, the stub writer, the help text and the refusal read it. L0 stays open for the grammar entry of each new language.~~ (done, e3b4272)
- [x] ~~F1a Styles for the two current languages (`src/docs/styles.ts`): `google`, `numpy`, `rest`, `tsdoc`, `jsdoc`, and `--style=auto`. No flag keeps the 2.5.0 stubs (the docs goldens hold them). F1 stays open for the styles of each new language.~~ (done, e3b4272)
- [x] ~~G0 Docs goldens (`tests/golden/docs`), before any change to `docs` output.~~ (done, e3b4272)
- [ ] F1b The default Google stub in a NumPy or reST file mixes two dialects (M5). `--style=auto` avoids it; the default keeps the 2.5.0 form. Decide in a later minor release whether `auto` becomes the default.
- [x] ~~Ruby: a `:nodoc:` on the `end` line of a class, module or method does not hide the declaration. A mark on the line that closes the parameter list of a method also does not hide the method. RDoc reads all three (rdoc tests `test_class_module_nodoc` and `test_method_nodoc_stopdoc`). The reader reads the first line only.~~ (done, daa620d)
- [ ] Ruby: a trailing `:nodoc:` hides every declaration that starts on the row of the comment (`def a; end; def b; end # :nodoc:` hides `a` and `b`). RDoc applies the mark to the declaration before the comment. A fix needs the column of each declaration and of the comment.
- [ ] Ruby (low): a top-level `private_constant :B` hides `class A::B`. The check compares the last name segment only. The code is not valid Ruby, so such code is rare.
- [x] ~~C and C++: a member with no name (an anonymous union or struct member) gave an exported `<anonymous>` property. The member now gives no symbol; the members of the union still give one property each.~~ (done, fe61460)
- [x] ~~Ruby: a bare `:nodoc:` on a class or module now also hides the methods directly in it, as RDoc does (`Context#add_method` drops a method when the container has `document_self` off). Measured on rack at `da90464`: exported 745 to 732, MUST 447 to 434.~~ (done, fe61460)
- [ ] C and C++ (low): a member line with several names repeats each doc issue once per name. For example, a stale `@param` on `int a, b;` counts M3 twice. The names share one doc comment.
- [ ] C (grammar): an unnamed bitfield (`int : 5;`) makes the file unparsed. The tree-sitter C grammar gives an ERROR node for the line. The fix is in the grammar or in a text rewrite before the parse.
- [x] ~~2026-11-08 · five-axis pass (docs registry and styles). Speed: one registry lookup per file, no extra read or parse. Stability: goldens pin the stub text byte for byte; no wall-clock or order dependence added. Reliability: two 2.5.0 defects fixed (stub indent on an aligned signature line, NumPy description read as a parameter); an unknown or foreign style exits 2 before any write. Security: no new input surface beyond one flag value, checked with `Object.hasOwn`. Maintainability: the language names live in one registry; clones 0 exact, 0 text, 1 near pair before and after (the pair is outside this diff). Left: the CLI summary is the only help text outside `docs/index.ts` that reads the registry.~~ (done, e3b4272)
- [x] ~~Review fixes of the C, C++, PHP and Ruby readers: H1 to H4, M1 to M5, L1 to L3, with a test for each.~~ (done, f3ea13b)
- [x] ~~2026-11-08 · five-axis pass (C, C++, PHP review fixes). Speed: one extra tree walk per C or C++ file (the name-count check); no extra parse. Stability: 16 new tests; the full run gives 2156 pass, 1 skip, 0 fail (2140 pass before). Reliability: five silent losses now give a visible result (an unparsed file, an M1 issue that stays, a variable that is not a function). Security: no new input surface. Maintainability: the shadow rule moved from a cfamily post-pass into one driver hook, `shadowKeyOf`. Declined: merging the clone pair `read` in `php.ts` and `readDoc` in `rust.ts`. The pair is a shape coincidence: seven readers return the same four-field literal, and the shared parts (`firstProse`, `proseOf`) are already shared. Left: one symbol for each declarator of a multi-name declaration (design 16.3), measured in PR 5.~~ (done, f3ea13b)
- [x] ~~`map`: a `tsc -p` command that emits nothing (`--noEmit`, or `compilerOptions.noEmit` directly or through a relative `extends`) seeds no entry roots. A build command in the same script still seeds.~~ (done, a862d07)
- [x] ~~Ledger gap (preexisting on `main`): the M1 mutation "The bin targets of the root package are not roots" was caught only by the smoke test, not by `tests/unit/depgraph-m1.test.ts`. `docs/fix-ledger-audit.md` now records `caught by its own test`, so `bun run audit:ledger` reports every mutation locked.~~ (done, 9f1b94a)
- [x] ~~2026-11-16 · five-axis pass (noEmit tsconfig roots). Speed: one extra read of each `tsc -p` config and its relative `extends` chain. Stability: 5 new tests (3 noEmit forms, a mixed script, an emitting control); the full run gives 2202 pass, 1 skip, 0 fail. Reliability: a typecheck config no longer makes every included file a root, so `reachableFiles` and `testOnlyFiles` mean something again (UPT: 389 of 389 `src/` files were roots). Security: no new input surface. Maintainability: one function, `emittingTscConfigs`, owns the command split; the F17 mutation anchor moved with the loop. Left: an `extends` array and a package-name `extends` are not followed.~~ (done, a862d07)
- [x] ~~`docs` states its scope on every run (`scope:`, `not checked`, `not counted`). The option `--constants` (config key `constants`, default off) puts the exported constants of TypeScript and JavaScript in scope. Measured on neural-computer: the dependency report counts 395 exports. The exports split into 82 counted (6 classes, 33 functions, 31 interfaces, 12 types), 49 constants and 264 re-exports. The gate figure 90 is 82 plus 8 Python functions. With `--constants`, the gate adds 19 MUST issues there. Left, by design: a local declaration that an export list names (`function h() {}` and `export { h }`) stays not exported. A language other than TypeScript and JavaScript keeps no count of the declarations that it skips.~~ (done, 65d176b)
- [x] ~~The npm package declares no runtime dependency (design 2, 11.1). Measured on 2.11.0: `npm install` in an empty folder gives `js-yaml` 5.4.2 and `argparse` 2.0.1, although `dist/cli.js` bundles js-yaml. `js-yaml` moves to `devDependencies`; `NOTICE` holds its MIT text; `tests/unit/package-tarball.test.ts` packs, installs and runs `map` on the tarball. Left, outside this row: `smol-toml` (BSD-3-Clause), `web-tree-sitter` and the grammar `.wasm` files are bundled with no `NOTICE` entry, and the compiled executables ship without `NOTICE`.~~ (done, 901bbb8)
- [x] ~~The documentation gate reads the exported constants of the repository itself (`repo-tools docs check --constants`): 3 constants have no doc comment (`TARGETS`, `MUTATIONS`, `KOTLIN`). Write the comments and set `"constants": true` in `.code-docs.json`.~~ (done, 901bbb8)
- [x] ~~`repo-tools privacy`: the privacy check ships as a command (`scan`, `check-staged`, `check-msg`, `check-push`) with secret rules, a policy by remote visibility, config, `.privacy-accept`, and machine hooks (`hooks install`, `status`, `uninstall`, `adopt`, `release`). `scripts/privacy-check.ts` keeps no rule of its own.~~ (done, 962c2bb)
- [x] ~~The table of contents of the generated `DEPENDENCY_GRAPH.md` links only to sections that the file holds. One section list gives the table and the headings. A test checks every in-file anchor of every report that `map` writes.~~ (done, c1c3f5e)
- [x] ~~The drift gate `check` reads a table row outside the Verification section when its Source cell names a metric. A hand-written count in a Key metrics table cannot go stale while the gate passes. Left, outside the gate: the sizes in the directory tree and the unit test count of `OVERVIEW.md`.~~ (done, c1c3f5e)
- [x] ~~`clones` (and `docs`) read a tagged template with an invalid `\u` or `\x` escape, such as ``String.raw`\usepackage{x}```. ES2018 allows it. The grammar gives error nodes, so the file counted as a parse error. A file with a parse error stays named in the summary and counted, and exits 0 by design (design 17.7).~~ (done, 74d08ca)
- [x] ~~The tests that run git in a scratch repository do not read the git config of the machine (`tests/unit/git-env.ts`, `isolatedGitEnv`: `GIT_CONFIG_GLOBAL` is an empty file, the system config is off). On a machine with a global `core.hooksPath`, 8 tests failed because the machine hook refused the commits of a scratch repository (`privacy-accepted`, `ste-options`, `privacy-check`). A test of the privacy hooks still builds its own temporary home.~~ (done, f502690)
- [x] ~~`src/privacy` has a mutation runner (`bun run mutants:privacy`, `scripts/mutation-run.ts`) and a mutant list (`scripts/mutants/privacy.json`) for the fail-open classes: an unknown visibility that counts as private, a size limit that skips content, a cache that keeps "private" for too long, an accept-list match that is too wide, a hook that exits 0 on an error, and a run of `hooks adopt` that stops or hides a failure. Each non-equivalent mutant is killed by an assertion; CI runs the list check.~~ (done, 4cae3a3)
- [x] ~~`githubVisibility` trusts a cache entry that is stamped in the future (a clock that moved back, or an edited cache file), so a "private" answer can keep for longer than its time to live. The provider is asked again for such an entry.~~ (done, 4cae3a3)

## 2026-12-28 documentation sweep

- [x] Sweep of `docs/`, the root markdown and the scripts folder on branch `docs/sweep-2026-12-28`,
  left uncommitted on purpose. Struck 161 completed rows above with the commit that closed each one
  (`git blame` of the tick line, checked against `git log` and the code); closed 3 rows that had
  shipped but stayed open (tagged-template escape `74d08ca`, the `abstract` and `export type *`
  rewrites `4f329e9`, the M1 ledger gap `9f1b94a`); revised the stale open rows (line numbers, the
  D-token count, the `clones` language list); refreshed the README version 2.12.0 to 2.17.0 and the
  release link, and added the missing `privacy` row; scoped the present-tense subcommand claim of
  `docs/design.md` to version 1; added `docs/README.md`, `docs/archive/README.md` (no file qualified
  for the archive, with the reason) and `scripts/README.md`. Verified: `bun test` 2737 pass, 0 fail;
  `bun run lint` clean; `bun run check:design` 0 dangling; `repo-tools check . --docs=docs/architecture`
  passed; `repo-tools ste` adds 0 problems to `docs/design.md`. No CHANGELOG entry: the sweep
  instruction forbids one.

## Website

- [x] Generate the project page and searchable command reference from the README and the CLI registry.

## Privacy push check

- [x] `check-push` uses tens of gigabytes on a merge commit of large regenerated files: `git log -p --cc` needs memory in proportion to the product of the lines that the two sides removed.
- [x] ~~2026-12-31 · five-axis pass (merge commits in the push check). Speed: git used 39 GB for about 3 minutes on a merge of large generated files; the same merge now takes 6 s and 199 MB; a merge costs one `git diff` process for each parent. Stability: 8 new tests (2746 pass, 2 skip, 0 fail); the C++ scanner timing test measures its two sizes in turns. Reliability: verified on the merge that failed. Security: the rule is the same, a line counts when it is new against every parent; one co-author line of a squash commit is now accepted. Maintainability: reuses the parent intersection of `check-staged`. Left: `parseDiff` still reads combined diffs, and no caller makes one now.~~ (done, 6d7e558)

## API reference

- [x] `repo-tools api`: reference pages from the compiler of the documented repository, with `--check` and `--html` (design 18).
