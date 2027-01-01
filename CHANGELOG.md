# Changelog

All notable changes to this project are recorded in this file. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). The project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

## [2.18.2] - 2027-01-01

### Fixed

- `repo-tools api`: the source link of an export that a library declares goes to the npm page of the library. Before, it named a file below `node_modules` in the repository, which does not exist there. The page is in the category of the entry file.

## [2.18.1] - 2027-01-01

### Fixed

- `repo-tools api` writes the complete text of each type. Before, it cut a type alias at 600 characters, a constant at 400 and a member at 200, so a long signature ended in `...`.
- A link `(<export>.md)` in hand-written content goes to the page of that export in its category folder. Before, the link was dead when the two exports were in different categories.

## [2.18.0] - 2026-12-31

### Added

- **`repo-tools api`** writes one Markdown reference page for each public export of a TypeScript repository: the call form, the import line, the documentation comment, each signature with its inferred types, the public members, the examples and the source link. `--check` fails on a page that is not current. `--html=<dir>` also writes a website of self-contained pages in the style of the MathTS reference: a home page with a card for each category, category pages, an API index and one page for each export. The settings are in the `api` section of `repo-tools.config.json` (`docs/design.md`, section 18).
- The command uses the TypeScript compiler that the documented repository has installed, version 7.1 or later. `repo-tools` still has no runtime dependency.

### Changed

- The development dependency `typescript` is version 7.1.2.

### Fixed

- The history accept-list of this repository held one entry two times and one sha that a squash replaced, so the privacy scan and the CI of `main` failed.

## [2.17.2] - 2026-12-31

### Fixed

- `privacy check-staged` no longer reads a line that a parent of a merge in progress already holds. Before, it compared the staged merge with each commit of `MERGE_HEAD` only when a baseline remote held that commit, so a merge of a public branch in a repository without a baseline was refused for lines that the branch brought in. It now reads only a line or a path that is new against `HEAD` and against every commit of `MERGE_HEAD`, as `check-push` reads a merge commit. Each parent is compared on its own, never with git's combined diff.
- The e-mail rule no longer reports an address on a domain that RFC 2606 or RFC 6761 reserves: `.invalid`, `.example`, `.test`, `.localhost`, and `example.com`, `example.net` and `example.org`, also their subdomains. This holds for content, paths and commit messages. The self-test plant of the e-mail rule uses a domain that is not reserved, so it still fires.

## [2.17.1] - 2026-12-31

### Fixed

- `privacy check-push` no longer asks git for a combined diff of a merge commit. git needs memory in proportion to the product of the lines that the two sides removed, so a merge of large generated files used tens of gigabytes. The command now compares the merge commit with each parent.
- The timing test of the C++ scanner measures its two input sizes in turns, so one slow moment of a test machine no longer fails it.

### Added

- Run `bun run tools:deps` or `bun run tools:deps:full` to update the architecture reports from the local CLI.

- The project website includes a searchable reference for every registered subcommand. Run `bun run docs:site` to generate both pages from the README and CLI help.

## [2.17.0] - 2026-12-22

### Added

- **`repo-tools map` reads C and C++.** The two are one language with the id `cpp`. The edges are the `#include` lines. The include folders come from `map.includeDirs`, else from a `compile_commands.json`, else from the includes of the repository, and the run prints them. Each include line has one outcome: a file of the census, another file of the repository, a standard header, an external header, a header that the build makes, no file (broken) or a macro. The key `includes` of `dependency-graph.json` holds the counts, and `DEPENDENCY_GRAPH.md` has the section "Includes and Units".
- **Units.** A C or C++ header and its source file are one unit. `dependency-graph.json` holds the `unit` of each file and the `pairedSources` of each header. `dependency-layers.json` holds the cyclic components of the units in `unitCyclicComponents`.
- **`repo-tools query order`** sorts the files of a repository in any language by the files that depend on them. Each row has the direct and the transitive dependents, the number of needed files and the cyclic component. `--units` gives one row for each unit, with the count of the dependents through header files. `--limit`, `--sort=transitive|headers|direct` (the first key of the order; `headers` sorts the units of a large cycle by the count through include lines), `--format=tsv|json|md` (a tab and a line end in a cell are written as `\t` and `\n`, and md writes a pipe as `\|`), `--status=<table>` (joins a table of path and state and puts the open files first; a path with two states is an error) and `--done=<states>` change the report.
- `map --language=<name>` and the config key `map.language` choose the language of a repository with several languages.
- `map` settings for C and C++: `headerSuffixes`, `sourceSuffixes`, `vendorDirs`, `includeDirs`, `buildDirs`, `generatedHeaders`, `externalHeaders`, `headerFolders` and `sourceFolders`. `query` setting `doneStates`.
- **`repo-tools clones` reads C and C++.** One language, `cpp`, covers the files of the census of `repo-tools map` (a `.c` file uses the C grammar). The units are function definitions at namespace level, methods in the class and out of line, constructors, destructors, operators, templates, `extern "C"` functions and lambdas that a name holds (new unit kind `dtor`). The container holds the namespaces and the class. The normal form erases names, literals and types, and keeps `const`, `static`, the way a value passes (value, reference, pointer), the kind of a cast and the name of a macro call. The label sequence starts with the way the result and the parameters pass, so two bodies that differ in `const` or in a reference are not one exact group (`docs/design.md`, section 17.12). Test code is the census rule for test folders and test file names, and the folders of `map.tests`.
- A text rewrite hides macros from the parser and keeps the length of the text: an export macro between `class` and the name, a macro before a return type, a macro call with no semicolon, a CUDA qualifier and launch, an unbalanced `#if` group, a brace list as a default argument. The setting `clones.macros` (flag `--macros=<name>,<name>`) names more macros; its default holds the CUDA qualifiers.
- The summary adds the line `functions with a parse error=N` for a run that keeps a C or C++ unit, and the inventory adds `parseError: true` to such a unit.
- `--unreferenced` does not count a declaration in a header as a use. A function that is defined out of line is a candidate when its declaration is public and not virtual. A constructor, a destructor, an operator, `main` and a virtual function are never listed.
- `clones` takes the census settings of `map` (`map.headerSuffixes`, `map.sourceSuffixes`, `map.vendorDirs`, `map.tests`).

### Changed

- The message of `map` for a repository without a source file names C and C++. A folder where C and C++ files are the largest language now gives a C++ graph. Before, `map` read the largest of the other languages.
- The dependency matrix and the summary find the importers of a file in one pass. The reports are the same, and the time grows with the number of imports and not with the square of the number of files.
- The messages of a `clones` run that finds no file now name five languages: `no TypeScript, JavaScript, Rust, C or C++ file in the src area`.
- `functionDeclaratorOf`, `leafOf` and `leafName` are exported from `src/docs/cfamily.ts`, so `clones` reuses the declarator walk of `repo-tools docs`.

## [2.16.0] - 2026-12-22

### Added

- **`repo-tools clones` reads Rust.** The units are `fn` items, methods of `impl` and `trait` blocks (the container is the type, or `Type as Trait`), nested functions and closures that `let` binds. `exported` is any `pub` form, and `doc` is the `///` text above. The Rust normal form erases names, literals, types, comments, attributes, lifetimes and parentheses, and keeps operators. A macro call keeps the macro name and the tokens of its token tree (`docs/design.md`, section 17.9). Test code (`#[test]`, `#[cfg(test)]`, `tests/` and `benches/` files, a `#[cfg(test)] mod name;` file) is left out unless `--include-tests` (or `clones.includeTests`) is set. Each such unit has `test: true` in the inventory. With `src` set to `auto`, a Rust repository reads the `src` folder of each crate and needs no `package.json`. A file extension picks the language through one table (`src/clones/languages.ts`), and a group or a pair never holds two languages. TypeScript output is byte-identical to 2.15.0 on this repository and on memoryjs.
- **`repo-tools clones --unreferenced`** (config key `clones.unreferenced`, `--search-max-bytes`): adds the report `unreferencedCandidates` to `clones.json` and one line to the summary. A candidate is an exported unit whose name occurs once in the text of the repository. The report is in `clones` and not in `query`, because `query` parses no source and has no function inventory.
- `clones` settings `includeTests`, `unreferenced` and `searchMaxBytes`; new unit kind `closure`.
- **`renovate.json`: self-hosted Renovate config.** Renovate opens dependency-update pull requests for the bun-managed root, which Dependabot cannot update. The config sets no day or hour limit: the start time of the Renovate run is the only schedule. At most one pull request is open, and at most one new pull request opens per hour. Non-major `devDependencies` updates form one group. Lock file maintenance is on, with no day or hour limit, because Renovate does not read versions from `bun.lock`. Security alerts open pull requests at any time. The `github-actions` manager is off (Dependabot owns it), and `engines` and `packageManager` are never bumped.

### Changed

- The messages of a `clones` run that finds no file now name the three languages: `no TypeScript, JavaScript or Rust file in the src area`.
- `candidateFiles` accepts `null` as the suffix set and then lists every file.
- `docRunAbove`, `containerOf`, `docLines`, `stubAnchor` and the `RUST` reader are exported from `src/docs`, so `clones` reuses the doc and attribute walks of `repo-tools docs`.

## [2.15.0] - 2026-12-09

### Added

- `privacy check-push` has baseline remotes for a fork. The local git config key
  `repo-tools.privacyBaselineRemote` names a remote (the key can have many values). The check
  uses the remote only when its URL is a GitHub repository that is public now, with no read of the
  visibility cache. The check reads the branch tips with `git ls-remote --heads`, and a commit that
  a tip holds counts as held. A remote-tracking ref is not proof. A remote that fails a step gives
  no baseline, and the check prints the name and the reason.

### Fixed

- `privacy check-staged` refused the merge of a public upstream because of lines that the upstream
  already held. In a merge of a commit that the baseline holds, the check now reads only a line
  that is new against every parent. A merged commit that the baseline does not hold is read as
  before.
- A git config that removes or changes the diff path prefixes (`diff.noprefix`,
  `diff.mnemonicPrefix`) hid a binary file from the staged scan and the push scan. The scans now
  set the prefixes.
- The path of a file with a space kept the tab that git puts after it in a diff.

## [2.14.0] - 2026-12-08

### Fixed

- `docs check <sub-folder>` ignored a `.code-docs.json` in the repository root. The check now uses the nearest file in the scanned folder or a parent folder, up to the git root; an exclusion path is relative to the folder of its file.

- `NOTICE` named only js-yaml of the 14 bundled packages. `bun run notice` now writes one section for each bundled package from its installed license file (`scripts/notice-packages.json`), and a test fails when `NOTICE` is stale or a devDependency is on neither list. The build workflow uploads `NOTICE` beside the compiled executables.

## [2.13.0] - 2026-12-08

### Added

- `bun run mutants:privacy`: a mutation runner for `src/privacy`. The list
  `scripts/mutants/privacy.json` holds 106 mutants in nine fail-open classes (among them an
  unknown visibility that counts as private, a size limit that skips content, a cache that keeps
  "private" for too long, an accept-list match that is too wide, a hook that exits 0 on an error,
  and a run of `hooks adopt` that stops at one failure or hides it) and in the modules policy,
  rules, scan, hooks, accept, config, git and index. A catch counts only when a test fails an
  assertion. `-- --check` runs no test, and CI runs it. The tests that kill the mutants are in
  `tests/unit/privacy-failopen.test.ts`. The runner is `scripts/mutation-run.ts` on the engine of
  `scripts/fix-ledger-audit.ts`, which now can judge by assertions only, run the own tests only,
  and run a baseline of chosen files.

### Changed

- Behaviour change of `repo-tools check` and of the Verification write of `repo-tools map`. A row of a
  table outside the Verification section is a claim now. The table needs a `Value` column and a
  `Source` column. The `Source` cell is exactly a graph report and a metric, for example
  `dependency-graph.json`, `totalSourceFiles`. Before, a hand-written Key metrics table could state
  289 source files while the graph held 346, and the gate passed. A document with such a stale row
  passed before and fails now. `map` writes the measured value into such a row, as it does for the
  Verification table. A row with another Source cell is not judged. A table in a fenced code block
  holds no such row (design 15.2).

### Fixed

- The table of contents of `DEPENDENCY_GRAPH.md` linked to `#package-dependencies`, a section that no
  report written by `map` holds. One list of sections now gives the table of contents and the
  headings, so each link has its target. The table numbers only the sections that the file holds,
  and an id that two sections would share gets a suffix. Behaviour change: the numbers of the entries
  after the Overview drop by one. `generateMarkdown` takes the package section as its last argument,
  and `insertPackageSection` is gone, because it could not change the table.
- The architecture documents of this repository said that the program has nine subcommands, since
  the privacy command joined the registry. A test now holds each statement of the count to the
  registry.
- `repo-tools clones` and `repo-tools docs` read a tagged template with an invalid escape. A test
  file that holds ``String.raw`\usepackage{x}`` is valid since ES2018, and the grammar gave error
  nodes for each `\u` or `\x` with no digits after it. So the whole file counted as a parse
  error, and `clones` reported `parseErrors=1` for `test/unit/tex-core-preload.test.ts` of
  SciengJS. The parse now runs after a rewrite of equal length that replaces the backslash of such
  an escape, so the fix covers the whole class. Behaviour change: a file with such an escape is
  read and no longer listed as a file with a parse error. A file that does not parse stays counted
  and named in the summary, and the exit code stays 0 (design 17.7).
- `repo-tools privacy hooks adopt --root` and `hooks release --root` stopped the whole run at a
  linked worktree: the main repository had removed the shared `core.hooksPath`, and the unset of
  the worktree found no key. The other repositories stayed unguarded. A linked worktree is now
  handled once with its repository and reported as covered. An unset of an absent key is success.
  A repository that fails no longer stops the run: each failure is named at the end, and the exit
  code is 2. Behaviour change: `hooks status --root` ends with a line that counts each state.
- `repo-tools privacy`: a cached visibility answer that is stamped in the future is no longer
  trusted. A clock that moved back, or an edited cache file, could keep a "private" answer for
  longer than its time to live. The provider is asked again instead.

## [2.12.0] - 2026-12-04

### Added

- `repo-tools privacy`: the privacy check is now a shipped command. `scan` scans each tracked file
  and each commit message. `check-staged`, `check-msg` and `check-push` scan what a commit or a
  push adds; content that the remote already holds never blocks a push. New `secret` rules find
  GitHub, npm, Anthropic, OpenAI, AWS, Google and Slack key shapes, a PEM private key header and a
  high-entropy assignment. A secret always blocks; another finding blocks on a public remote and
  warns on a private one. The settings come from one config file, and a repository accepts a
  reviewed finding in `.privacy-accept`. `privacy hooks install` sets a global hook folder that
  chains to the hooks of each repository; `hooks adopt` closes the gap of a repository with a
  local `core.hooksPath`, and `hooks status --root` lists each unguarded repository.
  A cached "private" answer keeps for 300 s only, so a stale cache can only make the guard
  stricter. An added binary file is scanned by its printable runs; a binary over `maxFileBytes`
  is an `unscanned` finding that blocks, and a diff over `maxDiffBytes` refuses with exit 2.

### Changed

- The documentation gate of this repository reads the exported constants. The key `"constants": true`
  is now in `.code-docs.json`, and `repo-tools docs check` on the root of the repository reports no
  MUST issue. Three exported constants had no doc comment: `TARGETS` (`scripts/build.ts`),
  `MUTATIONS` (`scripts/fix-ledger-mutations.ts`) and `KOTLIN` (`src/docs/kotlin.ts`). Each has one
  now. The package code does not change.

### Fixed

- The npm package declares no runtime dependency, as design sections 2 and 11.1 state. Version
  2.11.0 listed `js-yaml` in `dependencies`, so `npm install` also fetched `js-yaml` and `argparse`,
  although `dist/cli.js` already holds js-yaml 5.4.2. `argparse` is a dependency of the js-yaml
  command line only, and the bundle holds no code of it. `js-yaml` now sits in `devDependencies`
  with the same pin. `NOTICE` now holds the MIT licence text of js-yaml, because the bundle keeps
  only the one-line banner. A new test packs the product, installs the tarball into an empty folder,
  and checks that `npm ls --all --omit=dev` shows no dependency, that `NOTICE` holds the js-yaml
  licence, and that the installed `map` reads `pnpm-workspace.yaml` and writes
  `dependency-graph.yaml`. The bundle, the output and the compiled executables do not change.

## [2.11.0] - 2026-12-04

### Added

- `repo-tools docs --constants` puts the exported constants of TypeScript and JavaScript files
  (`export const`, `export let`, `export var`) in the scope of the gate. Each name needs a doc
  comment (M1). The key `"constants": true` in `.code-docs.json` does the same, and
  `--no-constants` overrides the key. The option is off by default, so no gate changes its result
  in this release. The option applies to `scan`, `stub` and `check`, also with `--paths` and
  `--paths-from`. A constant that holds a function has the parameters of that function for rule
  M3. `stub --constants` writes one stub for a statement that declares several names.

### Changed

- `repo-tools docs` states its scope on every run. Before, the line `PASS -- 90/90 exported
  symbols documented` hid that the gate does not read constants, enums and re-exports. On
  neural-computer, the dependency report counts 395 exports and the gate reads 82 of them.
  Now `check` and `scan` print three lines. The line `scope:` gives the kinds that the
  percentage counts, with their numbers. The line `not checked` gives, for TypeScript and
  JavaScript files, the constants, enums, re-exports and other forms that the run did not read.
  The line `not counted` names the languages whose skipped declarations nobody counts. With the option off, the `not checked`
  line also gives the number of MUST issues that `--constants` would add. The PASS line keeps
  its text and adds the short form in parentheses. `COVERAGE.md` has a section "Scope", and
  `coverage.json` has the new summary keys `exported_by_kind`, `not_checked`,
  `census_languages` and `not_counted_languages`. A pure re-export (`export { x } from`,
  `export *`) stays out of scope: the declaration site carries the comment.

## [2.10.0] - 2026-12-03

### Fixed

- `repo-tools map` no longer overwrites a hand-written file. A generated Markdown report is not
  written over an existing file that has no "GENERATED FILE" banner: `map` exits 1, names the
  file, and leaves it unchanged. A file with the banner is overwritten as before, and a missing
  file is written as before. The check is in the shared `writeReport`, so it covers every report.

### Added

- `--skip-report=<name,name>` and the config key `map.skipReports` name reports that `map` does
  not write, for example a hand-written `TEST_COVERAGE.md` and `test-coverage.json`.

## [2.9.1] - 2026-11-30

### Fixed

- `repo-tools clones`: a property named `abstract` (`abstract?: string;`) is valid TypeScript, and
  the grammar read it as an error. The file counted as a parse failure. `clones` now parses the
  same length-preserving rewrite that `docs` uses, so no position moves. On deepthinking-mcp the
  parse failures fall from 2 to 0.

## [2.9.0] - 2026-11-29

### Added

- `repo-tools check` reads each `path:N` reference in a document, such as `src/index.ts:160`. It
  reports a line past the end of the file, and a named symbol that is not on the line or the range.
  A code span with one identifier right before the reference names the symbol: "`handleAnalyze`
  in `src/index.ts:160`". A reference with no symbol is judged for the file length only. A path that
  names no file of the repository is not judged. `--line-refs=strict` (default `lenient`) also fails a bare `path:N` or `path:N-M` that no backticked
  symbol names. A line number in a document moves when the source
  moves, and no gate caught this before.

### Fixed

- `duplicate-symbols.json`: a declared export (`export interface X`) that shares its name with an
  aliased import (`import { X as BaseX }`) counts as an own definition again. The name-only
  `duplicates` list dropped it, so `duplicateCount` was one less than the classified lists.
- The tests that take more than a second on a quiet machine, or that start the command line as a
  child process, share one time limit of 20 s (`tests/unit/slow-test.ts`). Under load, these tests
  failed at the 5 s default.

## [2.8.0] - 2026-11-28

### Added

- `repo-tools ste` takes `--max-procedural=<n>` and `--max-descriptive=<n>`. The defaults stay 20
  and 25. A value that is not a whole number of 1 or more is a usage error with exit 2. The
  `ste` section of `repo-tools.config.json` sets the same limits, and an option wins over the file.

### Changed

- The CI test job has a `timeout-minutes` limit of 6. A lost runner fails in minutes. The tag run of
  2.7.0 lost the macOS test job for 45 minutes before it failed.
- `repo-tools docs check` on this repository reads a root `.code-docs.json` that excludes
  `tests/fixtures/` and `tests/golden/`. Those folders hold deliberate MUST issues for the docs gate.
  The whole-tree gate now passes (0 MUST issues). A unit test runs the same gate on this repository.
- `bun run cli` runs the process entry `src/bin.ts` from source. The script makes `map` read the
  entry as a root, so it no longer reports `src/bin.ts` as an orphan.

### Fixed

- The F42 records say what `map` does: without `--census-ok` it exits 1 and writes nothing, and
  `--census-ok` writes and warns. The ledger and the test header said "warns" and "exit 0".
- The M1 mutation of `audit:ledger` removes the bin roots from both paths that make them roots, so
  its own test catches it. Before, one path kept the bin target a root, and the audit reported the
  fix as caught by another test.
- `bun run audit:ledger -- --only F42` exits 0. Two of its three reverts were caught by a test of
  another file, so the audit counted them as gaps. Those reverts now name the census-refusal test file
  as their own lock.

## [2.7.0] - 2026-11-28

### Changed

- `map` refuses to write the Verification values while a source file on disk is not in the census
  (untracked and not ignored). Before, it wrote the values and then only warned, so the counts left out
  the file and `check` failed later in CI. Now `map` exits 1 and writes nothing, and it names each
  gap file (at most 20, then a count of the rest). This is a behaviour change for existing users: a
  run that only warned now fails. Run `git add` for the file, or pass the new `--census-ok` flag to
  write the values anyway; the output then says how many files the counts exclude. `--strict-census`
  keeps its meaning and cannot be combined with `--census-ok`.

## [2.6.1] - 2026-11-16

### Fixed

- The `main input checks` tests of `docs-compare` call `main` in the test process. Before, each case
  started a `bun` subprocess, about 170 ms each, and the seven cases of one test passed the 5 s
  test timeout when the full suite ran on a loaded machine. One test still runs the script as a
  subprocess, so the exit-code wrapper stays covered.
- Ruby: a `:nodoc:` mark on the `end` line of a class, module or method now hides the declaration.
  RDoc does the same. A mark on the line that closes the parameter list of a method also hides the method.
  Before, the reader read the mark on the first line only.
- `map`: a `tsc -p <cfg>` script command that emits nothing no longer seeds entry roots. A command
  emits nothing when it has the `--noEmit` flag, or when its config sets `compilerOptions.noEmit`
  directly or through a relative `extends` chain. Such a command is a typecheck, and its `include`
  names a compilation set, not entry files. Before, a typecheck config that included `src/**/*`
  made every source file an entry root. `reachableFiles` then equalled the file count, and
  `testOnlyFiles` was 0. A build command in the same script still seeds its roots.
  `tests/unit/entry-roots-noemit.test.ts` covers each form and an emitting control.

## [2.6.0] - 2026-11-08

### Added

- `scripts/docs-compare.ts` (`bun run compare:docs`) compares two `docs scan` reports (`diff`, exit 1 on
  any difference), writes one row of the parity table (`summary`), and gives a cause to each
  unparsed file (`triage`). The `triage` rewrites are measurement heuristics and change no report.
- `docs/parity-docs.md` records 2.5.0 against 2.6.0 (zero differences on eight repositories;
  on PITS-MRAS 2 fields of one symbol change, because 2.5.0 read no name from a combined NumPy
  entry),
  one public repository per new language, and the measurements that decided the C, C++, Kotlin
  and Ruby rules. The first 2.5.0 run found the NumPy entry regression that this release fixes.
- Four development dependencies, pinned to exact versions: `tree-sitter-c` 0.24.1,
  `tree-sitter-cpp` 0.23.4, `tree-sitter-php` 0.24.2 and `tree-sitter-ruby` 0.23.1. They hold the
  grammar files of the C, C++, PHP and Ruby readers. The lockfile also names `tree-sitter-c` 0.23.6
  below `tree-sitter-cpp`. That copy is a development dependency and does not ship.
- The grammar loader of `repo-tools map` loads the C, C++, PHP and Ruby grammars. The package and
  the executables carry four more `.wasm` files: 0.63 MB for C, 3.43 MB for C++, 1.06 MB for PHP
  and 2.11 MB for Ruby. The PHP grammar is `tree-sitter-php.wasm`, which reads a file that mixes
  HTML and PHP. `map` still refuses a repository of these languages. For a C or C++ repository it
  now counts `.c`, `.h`, `.cpp`, `.cc`, `.cxx`, `.hpp`, `.hh` and `.hxx` files as `cpp`. The
  unpacked package grows from about 15.0 MB to 22.2 MB (`npm pack --dry-run`, 19 files). The
  compiled Windows executable is 108 MB.
- `repo-tools docs` reads C and C++ (`.c`, `.h`, `.cpp`, `.cc`, `.cxx`, `.hpp`, `.hh`, `.hxx`),
  PHP (`.php`) and Ruby (`.rb`). One registry entry, `cpp`, reads both C and C++. A `.c` file
  therefore reports the language `cpp` in `coverage.json`, and `map` calls a C repository `cpp`.
  In a header, a C or C++ declaration is exported unless it is `static`, private, in an anonymous
  namespace, inside a function, or an out-of-class definition such as `A::f`. A source file
  (`.c`, `.cpp`, `.cc`, `.cxx`) exports nothing, because the header is the contract. A header
  guard of the form `#ifdef __cplusplus` / `extern "C" {` is blanked before the parse, so every
  position stays true. A PHP declaration is exported unless it is a `private` method, is nested
  in a function, or is in an anonymous class. A Ruby class or module is exported unless a method
  encloses it, and a Ruby method is exported unless a `private` or `protected` section,
  `private def`, `private :name`, `private_class_method` or a block hides it. The new dialects are
  `doxygen`, `phpdoc` and `yard`. The `stub` styles have the same names. A Ruby style `rdoc` is
  not built, because no evidence selects it. Limits: a C++ function with an array-reference
  parameter (`void g(int (&a)[3]);`) is read as a variable by the grammar, so `docs` reports
  that file as unparsed. An export macro before the type (`EXPORT_API int f();`) is an error
  node, so `docs` reports that file as unparsed. An Objective-C `.h` file reads as C++ and is
  unparsed. A PHP doc between an attribute list and its declaration is not found.
- The doc driver of the tree-sitter analysers takes a fourth optional hook, `reports`. A reader
  uses it to skip a node of a declaration type that is not a symbol, for example a variable
  declaration. `stub` has three new styles: `doxygen` (a `@brief` summary line, `@param` and
  `@return`), `phpdoc` (`@param $name`, with no type) and `yard` (`#` lines with `@param name` and
  `@return`, with no type bracket).
- `repo-tools docs` reads Go (`.go`), Java (`.java`) and Kotlin (`.kt`, `.kts`). A Go name is
  exported when its first letter is upper case; a Go doc is the `//` run with no blank line above
  the declaration. A Java declaration is exported when it is `public` or `protected`, or is a
  member of an interface, and each enclosing type is exported too. A Kotlin declaration is exported
  unless it is `private` or `internal`. The new dialects are `godoc`, `javadoc` and `kdoc`, and
  `stub` writes the three styles (`godoc` is one line that starts with the name; `javadoc` and
  `kdoc` write `@param` and `@return`). The Kotlin grammar 1.1.0 gives an error node for a class
  body that closes on the line of its last member (`class C { fun f() {} }`), so `docs` reports
  such a file as unparsed (tree-sitter-grammars/tree-sitter-kotlin#10 and #12). The grammar also
  reads a class body after a delegation (`class A : B by c { }`) as a trailing lambda, with no
  error node, so `docs` reports such a file as unparsed too.
- `repo-tools docs` reads C# (`.cs`) and Rust (`.rs`). Each language has a tree-sitter analyser
  with its own exported rule: C# `public` or `protected` on the declaration and each enclosing
  type; Rust the bare `pub` on the item and each enclosing module. The doc of a C# declaration is
  its `///` run or `/** */` block; the doc of a Rust item is its run of outer doc comments, across
  attributes. Rule M3 reads `<param name="x">` in C# and the bullets of `# Arguments` in Rust. The
  new dialects are `xmldoc` and `rustdoc`, and `stub` writes both styles. A `.cs` file below `obj`
  or `bin` is generated and is not read. `coverage.json` can now hold the kinds `struct`, `enum`,
  `trait` and `property`.
- The npm package and the executables carry the tree-sitter grammars of C#, Rust, Go, Java and
  Kotlin. The unpacked package grows from about 4.4 MB to 15.0 MB (`npm pack --dry-run`). A grammar
  ships only with the analyser that reads it. The Kotlin grammar is the community build 1.1.0.
- The doc driver of the tree-sitter analysers takes three optional hooks (`docSiteOf`, `adjacentDoc`,
  `nameOf`), and `read` gets the declaration. The hooks serve Go, Java and Kotlin. C# and Rust use
  none, and their output does not change.
- `NOTICE` holds the MIT licence of mintlify/writer, from which the node kinds, the default doc
  forms and the stub templates derive. The npm package ships it.
- Golden sets `cs-repo` and `rs-repo` for `repo-tools map`. They fix the output of the C# and Rust
  readers of `map`, which stay regular-expression readers.

- `repo-tools docs stub --style=<style>` selects the docstring form: `tsdoc` or `jsdoc` for
  TypeScript and JavaScript, `google`, `numpy` or `rest` for Python. `--style=auto` follows the one
  dialect of each file. With no flag the stubs are the 2.5.0 forms, byte for byte (the docs goldens
  hold this). A style of another language exits 2 before any file is written. The templates follow
  mintlify/writer (MIT).
- A language registry (`src/docs/languages.ts`) for `repo-tools docs`. Discovery, analysis, the
  stub writer, the help text and the refusal message read it, so a new language is one entry.
- Golden tests for `repo-tools docs` (`tests/golden/docs`, `tests/unit/docs-golden.test.ts`). They
  record the `scan` reports, the output of a dry-run and an applied `stub`, and each stubbed
  source file of the `mixed-repo` fixture (Google, NumPy, reST, TSDoc and JSDoc files). Rewrite
  them with `bun scripts/update-docs-goldens.ts`. The goldens hold the 2.5.0 result, so a later
  change to `docs` output shows as a golden diff.

- The C and C++ reader makes a file unparsed when one declaration declares several names: two
  functions (`int m1(void), m2(void);`), a typedef with two names, or a typedef of a tag body with
  a pointer name (`typedef struct Point {..} *PointPtr;`). The check runs for the C grammar too.
  The report keeps one name per declaration, so a second name would leave the gate silently.
- The C and C++ reader clears the export flag of an undocumented copy only for a free function
  with the same scope, name and parameters. The driver gains the optional `shadowKeyOf` hook. The
  scope holds every level of a nested qualified name (`S::Inner::in` keys on `S::Inner`).
- The C and C++ reader skips anonymous enums, structs and unions, and function-pointer variables
  and data members (`int (*hook)(int);`). `void (*signal(int, void (*)(int)))(int)` is a function
  with the parameters `sig` and `func` and a return value.
- The C and C++ reader reads the return type of a template function, exports a static template
  member of a struct, names a conversion operator `operator int`, gives the parameter `args` for
  `Args&&... args`, and finds the doc above a single `extern "C" int f(int);`.
- The C and C++ reader reports a function-like macro of a header (`#define SQ(x) ...`) as a
  function, and a public data member as a property. A function-pointer member
  (`int (*cb)(int);`) is a property. The reader does not report a member with no name (an
  anonymous union or struct member), an object-like macro or an `extern` variable.
- The Ruby reader does not export a class or module that `private_constant` names in the same
  body, or a declaration whose first line carries `# :nodoc:`. A bare `# :nodoc:` on a class or
  module also hides the methods directly in the class or module. RDoc does the same. A nested class
  or module stays exported. `# :nodoc: all` hides every member, nested classes and modules included.
- The Doxygen dialect also holds `@ingroup`, `@def`, `@var`, `@fn`, `@typedef`, `@struct`, `@enum`
  and `@copydoc`. The PHPDoc dialect also holds `@psalm-*` and `@phpstan-*` tags.
- A PHPDoc or Javadoc that holds only an inline tag (`/** {@inheritDoc} */`) has an empty summary.

### Fixed

- Ruby: `private_constant "K"` and `private_constant 'K'` hide `K`, as the symbol form does. The
  string form also counts for `private`, `protected` and `private_class_method`. A `:nodoc:` mark
  counts only at the start of the comment (`# :nodoc:`), so a `:nodoc:` later in the prose does
  not hide the declaration.
- Python, NumPy dialect: a bare entry `x:` with no description and no deeper next line gives the
  name `x` again, as 2.5.0 did. A combined entry `x, y : int` gives both names.
- C and C++: a data member with several names (`int a, *b;`) gives one `property` symbol per
  name. The symbols share the doc comment and the anchor of the member line. Before, the line gave
  no symbol. The shared driver takes a new optional hook, `declaratorsOf`, for such a member. A
  function or typedef with several names still makes the file unparsed. A function-like macro in
  a class or struct body now has the kind `method`, not `function`.
- `docs-compare diff` keeps a repeated symbol key or file path: the second copy gets the suffix
  ` #2`, the third ` #3`, and so on. Before, the later copy replaced the earlier one. Every mode
  exits 2 on a file record without a `path` text, a `symbols` list, or an `error` text or null.
  `summary` exits 2 when a field of the parity row is not a number.
- `docs-compare triage` counts header functions without the rows of function-like macros, reads
  the access specifiers of a struct or a union as well as a class (a struct starts public), and
  blanks the `extern "C"` guards before the parse, as the analyser does. `triage` skips a header tree
  with an error node.
- `docs` no longer reads a NumPy description line as a parameter. A line such as `Note: x` under
  an entry of the Parameters section gave a parameter named `Note`, so rule M3 failed a correct
  docstring. The entries are now the lines at the smallest indent of the section. Each entry is
  read alone, so an entry whose description starts on the next line (`eps:`) keeps its name.
- `docs stub --apply` no longer reverts a Python file whose function signature continues on an
  aligned line. The stub took its indent from the last line of the signature, so the docstring
  landed deeper than the body and the file no longer parsed. The stub now takes the indent of the
  first code line of the body (a blank or comment line does not count), or the `def` indent and
  four spaces.
- `docs` ends a NumPy Parameters block at any underlined header, for example `Warnings`. A section
  name outside the known list let the block run on, so a line such as `Note: x` read as a stale
  parameter.

## [2.5.0] - 2026-11-05

### Added

- `repo-tools map` writes the values of the Verification tables in the Markdown documents of its
  output folder. Map replaces each mismatched value with the measured value and logs an `Updated:`
  line for each change. Map keeps an unknown claim, a truncated count, a tainted metric and an
  opted-out document unchanged, so `repo-tools check` still reports them. A stale count no longer
  needs a hand edit.

### Changed

- CI runs the macOS jobs on `macos-15`. GitHub no longer supports the `macos-14` image, so
  those jobs were cancelled before any step ran.
- `check` and `map` share one claim judge (`src/check/verify.ts`) and one reader of the metric
  reports (`src/check/measure.ts`). The messages of `check` are unchanged.

## [2.4.0] - 2026-11-03

### Added

- The five hand-written architecture documents `OVERVIEW.md`, `ARCHITECTURE.md`, `COMPONENTS.md`,
  `DATAFLOW.md` and `API.md` in `docs/architecture/`. Each ends with a Verification table that
  `repo-tools check` reads. The root `README.md` has a Documentation section that links all ten
  architecture documents and the design document.
- The config key `dispatchCalls` (in section `depgraph` or `map`) lists the calls that register a typed-dispatch
  constant. The duplicate report tagged only the call `mathTyped` as `DISPATCH_VARIANT`. Repositories with other
  registration calls received a `TRUE_DUPLICATE` for each registered name. The default list is
  `["mathTyped"]`, and with the default the reports are byte for byte the reports of 2.3.0. An empty list switches
  the tag off. `repo-tools map` and `repo-tools check` both read the key, so the measured counts agree. The note in
  `duplicate-symbols.json` and the text in `duplicate-symbols.md` show the names of the listed calls.
  `docs/design.md` section 5.1 states the rules.
- `repo-tools ste --require=<path>` states that the gate must cover a file. The option repeats. The run exits 2 when
  the file does not exist, or when the run did not examine it. A document that someone deletes inside a folder that
  still exists gave no finding before.
- `repo-tools ste --since=<rev>` keeps only the findings on the lines that the working tree adds or changes since the
  git revision `<rev>`. A long document with old findings can now gate a new edit. A sentence-length finding counts
  when any line of its paragraph changed. The totals line gives the number of hidden findings. `docs/design.md`
  section 9.1 states the rules. A run without the two options gives the same output as before.
- The summary of `repo-tools clones` lists the files with a parse error, one path on each line, in code-unit order.
  The summary gave only the number before, so a reader could not act on it. The new setting `parseErrorList` (flag
  `--list-errors`, default 20) sets the most paths in the list. `clones.json` does not hold the setting. A run
  without parse errors gives the same output as before. `docs/design.md` section 17.7 states the format.
- `docs/parity-clones.md` has a second repository, deepthinking-mcp (243 files). 1,172 units are the same, and the
  command finds all 12 exact groups of the prototype. The 29 units that only one side reports lie at the cutoff of
  50 labels, except two functions that are mostly template strings. Tree-sitter makes a node for each escape
  sequence of a template string, and the prototype makes one node for each template element.

### Changed

- The five duplicate functions that `repo-tools clones` found in this repository are merged. `realPath` is in
  `src/io.ts` (it was in `src/chunk/index.ts` and `src/depgraph/extensions.ts`). `rglobParts` is in
  `src/map/discovery.ts`, and `csprojParts` calls it. `summaryRowsOf` takes the two labels that differ, so the
  2.0.0 Markdown no longer has a second copy of the row list. The two type-only checks of `src/map/parsing.ts` share
  one helper. The output of every command is unchanged. The source has 41 lines fewer. `clones` now finds 0
  exact groups (it found 2) and 1 near pair (it found 8).
- The repository now has its own `docs/architecture/` folder. `repo-tools map . --out=docs/architecture` writes it:
  the dependency graph, the file inventory, the duplicate and unused reports, and the test coverage. `repo-tools check`
  passes against it. Biome skips this folder, because the generator owns the format of its files.
- The privacy check (`scripts/privacy-check.ts`) keeps the hashes of the candidates of each word, so it hashes a word
  once. The scan of this repository took about 4.5 s on a Windows machine and takes about 1.5 s now, and the findings
  are the same. The test "this repository scans clean" timed out at the 5 s default of `bun test` on that machine.
  A memo of at most 20,000 words keeps the memory bounded.
- Every report of `repo-tools map` carries the `name` field of `package.json` as the project name. A report uses
  the folder name only when `package.json` has no name, or when the name is empty or not a string.
  `dependency-graph.json` and `dependency-graph.yaml` wrote the folder name before, so two checkouts of one repository
  gave two graphs. A committed `dependency-graph.json` changes once in a repository whose folder name differs from
  its package name. `tests/unit/map-project-name.test.ts` pins the rule, and `docs/design.md` section 14.4 states it.
- The two file lists of `TEST_COVERAGE.md` have the headings `Source Files Not Imported By A Test` and
  `Source Files Imported By A Test`. The headings said `Without Test Coverage` and `With Test Coverage`. The report
  counts a file when a test file imports it. A file that only an end-to-end spec runs was therefore on the first list
  under a heading that said it had no coverage. The text for an empty first list changed in the same way.
  `docs/design.md` section 14.2 states the basis.
- The README, `docs/design.md` (sections 17 and 17.8) and `docs/parity-clones.md` state the scope of `repo-tools clones`.
  The command serves the owner of one repository during a refactoring. A score ranks the pairs of one run. A count or
  a score does not compare between repositories, settings or tool versions. The two parsers of the parity record
  already give different pair counts on the same input. The parity record is a regression record for the choice
  of parser. No code changed.
- `docs/design.md` section 17.8 states that a decorator before a top-level function (the AssemblyScript `@inline`) is a
  parse error in tree-sitter-typescript. The summary lists the file, and the functions of the file still give units.
  The AssemblyScript sources of MathTS have one such file in 26. All 16 functions of that file give units with
  `--min-nodes=1`. No code changed.

### Fixed

- `repo-tools map` writes `typeOnly: true` for the edge of `export type * from 'm'` and `export type * as ns from
  'm'`. The grammar (`tree-sitter-typescript` 0.23.2) does not know this syntax and puts the word `type` inside an
  error node, so the edge held `typeOnly: false`. A cycle through such an edge counted as a runtime cycle. A
  committed `dependency-graph.json` changes in a repository that uses the syntax. `docs/design.md` section 14.4
  states the rule.
- `repo-tools ste` does not measure a list of identifiers against the sentence limit. A list item or a sentence
  whose only words are `and`, `or` and inline code is a list of names, not a sentence. A generated report of
  `repo-tools map` gave such a bullet of 32 words (limit 25), so `repo-tools ste` failed on its own output. A sentence
  with one prose word keeps the limit, and so does prose with many code spans. `docs/design.md` section 9 states the
  difference from the Python checker.

## [2.3.0] - 2026-10-22

### Added

- `repo-tools clones` lists the functions of a TypeScript or JavaScript repository and finds the functions that copy
  each other. It reads the source and writes files only when `--out` or the `clones.out` config key names a folder.
  A unit is a named function with at least 50 labels (`--min-nodes`). The command reports exact groups (the same label
  sequence) and near pairs (shared runs of labels, scored by Jaccard and containment). It prints a summary, and
  with an output folder it writes `inventory.jsonl` and `clones.json`. Every limit is a flag and a key of the new
  `clones` section of `repo-tools.config.json`. A flag overrides the file, and the file overrides the default.
  Exit code 0 means the run finished, 1 means the root holds no source file to read, and 2 means a usage or config
  error. `docs/design.md` section 17 gives the rules.
- `docs/parity-clones.md` compares the command with the prototype of the memoryjs duplicate-function audit on 292
  files. 1,368 units are the same. The command finds all 20 exact groups of the prototype. Every unit that only one
  side reports lies at the cutoff of 50 labels.
- The smoke test runs `clones` on a small repository that holds a planted copy, so the shipped bundle proves the
  command and its tree-sitter loader.

## [2.2.7] - 2026-10-22

### Fixed

- `repo-tools ste` exits 2 when any path in the argument list does not exist, and prints `ERROR: path does not exist:
  <path>` on stderr for each such path. Before, a mistyped path among valid paths was ignored and the run exited 0.
  The report of each valid path is still printed.
- The warning that `repo-tools map` writes for a `package.json` entry that does not resolve is shorter (15 words).
  It had 30 words, so `repo-tools ste` flagged the generated `FILE_INVENTORY.md`. A test now checks the word limit
  of every warning and that the generated report passes `repo-tools ste`.
- `repo-tools map` reads a folder named `test/` as a tests folder, as version 1.x did. Before, only `tests/` counted,
  so a file such as `test/setup.ts` got the area `src` in `FILE_INVENTORY.md` and counted as a source file in
  `TEST_COVERAGE.md`. The disposition legend and the `--tests` message name both folders.
- The `TEST_COVERAGE.md` note on the coverage policy no longer links `COVERAGE_POLICY.md`, a file that the tool does
  not write, and no longer names mathjs or AssemblyScript.
- The `Expected test` hint in `TEST_COVERAGE.md` names `tests/unit/<module>/`. It appears only when the repository
  keeps tests in `tests/unit/`. Other repositories get the plain list of untested files.
- The text of `duplicate-symbols.md` and of the `duplicate-symbols.json` note no longer names `Bucket C` or
  `AssemblyScript`.

## [2.2.6] - 2026-10-22

### Fixed

- `repo-tools map` finds the entry roots of an app whose build output is not `dist/` and whose sources are not
  only under `src/`. On an Electron app (main process built to `dist-electron/`, CLI built to `dist-cli/`, renderer
  loaded from `src/index.html`) it reported 74 dormant files, among them 11 orphans, and now reports 5 dormant files,
  among them 3 orphans. Four sources of roots were missing or broken:
  - A `tsc -p <tsconfig>` script of the root package in a repository without workspaces seeds the files of that
    tsconfig. Only a workspace package did this before.
  - A tsconfig that holds comments or trailing commas is read. `JSON.parse` rejected it and the whole tsconfig was
    ignored without a message.
  - A root build or test config names entry files with an `entry`, `input`, `setupFiles`, `globalSetup` or
    `globalTeardown` key (for example `path.resolve(__dirname, 'electron/main.ts')`). Each such file is a root.
    Only `new URL(...)` was read before.
  - The module script of `index.html` or `src/index.html` is a root.
  The ambient declaration files (`vite-env.d.ts`) stay in the list of files without an importer, as before.

## [2.2.5] - 2026-10-22

### Changed

- The C# test-coverage report states its basis. A C# `using` usually names a namespace, so a test covers every file
  that declares the namespace, and a covered file is not proof that a test uses the file. A test in the same namespace,
  or in a nested namespace, needs no `using` and does not count, so the percentage can be too high or too low.
  `TEST_COVERAGE.md` now has a note under the summary table that says "counted by namespace import".
  `test-coverage.json` now has `metadata.coverageBasis` (`namespace-import`) and `metadata.coverageCaveat`. The
  percentage does not change. The reports of TypeScript, Python and Rust have no note and no new key, and the golden
  files do not change.
  `importsNameSymbols` in `src/map/artifacts.ts` is now the one rule for "does an import name a symbol"; the
  unused-analysis caveat and its export classification use it as well.
- `docs/design.md` passes `repo-tools ste` with 0 problems. The check reported 4 sentences of 31 to 43 words in
  section 16.3. Each of the 4 sentences is now a group of shorter sentences. No fact changes.

### Fixed

- `repo-tools docs` fails on a repository that has more files of a language it cannot read than TypeScript,
  JavaScript and Python together. It printed `PASS -- 0/0 exported symbols documented, 0 MUST issues` and exited 0
  for IronClaw, a Rust repository. `docs check src` measured the 1 JavaScript file below `src` and none of the 247
  Rust files. `scan`, `check` and `stub` now exit 1 and print
  `this repo is rust: 247 rust file(s) against 1 TypeScript, JavaScript or Python file(s)`. `map` already refused
  such a repository. `docs` uses the file walk of `map`, so both commands give a repository the same language. A tie
  is measured. A TypeScript repository with a few Rust files is measured as before. A repository of Go files only
  now names Go. It said before that it found no source file.

## [2.2.4] - 2026-10-19

### Fixed

- `repo-tools map` and `repo-tools docs` read a `.js`, `.mjs` or `.cjs` file with the TSX grammar. These files used
  the TypeScript grammar, which cannot read JSX. A JavaScript file that holds JSX then gave error nodes, and a
  `docs` run counted the file as unparsed. A JavaScript file cannot hold an angle-bracket type assertion, which
  TSX cannot read. The measurement used 2446 tracked JavaScript files in 87 repositories. It skipped build-output
  and vendor folders, minified files and files over 1.5 MB. The TSX grammar added no error node to any file. It
  removed the error nodes of the one file that held JSX. No export count changed. A `.ts` file keeps the
  TypeScript grammar.

- `repo-tools map` writes `duplicate-symbols.md` and `unused-analysis.md` with text that passes `repo-tools ste`. A
  TypeScript repository got a 70-word introduction in `duplicate-symbols.md`. `unused-analysis.md` held caveat
  sentences of 28 and 44 words and an ambiguous "This is". For C#, it held four more findings (three long sentences
  and one ambiguous reference), and for Rust one long sentence. A hand edit of a generated report is lost at the
  next run, so the generator text had to change. The introduction of `duplicate-symbols.md` is now three short
  sentences and a list of the four tags. Each long caveat is split into short sentences. No fact changed, and no
  opt-out marker is added. The new test `map-reports-ste.test.ts` maps a TypeScript, a C#, a Rust and a Python
  repository and expects no STE finding in either report. A repository that commits these reports sees a one-time
  diff at its next `repo-tools map`.

## [2.2.3] - 2026-10-16

### Fixed

- `repo-tools map` reads a `.tsx` or `.jsx` file with the TSX grammar. It read the file with the TypeScript grammar,
  which cannot read JSX. That grammar gives error nodes, and the export statements that survive the error recovery
  depend on the text of the file. The same component file gave 1 export without doc comments and 2 exports with doc
  comments. In one application repository of 746 source files, the export count rises from 3259 to 3406, and the
  count is the same with and without the doc comments. A drift gate (`repo-tools check`) that holds the earlier count
  fails until `repo-tools map` writes the reports again.
  A `.js`, `.mjs` or `.cjs` file that holds JSX still uses the TypeScript grammar.

## [2.2.2] - 2026-10-15

### Changed

- The workflows pin three GitHub Actions to a newer release: `actions/upload-artifact` v7.0.1 to v7.0.2 (in `ci.yml` and
  `build.yml`), `actions/download-artifact` v8.0.1 to v8.0.2 (in `build.yml`) and `actions/setup-node` v7.0.0 to v7.1.0 (in
  `ci.yml`). Each pin is the commit of the upstream release tag. `build.yml` runs only on a `v*` tag, so the next release
  build is the first run of the new `download-artifact` pin.

### Fixed

- `repo-tools docs` reads a `.tsx` or `.jsx` file that has a bare `&` in JSX text (`<h3>Review & Start</h3>`).
  React and `tsc` accept the text, and the grammar gave an error node, so the file was an unparsed file and its
  symbols were not measured. The analyser now writes a space over a `&` that is the first character of an error
  node directly inside a JSX element, which keeps the length, and parses again. Any other error stays an error.
  A real syntax error beside such a text is still reported. In one application repository four files moved from
  unparsed to measured, and two files with `import()` type expressions stay unparsed.
- `repo-tools docs check` reads the documentation of an overload set from its first overload. Before, the analyser read only
  the comment that directly precedes a declaration, so an implementation signature that follows overload signatures counted
  as undocumented (M1), although a caller sees only the overloads. A repository then needed a comment that no reader sees.
  The implementation signature now takes the doc of the first overload of the same name, in a function set and in a class
  member set. A doc that directly precedes the implementation still wins. A statement between the overloads and the
  implementation ends the set. The `;` that ends a member signature in a class body does not end the set.
  Rule M3 still compares the documented parameters with the implementation.
- `repo-tools docs` reads a file that has an `import("m")` type expression (`let v: import("fs").Dirent[]` and
  `f<typeof import("m")>()`). `tsc` accepts both. The grammar reads the call as a member expression of a value, so it
  cannot take `[]` after it, and it reads the call in a type argument as a comparison. Both gave error nodes, so the
  file was an unparsed file. When the first parse has an error, the analyser now writes an identifier of equal length
  over each `import("m")` call that holds a string literal, keeps its line breaks, and parses again. A file that
  parses is never rewritten, and any other error stays an error. In the application repository of the earlier entry
  the last two unparsed files move to measured.
- Two fan-out tests (`map-graph.test.ts` and `map-query.test.ts`) have an explicit 30 s timeout. Each builds a graph of about
  9,000 nodes. The graph test took 0.85 s on a fast machine and 4.57 s on a slower one, against bun's 5 s default, so it
  failed there under any load. The tests check a step bound, not time, so only the timeout changes. A comment on each test records the measurement and
  names no machine, because the privacy check rejects machine names.
- The privacy check accepts one finding in the history: the squash commit of #18 (`46a45d4c19af`) carries a
  `Co-authored-by` trailer that GitHub added for the maintainer identity on the pull request branch, at line 53 of the
  message. A commit message cannot change after a merge, so `scripts/privacy-accepted.txt` holds the entry, as it does
  for `fc930a32f5d2`. Before, the `privacy` job and the test `this repository scans clean` failed on `main` after the
  merge, although the pull request was green. A squash whose commits are all by the pull request opener adds no trailer.
- `repo-tools docs` keeps the doc of a declaration when a tool directive stands between the doc comment and the
  declaration (`// eslint-disable-next-line`, `// @ts-expect-error`, `// prettier-ignore`, `// biome-ignore` and the
  other directives of a closed list). Before, the directive hid the doc and the symbol counted as undocumented (M1),
  although a directive applies to the next line and so must stay directly above the declaration; a React repository
  with the `react-refresh` lint rule had four such hooks and components. A plain line comment can move, so it still
  separates a doc comment from its declaration. `docs stub` also writes
  a new block above the directive and not between the directive and the declaration, where the directive would apply
  to the block.

## [2.2.1] - 2026-10-08

### Fixed

- `repo-tools map` finds the entry roots of a package that has no `src/` tree. A `bin`, `main`,
  `module` or `exports` entry that names a tracked source file (`bin/tool.mjs`, `./lib/index.js`)
  is now a root. Before, only entries that map into `src/` counted. A package with `bin/` and `lib/`
  and no `src/` showed `entryRoots` 0, and its `unused-analysis.md` listed every file as an orphan or
  test-only. A package with a `src/` tree resolves as before, so a thin launcher that fails the scan
  still warns. The warning text no longer says "under src/".

## [2.2.0] - 2026-10-02

`repo-tools docs` is the new gate of the doc comments of a repository. It ports `code_docs.py` of
the code-docs skill. `docs/parity-docs.md` lists the differences from the Python tool. The
release also adds the audit of the fix ledger and the check for dangling references to the
design document.

### Added

- `repo-tools docs`, the gate of the doc comments. The command is a port of `code_docs.py` of the
  code-docs skill, and it needs no Python. `docs scan` measures the coverage of the exported
  symbols and writes `COVERAGE.md` and `coverage.json`. `docs check` is the gate: it exits 1 on a
  MUST issue (M1 to M5) and on a file that does not parse. `--paths` and `--paths-from=<file>`
  gate the changed files of a pull request only. `docs stub` plans a skeleton comment with the
  marker `TODO:` for each exported symbol that has no comment. The default is a dry run until
  `--apply`. After a change, `stub` parses the file again, and it keeps the line ends of the
  file. The command reads TypeScript, JavaScript and Python with tree-sitter. A
  `.code-docs.json` file at the root excludes paths, and each entry needs a reason. Section 16
  of `docs/design.md` describes the command. `docs/parity-docs.md` compares the command with the
  Python tool on 9 public repositories: 4665 files, 22329 symbols, 690 MUST issues and 11208
  SHOULD issues. The reports are equal, except for the order of the symbols in 40 files and the
  doc names of 29 symbols of one repository. The command gives 3 MUST issues more than the Python
  tool, for stale names in optional `[name]` tags. The record lists the differences. Some are
  defects of the Python tool. The defects are a closing `*/` in the summary, comment delimiters in
  the STE check, and the parameter names in a doc. The others are the parser of Python, the exit
  codes, and the files that `stub` changes.
- `repo-tools docs stub` never writes through a link. The command skips a file that is a link or
  resolves outside the root, and names the file. The command does not write a TypeScript block
  when another token precedes the declaration on its line, for example the end of a template. The
  end of a Python signature ignores the brackets in strings and a comment after the colon. A root
  with no source file gives exit code 1, as for `scan` and `check`. `--path=.` selects the whole
  repository.
- `docs check --paths-from` reads the quoted names that `git diff --name-only` writes for a
  non-ASCII file name. The analysers read a JSDoc parameter name with `$`, and the optional forms
  `[name]` and `[name=default]`. They read a reST field with a type, for example
  `:param int x:`. A destructured parameter binds the names on the left of a default value. The
  analysers read each name from the source as written, so a parameter named `abstract` keeps its
  name. The Python tool has each of these defects, and design section 16.6 lists them.
- The smoke test has a step for the doc gate. A run of `docs check` reads a TypeScript, a TSX and
  a Python file, so one run loads the three grammars of the product. The test passes documented
  source and fails a new undocumented export.
- `bun run audit:ledger`, the audit of the fix ledger. For each fix (F1 to F44, M1 and R1), the
  script restores the 1.x defect in a scratch copy of the repository. Then it runs the tests.
  It runs the test file of the fix first, and then the whole suite. A test of the fix file must
  fail. Each test has a 30 s limit (`--test-timeout-s`). A run in which only tests hit their
  time limit is an error, because load can cause it.
  The script exits 0 only when this holds for every mutation. Section 12 of
  `docs/design.md` describes the audit. `scripts/fix-ledger-mutations.ts` holds the 77
  mutations. `docs/fix-ledger-audit.md` holds the result: 77 of 77 mutations fail a test of
  their own fix. The tests of the audit make their temporary repositories with a git identity
  that the privacy check accepts.
- Tests for the fixes that no test of their own locked. F12: the module map of
  `dependency-layers.json`. F26: components sorted by smallest member. F30: the map resolver
  picks a `.tsx` file and a directory index. F34: a workspace package folder that is a link.
  F43: the `src/<sub>/index.ts` fallback of an `exports` subpath. The tests of F17, F41 and F43
  assert more. They assert the `src/index.ts` fallback root, an excluded package that has an
  entry, and the edges of a self-import.
- `bun run check:design`, the check for dangling references to `docs/design.md`. A comment, a
  test title or a workflow can name a part of the design, for example `design 11.4`. The script
  finds each such reference and looks for a heading with that number. It prints each reference
  that has no heading, and it exits 1. The unit tests run it on this repository. The check
  proves that the number exists. It cannot prove that the heading has the meaning that the
  reference gives.

### Changed

- The grammar loader reads a third grammar, TSX. The Node bundle and the npm package now hold four
  `.wasm` files and not three, and the compiled executable holds the TSX grammar too. `docs` uses
  it for `.tsx` and `.jsx` files. `map` still reads these files with the TypeScript grammar.
- The directory readers of the map engine read through `readdirHook`. The readers are discovery,
  the two `.csproj` walks and the folder list of a workspace pattern. The F2 test replaces
  `readdirHook`. Before, the map never called the reader that the F2 test reversed. The test
  passed with or without the sort in discovery.
- `docs/fix-ledger-2.0.0.md` describes what each test locks. The rows for F9 to F12, F19 to F21,
  F23, F24, F27 and F29 to F31 described other behavior. The rows for F13, F36, F41 and F44 sat
  in the section "No 2.0.0 meaning", although tests lock them. The test for M1 said that
  `--reachable-only` removes a file. It asserts that `map` rejects the flag.
- `docs/design.md` now holds the parts that the code names. Section 11 has the subsections 11.1
  to 11.4: the Node bundle, the compiled executables, the workflows and the release. Section 12
  has 12.1, the steps of the smoke test. Section 14.2 describes the API-surface flags.
- The check found 50 references in comments, test titles and workflows to a part that the
  document never had. Each reference now names an existing section. Four more references named
  section 4 for the chunk and compress modules. Section 4 holds the output rules, so they now
  name section 8.

### Maintenance

- The root `bun` Dependabot entry is removed from `.github/dependabot.yml`. It cannot succeed.
  The bun updater of Dependabot reads `bun.lock` lockfileVersion 1, and Bun 1.4 writes 2. The
  `npm` alternative aborts during file fetching on a bun-managed project. Each error recommends
  the other. Measured here: the `bun in /.` updater job failed on 2026-09-24 and again on
  2026-10-01, while `github_actions in /.` succeeded on both days. `github-actions` updates are
  unchanged. The file now records the two errors, the cost and a checkable revisit condition.
  **Unlike the sibling repositories in this sweep, this one also has Dependabot alerts
  disabled.** Thus nothing reports a vulnerable dependency either. A bump is entirely a human
  action: `bun outdated`, `bun update <pkg>`, then commit the regenerated `bun.lock`.

## [2.1.0] - 2026-10-01

`repo-tools check` is the new drift gate for the Markdown documents of a repository. It ports
`check.py` of the architecture-docs skill. The release also makes a literal `import()` a graph
edge, removes the 1.x depgraph pipeline, and adds an accept-list to the privacy check.
`docs/parity-check.md` lists the differences from the Python tool.

### Added

- `repo-tools check --docs=<dir>`, the drift gate of the architecture documents. The command is
  a port of `check.py` of the architecture-docs skill. The check reads the `## Verification`
  tables of the Markdown files in the folder. The check builds a fresh graph, and the check
  compares each claim with the graph. Exit 0 means that every claim matched. Exit 1 lists every
  problem on standard error, one per line. A missing or empty docs folder is a problem. A
  document without a Verification section is a problem. So are a section without a row, an
  unknown claim, a count that the graph build declared unreliable, and a value that differs. A
  document opts out when one of its lines is exactly `<!-- repo-map:no-verification -->`. A relative `--docs` path is
  relative to the root, and an absolute path is used as given. The check reads
  `map.duplicateAllowlist` and `map.verificationMarker` from the config file. Section 15 of
  `docs/design.md` lists the differences from the Python tool. The smoke test has a `check` step.
  `docs/parity-check.md` records the comparison with the Python tool on 11 repositories.
- The privacy check has an accept-list, `scripts/privacy-accepted.txt`, for a reviewed finding in
  the commit history. A commit message cannot change after a merge, so a new commit cannot clear
  a finding in it. An entry holds a full commit sha, one finding kind, one line of the message and
  a reason. The entry accepts that finding only: no prefix, no wildcard, no whole-commit waiver,
  and never a finding in a tracked file. An entry that accepts no finding is a finding
  (`accepted-stale`). The check prints each accepted finding with its reason.

### Changed

- A literal relative `import()` is an edge of the core graph. This reverses the known difference
  in 2.0.0. A runtime call is a namespace use (`*`). A type-position `import('./c').Name` records
  that name. `typeof import()` records no names. A template that contains `${`, and a specifier
  that is not relative, are not edges. The parity record gives the merge rules. The verdict
  against the Python tool is `repo_map-wrong`.
- A namespace import (`import * as ns`, `export * as ns`) counts every export of its target as
  used, as a runtime `import()` does. The Python tool lists those exports as unused. A name that
  a file mentions only in a comment is not an in-module reference. The Python tool counts the
  comment. The parity record gives the measured effect. A test locks the namespace rule.
- The opt-out marker of `repo-tools check` must stand alone on a line. `check.py` opts a document
  out when the marker is anywhere in its text. A document can quote the marker in a sentence, a
  code span or a table cell. That document then skips its own table, and a stale claim passes in
  silence.
  `repo-tools check` opts out only when a line, trimmed, equals the marker. This changes the
  result for a document that opted out from inside a sentence or a table cell: the check now
  reads its claims. `repo-tools map` writes the marker alone on a line, so generated reports
  still opt out. A blank `map.verificationMarker` matches no line. `docs/parity-check.md` records
  the difference. The verdict is fail-closed.
- A bodiless `export function f(): T;` is not an export, as in the Python tool
  (`repo_map-kept`). An overload plus an implementation records the name once.
- The 1.x depgraph pipeline is removed: the runner, the regex parser, the scanner, the inventory
  reporter and the 1.x goldens. `repo-tools depgraph` stays an alias of `repo-tools map`.
  `docs/fix-ledger-2.0.0.md` records which 1.x fixes the `map` tests lock, and which fixes have
  no 2.0.0 meaning.

### Fixed

- `src/check/claims.ts` and one test held the byte-order mark as an invisible U+FEFF character.
  Both files now spell it as an escape sequence. A new test fails when a file under `src/`,
  `tests/` or `scripts/` holds a literal U+FEFF.
- A named `export { name } from` writes one edge for that statement. The statement does not add a
  second empty-imports edge to the same file.
- `write` refuses a symbolic link inside the output folder that points outside it.
- A skip-list folder under `src/` (`dist`, `build`, `coverage`, `node_modules`, `.git`) that
  holds a source file produces a warning. The files stay out of the census. A root `build/` or
  `dist/` folder stays silent.
- `--check-census` names the configured regenerate command. The test-coverage note names the
  configured coverage-policy path.
- The config file accepts a top-level `$schema` key.
- The walk skip list is not module state. Each walk builds its own skip set.
- A type-position `import('./c').C` records the name `C`.
- In single-package mode, `main` and `exports` targets are roots after `dist/` maps to `src/`,
  including when the file is not `src/index.ts`. A subpath root is the source of the export
  target.
- Test coverage follows an import by package name, including the side-effect imports of the
  resolved file.
- A workspace subpath uses the `exports` target, then `<sub>.ts`, then `<sub>/index.ts`.
- A package-name import is an edge in cycle detection, including the cyclic components in
  `dependency-layers.json`.
- The comment mask treats `a++ / b / c` as division, and `if (x) /re/` as a regular expression.
- A bare `import './x'` together with `import('./x')` is one side-effect edge whose names are
  `["*"]`.
- A dangling symbolic link is listed in `skippedLinks`.
- A `new URL` in a root config, and a `new URL('./x.js', import.meta.url)` launch, seed roots.
- A `.test.tsx` or `.spec.tsx` file is in the `tests` area.
- The repository scan of the privacy check passes again. A test fixture used an e-mail address
  that the check rejects. Two trailers of the merge commit of the engine change hold a co-author
  address and a name. The fixture now uses an allowed address. The accept-list records the two
  trailers.

## [2.0.0] - 2026-09-26

The unified engine. `repo-tools map` replaces the Python `repo_map.py` and depgraph 1.x with one
engine for TypeScript/JavaScript, Python, C# and Rust. On 11 public repositories, its four core
files are identical to the Python tool, apart from the deliberate differences that the parity
record lists. `repo-tools depgraph` stays as a deprecated alias through 2.x. The 1.x scan-scope
flags have no effect: `map` exits 1 on them, and the alias gives a warning.

### Known differences

- The 2.0.0 release made no graph edge for a dynamic `import()`. That choice is reversed in
  Unreleased: a literal relative `import()` is now an edge. On memoryjs, the release counted
  one type-only cyclic component as 3 files, not 7. Test coverage counted a literal `import()`
  in a test file as a load, and it still does.

### Added

- `repo-tools map` (design decision D8): the command of the 2.0.0 engine. It writes each report
  of the engine into the output folder, for TypeScript/JavaScript, Python, C# and Rust.
  `repo-tools depgraph` is now its deprecated alias through 2.x, and prints one deprecation line.
  The 1.x scan-scope flags (`--src`, `--tests`, `--exclude`, `--also-exclude`, `--all`/`-a`,
  `--reachable-only`, `--include-tests`/`-t`) have no effect in 2.0.0. `map` exits 1 on them,
  and the alias gives a warning and continues. The config section `map` is the new name of
  `depgraph`, and a file with both sections exits 1.
- `map` (design decision D9): the duplicate allowlist and baseline and the coverage policy
  default to `docs/architecture/`, never to the output folder. A root-relative `--out=../x`
  writes outside the root.
- `map` gates: `--strict-orphans`, `--strict-census`, `--check-census`, `--check-duplicates`,
  `--no-regen` and `--write-duplicate-baseline`, and the `preflight` and `report` hooks of the
  extensions. `--strict-census` compares the census with a walk of the root. It finds a source
  file on disk that git does not track. The duplicate gate works for TypeScript only, and says
  so for another language. The `report` hook receives the core `dependency-graph.json`.
- `map --api-surface` (design decision D5): TypeScript keeps the 1.x report, and the
  mini-repo report is byte-identical to the 1.x golden. Python and Rust list the surface names
  of the entry file. C# exits 1 with the reason.
- Goldens for `map` (`tests/golden/map`, written by `scripts/update-map-goldens.ts`). The smoke
  test (design 13.3) runs `map`.
- README and `docs/design.md` describe the 2.0.0 engine. The README gives `map`, the
  `depgraph` alias, the report list of `map` and new query examples from the mono-repo fixture.
  `docs/design.md` has a new section 14, "The 2.0.0 engine". Both documents in `docs/` start
  with the `repo-map:no-verification` marker and give the reason: neither one makes a claim
  about the graph of this repository.
- `docs/parity-2.0.0.md`: the parity record of the 2.0.0 engine on public repositories. On side
  1, the four core files are identical to the Python tool on 11 repositories, apart from the
  two deliberate workspace differences on Mathts. A control shows that these two differences
  cause all of the Mathts differences. Side 2 compares each extra with depgraph 1.x on
  memoryjs, Mathts and universal-physics-tensor, and gives a verdict for each difference.
- `repo-tools query` reads the core graph of `map` (design decision D8), and refuses a 1.x graph.
  `dependents`, `symbol-users` and `cycles` have the meaning of the Python tool. They read each
  area of the graph, and a path that is not a file of the graph exits 1. `symbol-users` lists
  files. `cycles` lists the simple cycles, and `cycles --components` lists the runtime and
  type-only components. `is-public` reads `package-export-surfaces.json` only when it runs. The
  browser-safety commands serve TypeScript/JavaScript only, and exit 1 with the reason for
  another language. They now follow the workspace imports too, so they find a `node:` file
  that another package reaches through an import of its package name.

- 2.0.0 engine, step 1: `src/map/discovery.ts` ports `repo_map/discovery.py` from the
  architecture-docs skill. It holds the language detection, the file census and the area and
  disposition rules. It refuses a repository in an unsupported language. The census comes from
  `git ls-files`, or from a pruned walk. The 30 tests of its four test files are ported. Four
  repositories give the same result in the port and in the Python tool: memoryjs, Mathts,
  universal-physics-tensor and repo-tools. For all 3,717 files, the language, path, area,
  disposition and line count agree. The file order is code-unit order on every operating system.
- 2.0.0 engine, step 2: the TypeScript reader (`src/map/parsing.ts`) and the lazy grammar loader
  (`src/map/grammars.ts`), on tree-sitter-typescript 0.23.2. The 18 tests of `test_parsing.py` are
  ported; a synthetic barrel file replaces the source test's absolute path. On 3,719 files of four
  repositories, the port gives the same imports, exports, kinds and default export as the Python
  reader, file by file.
- 2.0.0 engine, step 3: the C# and Rust readers (`parseCs`, `parseRs`), regex readers ported
  with their exact behavior. Python's line-start anchor and `.` get exact translations. The 22
  reader tests of `test_parsing_csharp.py` and `test_rust.py` are ported.
- 2.0.0 engine, step 4: the Python reader (`parsePy`) on tree-sitter-python 0.25.0, in place of
  CPython's `ast`. The import order is the order of `ast.walk` (ast depth, then source position).
  A module that does not parse raises `SyntaxError`. The 9 tests of `test_parsing_python.py` are
  ported; 8 new tests pin the import order and the export forms against CPython's output. The
  Python, C# and Rust readers match the Python tool file by file on 726 files. The files come
  from 7 public repositories: PITS-MRAS, auto-memory, fermat-mcp and memvid (Python), IronClaw
  (Rust), ui-mcp and Windows-mcp (C#).
- 2.0.0 engine, step 5: the resolvers (`src/map/resolvers.ts`) for TypeScript, Python, C# and
  Rust, with Python's `posixpath` rules in `src/py.ts`. The Python standard-library list is the
  `sys.stdlib_module_names` of CPython 3.13.15, as generated data. The 35 resolver tests of four
  test files are ported.
- Tests: `tests/unit/node-compat.test.ts` also fails when `src/` uses the `Bun` global or a
  `bun:` module, because `npx` runs the Node bundle. It found `Bun.spawnSync` in the map
  discovery; the git file list now comes from `node:child_process`.
- 2.0.0 engine, step 6: the graph (`src/map/graph.ts`) and its schema (`src/map/schema.ts`).
  It holds the classify-before-resolve buckets, barrel expansion, entry-point roots for four
  languages, thin launchers, reachability and simple-cycle enumeration. The 29 tests of
  `test_schema.py` and `test_graph.py` are ported. On 11 repositories and 4,456 files, the port
  and the Python tool give the same dispositions, ordered edges, buckets, roots and warnings.
  The empty-repo warning names the root, not its absolute path (output rule R4).
  `pyproject.toml` is read with `smol-toml` 1.9.0, bundled and pinned.
- 2.0.0 engine: the end-to-end graph tests of C#, Python and Rust are ported (18 tests, from
  `test_graph_csharp.py`, `test_python_repo_end_to_end.py` and `test_rust.py`).
- 2.0.0 engine, step 7: the four core artifacts (`src/map/artifacts.ts`). They are
  `dependency-graph.json`, `file-inventory.json`, `duplicate-symbols.json` and
  `unused-analysis.json`, with 27 ported tests. On 11 repositories, all 44 files are
  byte-identical to the Python tool after the approved changes. The port writes LF line ends and
  schema version 2.0.0, with no `generated` field. Warnings name no absolute root path. Paths
  sort by code unit, and the Python tool sorts them in the Windows case-insensitive order.
- 2.0.0 engine: the artifact tests of C# and Rust are ported (16 tests, from
  `test_csharp_repo_end_to_end.py`, `test_unused_csharp.py` and `test_rust_unused_caveat.py`).
  The source tests that read a local repository are not ported. The side-1 parity run covers
  that repository.
- 2.0.0 engine: the read-only queries (`src/map/query.ts`, from `repo_map/query.py`):
  `loadGraph`, `dependents`, `symbolUsers` and `cycles`, with 23 ported tests. The query module
  reads only the graph JSON. A test scans its imports and fails if a reader, resolver, grammar or
  graph module is reachable. A 1.x graph is refused, because its major version is not 2.
- 2.0.0 engine: the simple-cycle enumeration moves to `src/map/cycles.ts`. The graph and the
  queries share it. The Python tool keeps two copies of this algorithm. On 10 repositories, the
  artifacts are byte-identical before and after the move.
- 2.0.0 engine (design decision D2): `dependency-graph.json` statistics also count the cyclic
  components. The new keys are `runtimeCyclicComponents`, `typeOnlyCyclicComponents`,
  `runtimeFilesInCycles` and `typeOnlyFilesInCycles`, after `circularDepsTruncated`. A cap never
  truncates these counts. The Tarjan search moves from `src/depgraph/cycles.ts` to
  `src/map/cycles.ts`, so depgraph and the core graph count components in the same way.
- 2.0.0 engine (design decision D2): for a TypeScript repo, the statistics also give the
  per-kind export counts of depgraph. The keys are `totalClasses`, `totalInterfaces`,
  `totalFunctions`, `totalTypeGuards`, `totalEnums`, `totalConstants` and `totalReExports`. The
  core reader gives the kinds, so the counts come from one parser. On memoryjs, each file has
  the same names of each kind as in depgraph 1.x. The totals differ for two reasons. The core
  counts every area, and depgraph counts the `src` files only. Also, depgraph counts an
  overloaded or merged name one time for each declaration.
- 2.0.0 engine (design decisions D3 and D5): `src/map/adapter.ts` changes the `src` files of the
  graph into depgraph's parsed-file records. Then depgraph's analyzers run on the one graph for
  each language. Each edge carries its resolved target. The new helper `targetOf` uses that
  target, and a 1.x parse still resolves the specifier. The graph now also keeps each file's
  export kinds, re-exports and re-export edges. The graph JSON does not write them. The records
  have no workspace edges and no package name. The graph does not keep these facts.
- 2.0.0 engine (design decision D3): `src/map/layers.ts` writes `dependency-layers.json`, which
  is depgraph's subsystem view built on the graph. The file holds `metadata`, `entryPoints`,
  `modules`, `cyclicComponents` and `layers`. `modules`, `entryPoints` and `layers` hold the
  `src` files, as in depgraph 1.x. `cyclicComponents` holds every area, so its counts agree with
  the core statistics. The adapter now also gives each edge its written specifier, and the
  names of each package or built-in import. On memoryjs, the modules, files, entry points and
  layers are identical to depgraph 1.x, and each field difference has a recorded cause.
  `generateJSON` gets three helpers (`modulesJsonOf`, `layersOf`, `entryPointsOf`), and its
  output does not change.
- 2.0.0 engine (design decisions D3 and D5): `src/map/reports.ts` writes `DEPENDENCY_GRAPH.md`,
  `dependency-graph.yaml` and `dependency-summary.compact.json` for each language. The
  Markdown and the compact summary show the subsystem view with the core statistics. The YAML
  is a copy of the core `dependency-graph.json` in YAML. The Markdown banner names
  `repo-tools map`, and its table uses language-neutral labels. A language with no kind counts
  gets no kind rows. In depgraph, `generateMarkdown` gets an optional `summaryRows` parameter.
  Its cycle section counts the files of the listed components. The per-kind export counts of
  `Statistics` are optional. After these changes, depgraph 1.x writes all 12 reports on
  memoryjs byte-identical to a run before them.
- 2.0.0 engine (design decision D4): `file-inventory.json` also gives depgraph's `byPackage`
  and `skippedLinks`, the links that discovery does not follow. A walk does not follow a folder
  link. In a git work tree, discovery does not follow a tracked link (mode 120000) to a folder
  or to a missing file. The new `gitTrackedLinks` reads the modes with `git ls-files --stage`. The
  git branch has a test that makes a folder link when the host permits it. The other core
  files of 10 repositories stay byte-identical.
- 2.0.0 engine (design decision D4): for a TypeScript repo, `duplicate-symbols.json` also
  holds depgraph's classified lists: `runtime`, `types`, `classificationNote` and the four
  summary counts. The allowlist is `<root>/docs/architecture/duplicate-allowlist.json`,
  never a file in the output folder (D9). A declaration file (`.d.ts`) is no definer in the
  classified lists, because it has no body. Another language gets an explicit
  `classificationNote` and no classified lists. The adapter now gives each file its workspace
  package, as depgraph 1.x does. On memoryjs, MathTS and universal-physics-tensor, each
  classified entry is identical to depgraph 1.x. The one exception is a 1.x definer that is a
  declaration file.
- 2.0.0 engine (design decisions D4 and D5): `src/map/markdown.ts` writes `FILE_INVENTORY.md`,
  `duplicate-symbols.md` and `unused-analysis.md` for each language. Each report reads the
  JSON files in the output folder. A TypeScript duplicate report keeps the depgraph renderer.
  Another language gets the name-only list and the explicit note. The inventory and unused
  reports have new text, because the 1.x text described a census of TypeScript files only. The
  unused report also lists the dormant files of the core reachability.
- 2.0.0 engine (design decision D5): `src/map/coverage.ts` writes `TEST_COVERAGE.md` and
  `test-coverage.json` for each language, with depgraph's analyzer. The name of a file decides
  if it is a test. For TypeScript and JavaScript, the name is `*.test.*` or `*.spec.*`, as in
  1.x. For Python, the name is `test_*.py` or `*_test.py`. For C# and Rust, each file in the
  tests area is a test. A test also covers a file that it loads with a literal `import()`, or
  through a relative `dist/` path. The core graph has no edge for these loads. The coverage
  policy is `<root>/docs/architecture/coverage-policy.json` (D9). The reader records the bare
  side-effect imports and the literal `import()` specifiers of TypeScript. The graph JSON does
  not write them. On memoryjs, MathTS and universal-physics-tensor, the tested files are the
  same as in depgraph 1.x.
- 2.0.0 engine (design decision D5): `src/map/surfaces.ts` writes
  `package-export-surfaces.json` for TypeScript with depgraph's public-surface rules. Fix: a
  bare `export *` edge now keeps a `star` flag, and the adapter shows it as `*`, as 1.x does.
  Before the fix, barrel expansion replaced the `*` with names. Then a name deep in an
  `export *` chain was not public, which a test found. The layers module entries show star
  edges as 1.x does. On memoryjs the surfaces are identical to 1.x. On MathTS and
  universal-physics-tensor, each difference has a recorded cause.
- 2.0.0 engine (design decision D5): `package-export-surfaces.json` for Python and Rust, with a
  `note` that gives the rule. A Python package lists its `__all__`, else the public names that
  its `__init__.py` defines. A Rust library crate root (`lib.rs`) lists its `pub` items and the
  names of its plain `pub use` statements. The new `pubUseNames` reads an alias only as the
  whole word `as`, so a name such as `HashMap` keeps its letters. For C#, no file is written,
  because C# has no rule for a public surface of a package.
- Dependencies (bundled, not installed by users): `web-tree-sitter` 0.27.0,
  `tree-sitter-typescript` 0.23.2 and `tree-sitter-python` 0.25.0, pinned. The engine parses with
  them in a later step. `src/ste/py.ts` moves to `src/py.ts`, because the engine also uses it.

### Fixed

- `map`: the Rust `use` reader kept the error of the Python tool. The Python tool removes the white
  space of a `use` path, then cuts the path at the letters `as`. So `HashMap` gave `H`, `wasm`
  gave `w` and `task` gave `t`, and a cut path could resolve to the wrong module. The reader now
  removes only an alias that is the whole word `as` and a name. On IronClaw, 139 names are
  complete again. The internal edges of 14 files go to the correct modules, and the simple
  runtime cycle count goes from 1667 to 1009. The fix is a deliberate difference from the
  Python tool.
- Tests: the build test that runs `map` from the Node bundle writes `{"type": "module"}` next to
  the bundle, as in the installed package. Without it, Node reads the nearest `package.json`
  above the temporary folder. A stray one with no `type` makes Node write a warning to standard
  error, and the test failed on such a machine.
- The code-docs gate passes (399 of 399 exported symbols have a doc comment). Seven exported
  types had no doc comment. The doc comment of `resolvePath` was apart from its function,
  because `targetOf` was in the space between them. `src/map/graph.ts` and `src/ste/index.ts`
  wrote the type `import("node:fs").Dirent` in the code, which the tree-sitter TypeScript
  grammar cannot parse. They now import the type `Dirent`.
- `map`: a workspace monorepo now has entry roots. The Python tool reads the root `package.json`
  only, so each workspace source file showed as an orphan. The engine now also reads the
  `package.json` of each workspace package, then the extra entries of depgraph, then a
  `src/index.*` file. The workspace roots are a deliberate difference from the Python tool. On
  MathTS, the roots go from 0 to 1167, and each disposition equals depgraph 1.x.
- Build (design decision D7): `scripts/build.ts` now writes the three tree-sitter `.wasm` assets
  next to `dist/cli.js`, under the names that the bundle refers to. Before this fix, the build
  kept the JavaScript output only, so the Node bundle had no grammar files. `package.json`
  `files` adds `dist/*.wasm`, and `npm pack --dry-run` lists the three files. The smoke test
  passes 8 of 8 steps on the Windows executable, and on `dist/cli.js` with Bun, Node 20, Node
  22 and Node 24. A bundle with no `.wasm` file fails the smoke test. The engine has three
  `.wasm` files, not four, because it reads `.tsx` with the TypeScript grammar.
- `map`: an import of a workspace package by name is now an edge to its entry file. In a single
  package, an import of its own name is an edge too (1.x fix F43). The Python tool keeps each
  such import as an external package, so a monorepo had no edges between its packages. The
  import stays external when the census does not hold the entry file. The adapter lists these
  edges as workspace edges, as depgraph 1.x does. On MathTS, 485 exports that other packages
  use are no longer counted as unused.

## [1.1.0] - 2026-09-25

The STE release. `repo-tools ste` checks Markdown, and docstring prose with `--prose`, against the
mechanically decidable part of ASD-STE100. It replaces the Python checker of the architecture-docs
skill and the docstring harness of the code-docs skill. The port gives the same 362 findings as
`ste_check.py` on 111 Markdown files. `ste` runs on Node 20, 22 and 24. A static test keeps the
tool offline.

### Added

- Tests: `tests/unit/node-compat.test.ts` keeps regex modifier groups (`(?i:...)`) out of `src/`.
  Node 20 and Node 22 cannot compile one. A rule regex compiles when its module loads. Thus one such
  group stopped every subcommand of the Node bundle, although Bun and Node 24 ran it. The STE
  rules now spell each case-insensitive word as letter classes (`ci`). The classes also match the
  letters that Python's case-insensitive match accepts (U+0131 and U+0130 for `i`, U+017F for
  `s`, U+212A for `k`). The STE output on Node 20 is byte-identical to the output on Bun.
- `repo-tools ste`: checks Markdown against the mechanically decidable part of ASD-STE100
  (sentence length in two tiers, wordy forms, ambiguous references, the passive voice with an
  agent). The subcommand is a port of `ste_check.py` and `ste_rules.py` from the architecture-docs
  skill.
  `repo-tools ste --prose <file>` is the docstring harness of the code-docs skill, over the same
  one rule module. `docs/design.md` has a table of every behavioral difference between the two
  harnesses; a run of both on the same text proves each row. The port and `ste_check.py` give the
  same 362 findings, byte for byte, on 111 Markdown files. The corpus holds the architecture docs
  of memoryjs, Mathts and universal-physics-tensor, the repo-tools docs, and 17 files of a
  private repository. Only the file order differs: the port sorts in code-unit order on every
  operating system.
- `docs/design.md`: 8 STE findings fixed (the new checker found them); the document is STE-clean.
- Tests: `tests/unit/offline.test.ts` keeps the tool offline. It fails when a file in `src/`
  imports a network module (`http`, `https`, `http2`, `net`, `dgram`, `tls`, `dns`, `undici`,
  `ws`, with or without `node:`) or uses a network global (`fetch`, `WebSocket`,
  `XMLHttpRequest`, `EventSource`, `Bun.connect`, `Bun.listen`, `Bun.serve`, `Bun.udpSocket`,
  `navigator.sendBeacon`). repo-tools reads private repositories, so it must never send their
  content. 18 positive controls prove that the scan finds each form, and a planted `fetch` in
  `src/` fails the test.

## [1.0.0] - 2026-09-24

The first release. One command, `repo-tools`, replaces the copies of the repository tools that
several repositories kept, and ships as a compiled executable (Windows x64, Linux x64, macOS
arm64) and as the npm package `@danielsimonjr/repo-tools` (Node 20 or later).

- `depgraph` writes the dependency graph and the architecture reports of a TypeScript tree, and
  the per-export API-surface report. Two runs give the same bytes on every operating system.
- `query` answers structural questions from the reports, and checks browser safety.
- `chunk` splits a large file and merges it back byte for byte.
- `compress` writes a compact copy of a file for a model context, and restores JSON.
- The design is in `docs/design.md`.

### Added

- `docs/design.md` (D12): the public design document in Simplified Technical English. It
  gives the modules, the output rules R1 to R4, the config, the extension contract, the query
  subcommand, the privacy check and the verification. It states two limits: `ctx.write` is a
  convenience boundary, not a security boundary, and the hashed denylist hides a name from a
  reader but not from a person who guesses it. The README links it.
- Build: `scripts/build.ts` compares `node_modules` with `bun.lock` before it bundles or compiles
  (`scripts/lockcheck.ts`). It stops with exit 1 and names each package that `bun.lock` does not
  name, each version that differs, and each locked package that is not installed. A missing
  platform-only package (`os` or `cpu`) is not a difference. A frozen install does not remove a
  package that the lockfile no longer names: the first run found `@types/js-yaml` 4.0.9 left
  from before F4 in a real checkout. The README build step says what to do.
- `repo-tools query --config=<path>` reads the named config file instead of
  `repo-tools.config.json`, on the same path as `depgraph --config`. A missing file, an absolute
  path, an unknown key or invalid JSON exits 1.
- `repo-tools query` (D13): the test cases of the source query tool, ported to bun:test with
  their meaning kept (resolve, forward and reverse edges, node taint, reach, leaks,
  browser-safe packages, and the `--root` cases of the parser). A test shows that an unknown
  `query.*` config key stops a query run. The README lists four subcommands, the two derived
  reports, and a "Query the graph" section with examples from the mono-repo fixture.
- `repo-tools query --emit` (D13) writes `dependency-reverse.json` (`dependents`: each file to
  the files that import it) and `node-safety.json` (`browserSafePackages`, `nodeTaintedFiles`:
  the files with a `node:` import, and `leaks` per browser-safe package) into the report
  folder. Keys and lists sort in code-unit order; the files have LF line endings and one
  trailing LF. The source `generated` timestamp field is gone, so two runs on one graph give
  byte-identical files. Standard output names each file relative to the root.
- `repo-tools query` (D13): `node-safety [pkg]` and `--check-browser-safety`. A package is the
  folder above a `src/index.ts` entry of the graph (`.` for the root entry). Each package is
  browser-safe unless `--node-runtime=<pkg,...>` or the config key `query.nodeRuntimes`
  (default `[]`) lists it; the source tool named one fixed package. `node-safety` prints, per
  browser-safe package (or for `[pkg]` only), the files with a `node:` import that its `.`
  entry reaches. `--check-browser-safety` exits 1 on such a file and names each leaking
  package on standard error. An unknown `[pkg]` and a Node runtime that is not a package exit
  1. The node taint of a file in an import cycle is now correct: the source walk cached a
  false value for a file on the cycle.
- `repo-tools query` (D13): the commands `dependents <file>`, `symbol-users <symbol>`,
  `is-public <pkg> <symbol>` and `cycles`. `dependents` resolves the internal edges with the
  candidate order of depgraph (fix F30) and prints the importers sorted; a backslash path gives
  the same answer, and an absolute path exits 1. `symbol-users` lists each (file, edge kind)
  pair once, sorted; the source tool listed a file once per edge. `is-public` prints `PUBLIC`
  or `INTERNAL`; an unknown package exits 1 and lists the keys of
  `package-export-surfaces.json` (the source tool printed a note and exited 0). `cycles`
  prints the runtime and the type-only cyclic components of fix F26, each with its members
  and one cycle. The output is ASCII.
- `repo-tools query` (D13): the input reports. The query reads `dependency-graph.json` and
  `package-export-surfaces.json` in the report folder: `--out`, else the config key
  `query.out`, else `depgraph.out`, else `docs/architecture`, relative to the root. A report
  that does not exist, cannot be read, is not valid JSON or has an unknown shape (for example a
  graph with no `cyclicComponents`) exits 1 with a message that says to run `repo-tools
  depgraph` first. A root that is not an existing directory exits 1. Error text shows the root
  as `<root>`. The config file gains a `query` section; an unknown `query.*` key, an absolute
  `query.out` and a `query` value that is not an object exit 1, for depgraph runs too.
- `repo-tools query` (D13, design section 3.5), the fourth subcommand: its help text and its
  strict command line. The commands are `dependents <file>`, `symbol-users <symbol>`,
  `is-public <pkg> <symbol>`, `node-safety [pkg]` and `cycles`; the modes are `--emit` and
  `--check-browser-safety`; the flags are `--root`, `--out` and `--node-runtime`. An unknown
  command or flag, a missing or extra argument, a flag without its value, an absolute `--out`,
  and two commands or modes in one run exit 1 with a message. A run with no command exits 1:
  the source tool wrote the derived reports then, and `--emit` now does that. `repo-tools
  --help` lists four subcommands.
- depgraph `--help`: the `--write-duplicate-baseline` line says that the flag reads the
  `duplicate-symbols.json` of the last depgraph run (run depgraph first). A stale report thus
  never gives a surprise baseline.
- depgraph extension loader and `--no-extensions` (D10b, design section 5.2). Each
  `depgraph.extensions` entry is a root-relative `.mjs` module with a default export
  `{ name, preflight?, report? }`; the modules load with `import()` in config order.
  `preflight(ctx)` runs before the first write, with `ctx = { root, config, mask }`: the config
  is a frozen copy, and `mask` holds `blankCommentsAndStrings` and `stripComments` of
  `src/mask.ts`. `report(ctx)` runs after the census gate, where the pre-port pairing reports
  ran; its context adds `graph` (a frozen copy of the dependency-graph.json content) and
  `write(relPath, text)`, which writes with LF line endings and one trailing LF and throws on a
  path that is empty, absolute or outside the output folder. A module that does not exist, is
  not `.mjs`, does not load or has the wrong shape, and a hook that throws or rejects, exit 1
  with the path or the extension name on standard error; a load or preflight failure exits
  before any write. `--no-extensions` loads none. `--check-census`,
  `--check-duplicates --no-regen` and `--write-duplicate-baseline` run no hook;
  `--check-duplicates` without `--no-regen` runs both. The pipeline is async. The Node bundle
  loads a `.mjs` extension (checked by hand with `dist/cli.js`); `scripts/ext-probe.ts` stays for
  the compiled-executable probe until task D11. No golden changes.
- depgraph duplicate gate (D10b, design section 3.2). `--check-duplicates` writes the reports
  in process, then exits 1 when duplicate-symbols.json holds a TRUE_DUPLICATE name that the
  baseline does not hold; the error lists each new name with its kind and files. The baseline
  is `depgraph.duplicateBaseline` (default `<out>/duplicate-baseline.json`). A name counts per
  kind (runtime, types). A missing, unreadable or invalid baseline exits 1 before the run
  writes; the source gate also stopped when it could not read the baseline. `--no-regen` reads
  the committed duplicate-symbols.json and writes nothing. `--write-duplicate-baseline` writes
  the baseline from the current duplicate-symbols.json and writes nothing else; the baseline
  has no date (the source wrote a `generated` date), and its names and files are in code-unit
  order, so two writes of one report give the same bytes. A mode that needs a report that does
  not exist exits 1 and says to run depgraph first. `--no-regen` without `--check-duplicates`,
  and two of `--check-census`, `--check-duplicates` and `--write-duplicate-baseline` in one
  run, exit 1: the run would ignore a flag. The gate reads a baseline with a `generated` key.
  No golden changes.
- depgraph reads `.tsx` input (D10b, design section 3.2). The graph walk, the source walk, the
  census walks and the test walk (`.test.tsx`, `.spec.tsx`) read `.tsx` as well as `.ts`; the
  resolver already tried `<x>.tsx` (fix F30). The `.d.ts` rules do not change. A `.test.tsx`
  file is in the `tests` census area. The reports name a `.tsx` file without its extension, as
  they name a `.ts` file (`view module`, `` `src/view` ``). Golden changes (mini-repo, both
  sets, the same hunks): `src/view.tsx` joins the graph, the census (reachable), the export
  surface of `src/index.ts` and the test coverage (through `tests/barrel.test.ts`); the file,
  export, function and line counts go up by the new file; the Mermaid `root` group gains a
  `...1 more` node, so the later node numbers move by one; the compact summary lists
  `src/view.tsx` in the 15 hot spots, and `src/util/index.ts` (0 in, 0 out) leaves the list;
  the API-surface report lists the file.

- depgraph per-export facts report (D10a, design section 6.2). `--api-surface=<file>` (config
  `depgraph.apiSurface.out`) writes the `buildApiSurfaceReport` output: `schemaVersion` 1, the
  entry, the stability tags, the counts, each surface symbol with its signature, `async`,
  stability tag and export path, and the exports of every file of the graph walk.
  `--api-entry=<path>` (`depgraph.apiSurface.entry`, default `src/index.ts`) sets the entry, and
  `--stability-tags=<a,b>` (`depgraph.apiSurface.stabilityTags`) sets the tags. The report file
  and the entry resolve against the root. The report has no timestamp, so two runs give the same
  bytes. When the report is on and the entry file does not exist, the run exits 1 before any
  write. Without the flag, no other output changes. New golden:
  `tests/golden/depgraph/mini-repo/api-surface.json`; `scripts/update-depgraph-goldens.ts`
  writes it too.
- depgraph config and flags in the pipeline (D10a). `--src=<a,b>` / `depgraph.src` names the
  source folders of a single package (`auto`: `src/` if present, else each top-level folder with
  TypeScript); the census and the test search follow them. `--tests=<a,b>` / `depgraph.tests`
  names the test folders under the root and each package folder. `--out=<dir>` /
  `depgraph.out` sets the output folder; standard output names it relative to the root, and
  `--check-census` reads the inventory there. `--exclude=<a,b>` / `depgraph.exclude` replaces
  the folder names that every walk skips, and `--also-exclude=<a,b>` / `depgraph.alsoExclude`
  adds to them. `depgraph.strictOrphans` is the config form of `--strict-orphans`.
  `depgraph.regenerateCommand` and `depgraph.verificationMarker` set the banner of every
  Markdown report (`null` omits the marker line). `depgraph.duplicateAllowlist` and
  `depgraph.coveragePolicy` name the allowlist and the coverage policy files. A list flag with an
  empty item and a path flag with an absolute path exit 1. No golden changes.
- depgraph config file (D10a, `src/config.ts`). `repo-tools.config.json` at the root, or the
  file that `--config=<path>` names, holds a `depgraph` object with the keys of design section
  5.1: `src`, `tests`, `out`, `exclude`, `alsoExclude`, `strictOrphans`, `duplicateAllowlist`,
  `duplicateBaseline`, `coveragePolicy`, `regenerateCommand`, `verificationMarker`,
  `apiSurface.out`, `apiSurface.entry`, `apiSurface.stabilityTags` and `extensions`. Each key
  has a default and a type. Precedence: a command-line flag, then the config file, then the
  default. Every path in the config and in `--config` is relative to the root, not to the
  current folder. An unknown key, a value of the wrong type, an absolute path, a missing
  `--config` file, an unreadable file and invalid JSON exit 1 before any write; the error text
  shows the root as `<root>`. The default of `tests` is `["test", "tests"]`, the two folder
  names that the pipeline reads today. This commit loads and checks the config; the next
  commits connect the keys to the pipeline.
- README: a "Build an executable" section (prerequisites, the lockfile install, `bun run compile`,
  cross-platform targets, file names and sizes, how to run and smoke-test the executable) and a
  "Reports" section that names every file `depgraph` writes and what each answers.
- depgraph port review: the `node dist/x.js` script-root pattern keeps the pre-port byte that
  stops it from matching, so the port seeds no such root (the pre-port behaviour; fix F33
  changes it later). The `--check-census` "not found" message ends with a newline. The
  characterization test also compares the port's standard output with a golden
  (`_stdout.port.txt`) and checks both separator forms of the root.
- `repo-tools depgraph` (task D8, port complete). The reporters (`reporters/markdown.ts`,
  `json.ts`, `yaml.ts`, `unused.ts`, `inventory.ts`, `coverage.ts`, `surfaces.ts`,
  `banner.ts`), an extension stub (`extensions.ts`) and the pipeline (`index.ts`: scan, parse,
  analyze, report, gate) are in. Flags: `--root=<dir>` or a first path argument, `--all`/`-a`,
  `--include-tests`/`-t` (no operation), `--check-census` and `--help`. The command writes
  the reports into `<root>/docs/architecture`, and it names paths relative to the root on
  standard output. Exit 1: no TypeScript file, a failed census self-check (monorepo mode) or a
  failed `--check-census`. The port reproduces the four characterization golden sets byte for
  byte (dates and the root masked), and a Windows-only test checks each report and the exit
  code. The WASM, WebGPU and parallel pairing reports and the WASM build gate of the pre-port
  generator are not in the core; they come back as an extension. `Io` moves to
  `src/io-types.ts`, and `src/cli.ts` re-exports it.
- depgraph port, part 6 (task D7, classifier and report only): `duplicates.ts` (own
  definitions, the allowlist, the definer and entry classes, the canonical hint and the tag
  tally) and `reporters/duplicates.ts` (duplicate-symbols.md and duplicate-symbols.json). The
  flags `--check-duplicates`, `--no-regen` and `--write-duplicate-baseline` come later.
- depgraph port, part 5 (task D6): `inventory.ts` (the census: area, disposition and counts per
  file, the census self-check and the no-regenerate check of `--check-census`) and
  `coverage.ts` (direct-import test coverage with barrel tracing, and the optional coverage
  policy). The self-check returns its failure text and does not throw, so the pipeline can
  return exit code 1.
- depgraph port, part 4 (task D5): `analysis.ts` (modules, the dependency matrix, reachability,
  the depth-first cycle search, the public surface, unused files and exports, the statistics
  and the dormant split). The cycle search and the in-file reference count keep the pre-port
  behavior until fixes F26 and F24.
- depgraph port, part 3 (tasks D3 and D4, second half): `resolver.ts` (relative specifier to a
  `.ts` path, package specifier to a workspace package and its entry file) and `parser.ts`
  (imports, side-effect imports, `import()` expressions, re-exports, export declarations, the
  file description and the fallback description). The parser keeps the pre-port behavior: a
  relative `import()` is a type-only edge (fix F25), and comments are removed with the regex
  functions of `src/mask.ts` (fix F6).
- depgraph port, part 2 (tasks D2 and D4, first half): `scanner.ts` (the graph walk, the test
  walk, the source-root rule, the census walk and the maximal repo walk), `workspaces.ts` (npm,
  Yarn and pnpm workspaces, and the structural fallback) and `roots.ts` (`exports` subpaths,
  `bin` targets, script entries, `tsc -p` tsconfig entries, tsup config entries, root config
  references and `new URL()` launches). `roots.ts` moves in this commit because workspace
  detection reads the build roots of each package. The walks keep the listing order of the file
  system until fix F2. Runtime dependency: `js-yaml` 4.3.2, pinned to the version of the
  characterization goldens.
- depgraph port, part 1 (task D1): `src/depgraph/types.ts` holds the shared types of the
  pipeline. `src/depgraph/paths.ts` gives POSIX paths relative to the root. `src/mask.ts` is the
  one comment and string masking module: `blankCommentsAndStrings` and `stripComments` read the
  source as tokens, and the `*Regex` functions keep the comment removal of the pre-port
  generator byte for byte until the fixes replace it.
- `compress` round-trip tests (design 13.3 step 5): for JSON, `compress` then `compress -d`
  gives a deep-equal value at each level. For the other 10 formats, the chain from the fixture
  gives the golden restored file. The smoke test `scripts/smoke.ts` has a fourth step: a JSON
  round trip through the command under test, in a temp folder.
- Subcommand `compress` (design 3.4 and 4): a port of the CTON context compressor. It writes a
  compact copy of a file for a model context, or restores a compact file with `-d`. Single-file
  mode and batch mode (`-b`, `-p`, `-r`) are available. The code is in `src/compress/`:
  `formats.ts` holds one compressor for each of the 11 formats, `legend.ts` builds and parses the
  legends, and `index.ts` holds the arguments, the help and the batch walk. The CTON format and
  the legend syntax do not change. Characterization goldens in `tests/golden/compress/` come from
  the original tool, run on the fixtures in `tests/fixtures/compress/`, and the port gives the
  same bytes and the same console output. An error now returns exit code 1 with a message; the
  original tool stopped with a stack trace. `Io` moves to `src/io-types.ts`, so a subcommand
  module does not import `cli.ts`; `cli.ts` exports it again.
- Subcommand `repo-tools chunk` (design 3.3, section 4): `split <file>`, `merge <manifest.json>`
  and `status <manifest.json>`, with `-o`, `-l`, `-m`, `-t` and `--dry-run`. The code is a port
  of the original chunker in `src/chunk/` (`index.ts`, `splitters.ts`, `manifest.ts`). Goldens
  in `tests/golden/chunk/` hold the output of the original tool on three fixtures, and the port
  gives the same bytes. The TypeScript splitter keeps the lexer fixes for template literals,
  strings in template expressions, regex literals, comments and escaped quotes (fix K4). `Io`
  moves to `src/io-types.ts`, so a subcommand does not import `cli.ts`.
- depgraph API-surface module (task D9): `src/depgraph/api-surface.ts`, ported from the
  universal-physics-tensor dependency-graph tool with its behaviour unchanged. It reads source
  text without a compiler API and exports `maskNonCode`, `extractExportDetails`,
  `extractReExports`, `resolveSurface`, `createTsResolver`, `buildApiSurfaceReport` and
  `DEFAULT_STABILITY_TAGS`. The only code changes are `as string` type assertions that satisfy
  `noUncheckedIndexedAccess`; they emit no JavaScript. No CLI flag uses the module yet.
  `tests/unit/api-surface.test.ts` holds the 20 original tests, moved to `bun:test`.
- depgraph test base (task D0): two fixture repositories (`mini-repo`, a single package with
  case-order names, an exports subpath, a bin, a barrel, a dynamic import, a runtime cycle, a
  type-only cycle, an orphan, a `.d.ts` and a `.tsx` file; `mono-repo`, npm workspaces with an
  exports subpath, a `dist/src` bin, two tsup entry arrays and a cross-package import) and the
  characterization goldens of the pre-port generator for both, with and without `--all`.
  `bunfig.toml` limits `bun test` to `tests/unit`, because the fixtures hold their own test
  files as data.
- Shared helpers: `src/sort.ts` sorts in UTF-16 code-unit order (fix F22: no `localeCompare`,
  so the order does not depend on the ICU data of the runtime), and `src/io.ts` writes files
  with LF line endings and formats JSON with one trailing LF.
- CLI shell `repo-tools` with the subcommands `depgraph`, `chunk` and `compress`. `--help`, `-h`
  and no argument print the subcommand list. `--version` prints the package version. An unknown
  subcommand exits 1. A subcommand that is not built yet exits 1 with a message.
- Build: `bun run build` writes the Node-compatible ESM bundle `dist/cli.js` with a node
  shebang. `bun run compile` writes one compiled executable for the host (or `--target`) into
  `bin/`. Targets: `bun-windows-x64`, `bun-linux-x64`, `bun-darwin-arm64`. An unknown flag or
  target exits 1.
- Smoke test `scripts/smoke.ts`: runs `--version`, `--help` and an unknown subcommand against one
  way to run the tool (the executable, `node dist/cli.js` or `bun dist/cli.js`).
- Smoke test step 4 (design 13.3): `chunk split` on a copy of a Markdown fixture in a temporary
  folder, then the copy is deleted, then `chunk merge`. The merged file must equal the fixture
  byte for byte.
- Extension-load probe `scripts/ext-probe.ts`: CI compiles it with the product's flags and proves
  that a compiled executable imports an external `.mjs` extension and runs its `preflight` and
  `report` hooks, on all three operating systems, before any extension code exists.
- CI job `executable` on Linux, Windows and macOS (arm64): compile, smoke the executable and the
  bundle under Node 20 and Bun, run the extension probe, and `npm pack --dry-run`. CI job
  `package`: uploads the npm tarball and its SHA-256 as a workflow artifact. Workflow
  `build.yml` (tag `v*` or manual): checks that a tag equals the `package.json` version, builds
  the three executables, uploads each one unzipped, and writes and verifies one `SHA256SUMS`.
  A downloaded Linux or macOS executable has no execute bit; run `chmod +x` on it. No workflow
  creates a release or holds a token.
- Privacy check `scripts/privacy-check.ts`. It scans the content in the git index (every
  tracked blob, symlink targets included) and every commit object reachable from HEAD, and it
  fails when the commit count differs from `git rev-list --count`. It fails on:
  - an absolute user path, in the Windows, drive-less, POSIX, Git Bash and WSL forms;
  - an email address, except a whole-address `noreply` or GitHub SSH address;
  - a session URL, in a file or in a commit message;
  - a tracked `.exe` or a file over 5 MB;
  - a word token whose SHA-256 is in `scripts/privacy-denylist.sha256`. The check removes
    accents and invisible characters, and it also checks each part of a joined word (`-`, `_`
    and camelCase), so a name joined to another word is still found.
  UTF-16 files are decoded. Files with NUL bytes are scanned in their printable runs. A report
  names the file, the line and the rule, never the matched value; a path that itself holds a
  finding is named by a number and a hash. The script runs a self-test first, and it fails when
  the denylist holds fewer than 20 hashes. Attribution exemptions apply only to `person` tokens:
  a license file at the root, a line that starts with a copyright notice, the lines of an
  `author`, `owner`, `authors`, `contributors` or `maintainers` JSON value, and the public org in
  a GitHub URL or the npm scope. Commit messages get no exemption.
- `scripts/privacy-hash.ts` writes denylist lines from a word list that stays outside the
  repository. It rejects an entry that the checker can never match.
- `.githooks/commit-msg` (executable) rejects a commit message that fails the privacy check. It
  scans `#` lines too, and it stops at the scissors line of `git commit -v`. Install it with
  `bun run hooks`.
- CI workflow `ci.yml`: the privacy check, and typecheck, lint and tests on Linux, Windows and
  macOS (arm64). Every action is pinned to a full commit SHA. The workflow has read-only
  permissions and holds no token. Dependabot updates the actions and the dev dependencies.
- Project scaffold: Bun and TypeScript (strict), `bun:test`, Biome lint and format, MIT license,
  LF line endings through `.gitattributes`.

### Changed

- Smoke test (`scripts/smoke.ts`): three steps run on the product itself. Step 2 runs `depgraph`
  on the mini-repo fixture and compares every report with its golden. Step 3 compares
  `--api-surface=out.json` with its golden. Step 7 loads `tests/fixtures/extension/probe.mjs`
  through `repo-tools.config.json` and checks that `preflight` and `report` ran. The steps run from
  a temp folder, so the script makes a relative command path absolute first. The probe has the
  section 5.2 shape (a default export with `name`). `scripts/ext-probe.ts` and its two CI steps are
  removed: the product smoke on each OS replaces them. A test that runs the whole smoke script has
  a 30 s budget (one run takes about 5 s).
- Tests: each depgraph golden set runs twice, and the second run must be byte-identical to
  the first (design 13.4). The golden runs use `--no-extensions` (design 13.2): the test plants a
  config with an extension that throws, and the run must still match the goldens. The golden
  test reads the set list and the masking from `scripts/update-depgraph-goldens.ts` and keeps no
  copy. The goldens do not change.
- Tests: a killed `bun test` no longer leaves its temp folders for ever. A killed run cannot
  run `afterAll` or `finally`, so each test temp folder now carries the PID of its run
  (`tests/unit/temp.ts`), and the first temp folder of the next run removes the folders of dead
  runs. A folder of a live parallel run stays. A folder from before this change (no PID) is
  removed when it is older than one day. All 22 temp-folder sites of the tests use the helper.
- README: the status lines say that `depgraph` and `query` read `repo-tools.config.json`. They
  said the configuration file was not built, which was false after task D10.
- depgraph: the duplicate allowlist is read from `duplicate-allowlist.json` in the output folder
  by default (design section 5.1), not from `tools/create-dependency-graph/`. A repo that keeps
  the allowlist at the old path sets `depgraph.duplicateAllowlist` to that path.
- depgraph: the default skip list of every walk is `node_modules`, `dist`, `build`, `coverage`
  and `.git` (design section 3.2). The graph walks skipped `node_modules` only, and the census
  walks skipped `node_modules` and `dist`; the census walks still skip dot-folders. A folder
  with one of these names inside a source folder is now left out; `--exclude` sets another list.
- `compress -d` (K9) restores JSON only in this version. `-d` on any other format (yaml, csv,
  tsv, text, log, typescript, javascript, xml, html, markdown) exits 1 with the message
  "decompress supports JSON only in this version" and writes no file. In batch mode, each such
  file fails with the same message, and the exit code is 1. The original tool replaced text in
  the other formats: this corrupted YAML, CSV and TSV data, and the XML and HTML legend was not
  read. The library function `decompress` throws for a format that is not JSON. The help text
  tells the limit. The compact formats do not change. Removed goldens: the 30 non-JSON
  `tests/golden/compress/*.restored.*` files, and the 30 non-JSON `-d` runs in
  `tests/golden/compress/stdout.json`.

### Fixed

- depgraph: the error for an absolute path in a path flag (`--config`, `--src`, `--tests`,
  `--out`, `--api-surface`, `--api-entry`) or a config path now reads "holds an absolute path;
  pass a path relative to the root" (D10a ruling (b)). One constant holds the text for the flag
  parser and the config loader, and a test fixes the full text of each. The text names the flag
  or the key, never the value.
- depgraph: `--src` or `depgraph.src` in monorepo mode exits 1 with the message "--src
  (depgraph.src) applies to single-package repos; this root is a workspace", and the run writes
  nothing (D10a ruling (c)). The run ignored the value: the workspace source folders are the
  roots in monorepo mode, so a typing error in `--src` stayed hidden. `--src=auto` is the
  default and still runs. No golden changes.
- depgraph exit rows (D10a, design section 3.2 and criterion 4). A root (`--root=` or the
  positional root) that is not an existing directory exits 1 before any folder is made; the port
  made `<root>/docs/architecture` inside a missing root. Zero source files exit 1 and make no
  output folder; the port made an empty `docs/architecture` first (port defect 23). The
  "Created output directory" line keeps its place in standard output. Every text on standard
  error shows the root as `<root>`: a system error named the absolute path (for example
  `EEXIST ... mkdir '<absolute path>'` when the output folder is a file). No golden changes.
- depgraph flags are strict (D10a). An unknown flag, a flag without its value (`--root`,
  `--root=`), a value on a flag that takes none (`--all=yes`) and a second root (two positional
  arguments, or `--root=` and a positional argument) exit 1 with a message on standard error,
  and the run writes nothing. The parser ignored an unknown flag, so a typing error such as
  `--strict-orphan` gave a run without the gate. The error text names the flag, never its
  value. `--help` and `-h` win over any other argument. `-a`, `-t` (no operation) and `-h`
  stay. No golden changes.
- README: the status line said that the three subcommands are not built yet. It now states
  the current state: all three work, `depgraph` runs with its default settings, and `compress -d`
  restores JSON only.
- depgraph F44: a `.d.ts` file is never a "potentially unused file". A declaration file declares
  ambient types and no file imports it, so the list named every ambient declaration. In the
  `mini-repo` fixture, `src/ambient.d.ts` leaves the list (2 -> 1).
- depgraph F43: in single-package mode, an import of the package's own npm name (`'my-pkg'`,
  `'my-pkg/sub'`) resolves to its own source. The target of the `exports` entry (the first
  condition that is not `types`), else `main`, maps from `dist/` to `src/` and from `.js` to
  `.ts`; when that file does not exist, `'my-pkg'` gives `src/index.ts` and `'my-pkg/sub'` gives
  `src/sub.ts`, else `src/sub/index.ts`. The port classed a self-import as an external package,
  so the files that only a self-import reached were orphans and their exports were unused. The
  edge is now a workspace dependency with `directory: ""` in the JSON and YAML reports. No
  golden changes.
- depgraph F40 (corrects F25): a member call on a dynamic import is a runtime edge also when a
  type-argument list comes before the call. `import('./x').then<T>(cb)` was a type-only edge;
  it is now runtime, as `import('./x').then(cb)` is. `type T = import('./x').Name` and
  `import('./x').Box<T>` with no call after it stay type-only. No golden changes.
- depgraph F39: the comment stripper (`src/mask.ts`) recognizes regular-expression literals. A
  `/` starts a regex after an operator, a punctuator, `=>`, a keyword such as `return`, or at the
  start; after a name, a number, `)` or `]` it is a division. A quote, a backtick or a `/` in a
  regex (`/"/g`, `/a\//`, `/[/`]/`) no longer opens a string or starts a comment, so the in-file
  reference count of an unused export (F24) no longer counts a comment after `/"/` or loses the
  code after `/a\//`. No golden changes.
- depgraph F38: a runtime dynamic `import()` is a namespace use. Its edge records `*`, so the
  exports of a module that only `import()` loads are no longer "unreferenced anywhere". In the
  JSON and YAML reports the edge changes from `imports: []` to `imports: ["*"]`. When a static
  runtime import of the same file exists, that edge gets the `*`. A type-position `import()`
  still records no names. In the `mini-repo` fixture, `dynamicValue` of `src/dyn.ts` leaves the
  unused exports (2 -> 1).
- depgraph F42: a census gap (a `.ts` file that the census does not list, or a census entry that
  is not on disk) gives a warning and exit 0 by default, in both modes. The new flag
  `--strict-census` makes it fail; `--check-census` stays a strict gate. A single package with
  `.ts` folders outside `src/` and the census folders no longer exits 1.
- depgraph F41: both census walks skip a folder that a negated workspace pattern excludes
  (`!packages/skip`), so its files no longer fail the census as "absent" (exit 1). F36 had removed
  the package from the workspaces but not from the census walk.
- depgraph M1 follow-up: the census walks `benchmarks/` and classes its files as `bench` (a new
  disposition). A single package with benchmark scripts failed the census as "absent" and exited 1.
- depgraph M1: the single-package model. The inventory (`FILE_INVENTORY.md`,
  `file-inventory.json`), the census self-check and the dormancy split run in both modes; the
  port ran them in monorepo mode only, so single-package dormancy was always 0. In
  single-package mode the root package is the one package: `src/index.ts`, and the `exports`
  subpaths, `bin` targets, scripts and tsup entries of the root `package.json` are build roots.
  An `exports` subpath that names a folder (`./util`) reaches `src/util/index.ts` when
  `src/util.ts` does not exist. The single-package graph still holds every file and reports
  the dormancy; the new flag `--reachable-only` restricts the graph to reachable files. An
  orphan now gives a warning on standard error, and fails the run only with the new flag
  `--strict-orphans` (also with `--check-census`); the port failed a monorepo run on any
  orphan. In the `mini-repo` goldens, `src/cli.ts` and `src/util/index.ts` are build entries,
  not unused files, `clamp` is in the `util` export surface, `src/orphan.ts` is a dormant
  orphan, and the run writes the two inventory reports.
- depgraph F37: the object form of the tsup `entry` option (`entry: { worker: 'src/worker.ts' }`)
  names build roots, as the array form does (F14). Each string value after a `:` is an entry,
  in file order. The port read the array form only, so an object-form entry was an orphan and
  failed the census self-check.
- depgraph F36: a negated workspace pattern excludes the package folders that it matches, in
  `package.json` `workspaces` (npm and Yarn) and in `pnpm-workspace.yaml`. `!packages/skip` and
  a glob such as `!packages/old-*` work, with or without a leading `./` or a trailing `/`. The
  port removed the negated pattern from the list and never excluded the folder, so a
  `packages/*` pattern still made `packages/skip` a workspace package. The census self-check
  still walks every `.ts` file, so a `.ts` file in an excluded folder fails it as "on disk but
  absent from the census".
- depgraph F35: `package.json` type guards. A root `package.json` that is `null` or not a JSON
  object gives the warning "package.json is not a JSON object, using defaults" (the port
  crashed with a TypeError, exit 1). A workspace `package.json` that is not a JSON object is
  skipped with a warning. A `scripts` value that is not a string, a `scripts` field that is not
  an object, and a workspace pattern that is not a string are ignored with a warning; the
  package stays a workspace package (the port dropped it without a message, and the census
  then failed on its files).
- depgraph F34: no walk follows a link (a symbolic link or a junction). A link can point to
  another repository, to a missing path or to its own parent: the port counted the files of a
  linked sibling tree as its own, crashed with ENOENT on a dangling link, and failed on a
  self-loop. Each walk (source, test, census, maximal and workspace discovery) now checks
  `lstat` and skips a link. The run lists each skipped link on standard output
  (`Skipped N links (not followed):`), and `file-inventory.json` (`skippedLinks`) and
  `FILE_INVENTORY.md` (section "Skipped links") list them too. Goldens: the two inventory
  reports of the `mono-repo` sets gain the empty list and the section.
- depgraph F33: a `node [--flag ...] ./dist/x.js` package script seeds `src/x.ts` as a build
  root. The pre-port pattern held a backspace byte (0x08) where a word boundary was meant, so
  it never matched, and the port kept the byte on purpose. A script-run file was then an
  orphan, and the census self-check exited 1; it now exits 0.
- depgraph F32: removing the `.ts` extension removes the suffix only. The port removed the
  first `.ts` text in a path: the runtime cycle label (`c.rtp` of
  `dependency-summary.compact.json`) of `src/a.tsx.ts` was `ax.ts`, and a single-package module
  took its name from its directory less the first `.ts` (`src/lib.ts/x.ts` was in module `lib`,
  `src/a.ts.d/y.ts` in module `a.d`). The label is now `a.tsx`, and a module name is its
  directory name as it is (`lib.ts`, `a.ts.d`).
- depgraph F31: the `entryPoints` list of `dependency-graph.json` matches the path segments
  `src/index.ts`, not the text suffix. `src/mysrc/index.ts` ends with the text `src/index.ts`
  and was listed as a main entry point. One helper (`isSrcIndex`) now makes this check for the
  entry list, the public surface and unused detection.
- depgraph F30: a relative specifier resolves to a `.tsx` file and to a directory index. The
  candidates are, in order: for `./x.js`, `x.ts` then `x.tsx`; for `./x.ts` or `./x.tsx`, the
  file itself; for `./x`, `x.ts`, `x.tsx`, `x/index.ts` and `x/index.tsx`. The first candidate
  that is in the graph wins. The port mapped every specifier to `<x>.ts`, so `import './Z'`
  pointed at a missing `Z.ts` and `Z/index.ts` looked unused. The scan still reads `.ts` files
  only, so an edge to a `.tsx` file lands when `.tsx` input is on.
- depgraph F29: `export { r as s } from './x.js'` records `s` only as an export of the
  re-exporting file, and `export type { T as U } from` records `U` only. The port recorded the
  source name too (`r` and `s`), so `totalExports` and the export lists were too high. The
  re-export edge still carries the source name `r`, so `r` stays used in `./x.js`.
- depgraph F28: a symbol name is escaped before it goes into a regular expression, and the
  in-file reference count matches the name between identifier boundaries. A `$` in a name was a
  RegExp anchor, and `\b` does not hold next to a `$`. The export declarations also read a `$`
  in a name, so `export const $store` is an export (the port read `a$b` as `a` and skipped
  `$store`).
- depgraph F27: comment removal does not cut a `//` or a `/*` inside a string literal. The port
  removed comments with regular expressions, so `const u = 'http://x'; import('./b.js');` lost
  its import, and a `'src/*'` string removed every line up to the next `*/`. The parser and the
  duplicate classifier now remove comments with the string-aware scanner of `src/mask.ts`. The
  regex functions of `src/mask.ts` are removed.
- depgraph F26: cycles are reported by strongly connected component (Tarjan's algorithm, linear
  time), not by the cycles that a depth-first search meets. The search missed cycles, and the
  cycles that it listed depended on the file order. A runtime component is a component of the
  runtime edges; a type-only component is a component of all edges that is not identical to a
  runtime one. A component has 2 or more files, or 1 file that imports itself. Each component
  lists its `members` in code-unit order and one `cycle`: the shortest cycle through the first
  member. Renamed fields, because the meaning changes: `dependencyGraph.circularDependencies`
  is now `dependencyGraph.cyclicComponents` (`{ runtime: [{ members, cycle }], typeOnly }`,
  without `total`, `runtimeCount` and `typeOnlyCount`); `statistics.runtimeCircularDeps` is now
  `runtimeCyclicComponents`, `statistics.typeOnlyCircularDeps` is now
  `typeOnlyCyclicComponents`, and `runtimeFilesInCycles` and `typeOnlyFilesInCycles` are new.
  In `dependency-summary.compact.json`, `c.rt` and `c.to` are now `c.rtc` and `c.toc`, and
  `c.rtf` and `c.tof` (file counts) are new. `DEPENDENCY_GRAPH.md` and the standard output
  name cyclic components and their file counts.
- depgraph F25: a dynamic `import()` is a runtime edge unless it is in a type position. A type
  position is `typeof import(...)`, or `import(...).Name` with no call after it (a type alias,
  an annotation, an interface member). `await import()`, `import().then(...)`, a bare
  `import();`, `const p = import()`, `Promise.all([import()])` and `return import()` are
  runtime. The port recorded every `import()` as type-only, so a runtime cycle through a
  dynamic import was classed as type-only. A runtime `import()` of a file that a type-only
  import also names adds a runtime edge. In the `mini-repo` fixture, the `./dyn.js` edge of
  `src/B.ts` is now `Import`, not `Import (type-only)`, and the type-only import count is 3.
- depgraph F24: the in-file reference count of an unused export reads the source without
  comments. An export named only in its own JSDoc or in a `//` comment stays in "Unreferenced
  anywhere (deletion candidates)"; the port counted the comment text as a use. A use in code
  still counts. Comments are removed with the string-aware scanner of `src/mask.ts`.
- depgraph F23: a dynamic `import()` with a backtick-quoted relative specifier, such as
  ``import(`./x.js`)``, is a dependency edge. A template with a `${` substitution names no fixed
  file and gives no edge. The port read single and double quotes only.
- depgraph F21: in `DEPENDENCY_GRAPH.md`, an export list of more than 8 names
  (`LONG_EXPORT_LIST_THRESHOLD`) renders as a fenced `text` block under its label, with the names
  separated by ", " and wrapped at 100 characters. A list of names is data, not prose; the long
  inline list read as one long sentence. A list of 8 names or fewer stays inline, and the names
  and their order do not change. The other reports keep their list form.
- depgraph F20 (already in the privacy check; a regression test pins it): a repository whose
  git index tracks a `.exe` file fails the privacy check with a `binary` finding, and this
  repository tracks no `.exe` file.
- depgraph F19 (already in the port; a regression test pins it): a test that imports a barrel
  covers each file that the barrel re-exports, through `export *`, `export { } from` and a
  chain of barrels. A file that no barrel re-exports stays untested.
- depgraph F18: a `.d.ts` file is not in the test coverage denominator. It declares types and
  holds no code that a test can run; the port listed it as an untested source file. The graph
  keeps the file. In the `mini-repo` fixture, `src/ambient.d.ts` leaves the coverage reports:
  5/14 source files have tests (35.7%), not 5/15 (33.3%).
- depgraph F17: a package `src/index.ts` that re-exports nothing is an entry root, not a
  "potentially unused file" (the port exempted only the root `src/index.ts`). Regression tests
  now pin the other classifier roots, which were already in the port: a `bin` target, an
  `exports` subpath entry with its `export type { } from` names, an export that only a test uses
  (not unused) and a file that only a test reaches (`test-only`), and the build roots that a
  `tsc -p` tsconfig and a config `new URL()` seed.
- depgraph F16 (already in the port; a regression test pins it): the default output folder is
  `docs/architecture`, in lower case. A run creates exactly one folder under `docs/`, with that
  exact name, in single-package mode and in monorepo mode.
- depgraph F15: `package-export-surfaces.json` lists the public surface of each package only: the
  names of a package root (`src/index.ts`, an `exports` subpath, a `bin` target, a config entry)
  and of each file that a re-export chain from a root makes public. An export that only relative
  imports inside the package use is internal and is not listed (the port listed every named
  export). The run computes one public surface for all modules, so a file that a root in another
  module re-exports stays public. Known limit: in single-package mode the `exports` subpaths and
  `bin` targets of the root `package.json` are not roots yet (single-package mode is fix M1).
- depgraph F14: every `entry: [...]` array of a tsup config names build roots (the port read
  only the first), and each `tsup.config.*` file (`.ts`, `.mts`, `.cts`, `.js`, `.mjs`, `.cjs`,
  `.json`) is read whenever it exists, also when no `build` or `dev` script calls `tsup`. In
  the `mono-repo` fixture, `packages/core/src/worker.ts` (the second entry array) is now a build
  entry, not an orphan, so the census passes and the run exits 0 (it exited 1).
- depgraph F13 (already in the port; a regression test pins it): the packages of a pnpm
  workspace come from `pnpm-workspace.yaml`. The new fixture `tests/fixtures/depgraph/pnpm-repo`
  has a `packages/*` glob and a plain folder pattern, and every package is found.
- depgraph F12: a single-package repo without `src/` keeps its files in the graph. The scan of
  each top-level source folder was already in the port, but the module map took only `src/`
  paths, so `dependency-graph.json` held no modules. Now `<dir>/x.ts` goes to module `<dir>`
  and `<dir>/<sub>/x.ts` to module `<dir>/<sub>`.
- depgraph F11 (already in the port; a regression test pins it): a dynamic `import('./x.js')`
  is a dependency edge, so its target is not an unused file. Fix F25 sets the kind of the edge.
- depgraph F10: test coverage follows chains of bare side-effect imports. When a test imports
  `a`, and `a` holds `import './b.js';` and `b` holds `import './c.js';`, then `b` and `c` are
  covered (a command registry is this shape). A namespace import does not carry coverage, and a
  side-effect cycle ends.
- depgraph F9 (already in the port; a regression test pins it): each `package.json` `exports`
  subpath is a reachability root, so its target file and the files it imports are reachable.
- depgraph F8 (already in the port; a regression test pins it): an import in a test file counts
  as usage, so an export or a file that only a test uses is not reported as unused.
- depgraph F7: an import of compiled output lands on its source file. `../dist/x.js` resolves
  to `src/x.ts`, and `../dist/src/x.js` (a build that mirrors the source tree) also resolves to
  `src/x.ts`, so a test of the built package covers the source and counts as usage. A `dist/`
  folder inside `src/` stays source. The `bin` case (`dist/src/cli.js` seeds `src/cli.ts`) was
  already in the port; the test pins it.
- depgraph F6 (already in the port; a regression test pins it): a comment inside a multi-line
  `{ }` import, export or re-export list is not part of a symbol name in any report.
- depgraph F5: before it writes dependency-graph.yaml, depgraph probes the loaded js-yaml. When
  that copy ignores the `quoteStyle` option, the run stops with exit 1 and a message, and writes
  no YAML with the wrong quote characters. The report sets `quoteStyle: 'single'` explicitly.
- depgraph F4: dependency-graph.yaml is built with js-yaml 5.4.2 (pinned exactly; it was
  4.3.2). js-yaml 5 has no default export and no `quotingType` option, and ships its own types,
  so `@types/js-yaml` is removed. The YAML of every golden set is byte-identical.
- depgraph R1: every report ends with exactly one LF. The JSON reports had no trailing newline,
  and `duplicate-symbols.md` and `unused-analysis.md` had two. The goldens change in the last
  byte only.
- The chunk link tests remove their links the right way on each system: `unlinkSync` for the
  ordinary symlink that Linux and macOS create, `rmdirSync` for a Windows junction. Their cleanup
  failed on Linux and macOS with ENOTDIR.
- `compress` JSON keeps the text of every number, in the compact file and after `-d`
  (lossless passthrough). The parser keeps the source text of each number (`JSON.parse` with
  the source text of the reviver, and `JSON.rawJSON`), so a number that a JavaScript number
  cannot hold does not change: `12345678901234567890`, `1e400`, `-1e400`, `1e-400`,
  `12345678901234567890.5` and `0.12345678901234567890123` come back byte for byte. Before, a
  plain `JSON.parse` changed them (`1e400` became `null`, `1e-400` became `0`, and
  `12345678901234567890.5` became `12345678901234567000`), and the unreleased fixes refused
  the file instead (exit 1). Those refusals are removed. On a runtime without source-text
  access, `compress` refuses a number that would change, with its JSON path (for example
  `$.items[3].v`). The help text tells the rule. The library function `assertSafeNumbers` is
  removed; `parseLossless` and `assertNumbersKept` replace it. A known limit, in the help
  text: an integer-like object key (`"2"`, `"10"`) moves to the start of its object, in numeric
  order, because `JSON.parse` orders the keys so. The values do not change.
- `compress --batch` finds a compact file by its name in any case: `X.COMPACT.md` is skipped
  in compression and selected by `-d`. `-d` removes `.compact` in any case from the base name
  (`B.COMPACT.json` gives `B.json`). Before, batch compression wrote `X.COMPACT.compact.md`.
- `compress -d` does not write over an existing output file without `--yes`, in single mode
  (also with `-o`) and in batch mode. It exits 1 with a message, and the file does not change.
  `--dry-run` needs no `--yes`. Before, `-d` wrote over the file with no backup, so edits made
  after the compression were lost. The unit golden test removes the original file before the
  `-d` run, because the goldens hold runs without `--yes`; the golden files do not change.
- `chunk merge` names the chunk number and the chunk file name when a JSON chunk is not valid
  JSON or is not a JSON object, for example `JSON chunk 2 (002-b.json) is not valid JSON: ...`.
  Before, the message was only the parser error, for example `JSON Parse error: Unexpected EOF`.
- The `chunk` round-trip tests merge into a new file (`-o`) and compare that file with the
  input. Before, they merged over the source and compared the source, so a merge that wrote
  nothing passed: with the final write removed, 19 of 20 of these tests passed; now 15 of 20
  fail, as they must.
- `chunk` does not let a manifest target its own chunk folder. `merge` and `status` exit 1 when
  the `sourceFile` is in the chunk folder (by path text or by real path), and `merge` exits 1
  when `-o` names a file in the chunk folder. `split -o` exits 1 when the chunk folder holds the
  source file. A chunk file named `manifest.json`, in any case, is an unsafe chunk file name.
  Before, a `sourceFile` that named a chunk file overwrote that chunk, a `sourceFile` of
  `manifest.json` overwrote the manifest (with `--allow-shrink` or a larger result), and a
  chunk named `MANIFEST.JSON` read the manifest as a chunk.
- `chunk` keeps mixed and CR line breaks. `split` records each line break of a file with mixed
  or CR-only line breaks in the manifest, as runs such as `"lineBreaks": "crlf*2,lf*1"`, and
  `merge` puts each one back. The shrink guard compares the restored bytes. A merge of the
  unchanged chunks gives the file byte for byte, also without a final line break. When an edit
  changes the number of lines, every line break uses the most common original one, and `merge`
  shows a note. A manifest without the field merges as before. Before, a mixed file split and
  merged without edits exited 1 on the shrink guard, and a CR-only file silently became LF.
- `chunk split -o` refuses a chunk folder on another volume (another drive or share) than the
  source file. It exits 1 with a message and writes nothing. Before, split wrote an absolute
  `sourceFile` in the manifest, and `merge` and `status` then refused that manifest, so the
  edited chunks could not be merged.
- `chunk merge` and `chunk status` read only regular chunk files in the chunk folder. A chunk
  file that is a symbolic link, a junction or a folder, or whose real path is outside the real
  chunk folder, gives exit 1 with a message. Before, a chunk file that was a symbolic link read
  any file into the merged source.
- `chunk merge` and `chunk status` compare the real paths when they check that the source file
  is in the parent folder of the chunk folder. Before, the check compared the path text only:
  a `sourceFile` such as `../link/t.md`, where `link` is a junction or a symbolic link to an
  outside folder, passed the check, and `merge` wrote the outside file with exit 0. Now the real
  path of the parent folder and of the nearest existing folder of the source file must agree.
  A path that does not resolve is outside. `--yes` still confirms an outside source file.
- `compress` JSON: an abbreviation does not equal a key in the data. The set of used
  abbreviations now starts with every key in the document and with the reserved keys `_legend`
  and `data`. Before, the input `{"name":"a","n":"b"}` at `medium` gave the compact file
  `{"_legend":{"n":"name"},"n":"b"}`: the value `"a"` was lost in the compact file, and `-d`
  gave `{"name":"b"}`. The compact format does not change.
- `compress` JSON keeps the shape of the top-level value. The compressor writes an array, a
  single value (a string, a number, `true`, `false` or `null`) and an object with the one key
  `data` as `{"_legend":{...},"data":<value>}`. `-d` unwraps `data` when `_legend` and `data`
  are the only keys. Before, a top-level array became an object with the keys `"0"`, `"1"`, ...,
  and a single value came back as `{"data":<value>}`.
- `compress -b -d` processes only the files with `.compact` in the name, and prints the number
  of skipped files. It never writes to its input: when the output name equals the input name,
  it writes `<name>.restored<ext>`, as single mode does. Before, `compress -b -d -p "*.*" dir`
  restored every matched file and wrote the result over the input when the name had no
  `.compact` (for example `conf.yaml` and `d.csv`).
- `compress -d` removes `.compact` from the file base name only, where it comes before the
  extension or at the end. A folder name does not change. Before, `-d` removed the first
  `.compact` anywhere in the path: `p.compact/r.compact.md` gave `p/r.compact.md`. A base name
  with `.compact` in another place (`a.compact-old.json`) gives `a.compact-old.restored.json`.
- `compress` JSON keeps a `__proto__` key. The key rename defines each key as an own property.
  Before, the rename assigned the key `__proto__`, which set the prototype of the copy: `-d` on
  `{"__proto__":{"k":1},"b":2}` gave `{"b":2}`.
- `compress --pattern` escapes every RegExp metacharacter. Only `*` and `?` are wildcards.
  Before, only `.` was escaped: `a+b.md` also matched `aab.md`, `[x].md` matched `x.md`, and
  `a[.md` stopped the run with a `SyntaxError`.
- `compress` command-line errors exit 1 with a message and write no file: an unknown option
  (for example `--nope`, or `--level=aggressive`, which is not a supported form), an option
  without a value (a trailing `-o`, or `-o` followed by another option), a missing file in
  `--batch` mode, and two or more inputs without `--batch`. Before, an unknown option was
  ignored, an option without a value used a default value, `compress -b missing.json ok.md`
  warned and exited 0, and `compress a.md b.md` processed only `a.md` and exited 0. The help
  text lists these errors, and no longer tells a `--pattern` default that applied only to a
  `-p` without a value.
- Dependabot uses the `bun` ecosystem instead of `npm`, so an update changes `bun.lock` with
  `package.json`; the npm ecosystem changed only `package.json`, and every CI job then failed on
  the frozen lockfile. The `bun` ecosystem gives version updates only; advisories still reach the
  repository as Dependabot alerts.
- Privacy check: the address in the `Signed-off-by: dependabot[bot]` trailer is allowed, so a
  Dependabot pull request no longer fails the email rule on its own trailer.
- depgraph F3: every Markdown report starts with the verification marker and the do-not-edit
  banner, and the banner names the regenerate command. The default command is
  `repo-tools depgraph` (it was `npm run docs:deps`, a script name of one consumer); a null
  marker omits the marker line. The configuration keys come with task D10.
- depgraph F1: no report holds a date stamp. The `lastUpdated`, compact `d`, `generated` and
  `generatedAt` fields and the `**Generated**` and `**Last Updated**` lines are gone, so two runs
  on one tree give the same bytes on any day. A test runs every golden set under two mocked
  clocks and requires identical bytes and no ISO date.
- depgraph F22: every depgraph sort uses UTF-16 code-unit order; no source file calls
  `localeCompare`, so the order does not depend on the ICU data of the runtime. The export
  surfaces and the coverage lists of both fixtures change in order only.
- depgraph F2: every walk lists folders in code-unit order through one module
  (`src/depgraph/dirlist.ts`), so the reports do not depend on the order that the file system
  returns. A reversed listing now gives the same bytes. The `mini-repo` goldens change in order
  only. `scripts/update-depgraph-goldens.ts` rewrites the goldens in the commit of a fix.
- `compress` (K5): `--level` and `--format` are validated. An unknown value (for example
  `--level fast`) exits 1 with a message that lists the valid values, and writes no file. The
  original tool accepted any value and used other settings without a message.
- `compress` (K6): the batch walk sorts the entry names of each folder in code-unit order. The
  original tool used the `readdir` order, which differs by file system, so the batch output and
  the order of the written files differed by machine. The sort is by entry name, not by full
  path, because the path separator differs by OS.
- `compress`: batch compression skips a file with `.compact` in its name and prints the number
  of skipped files. The original tool compressed its own output again, for example into
  `README.compact.compact.md`. Batch decompression (`-d`) still selects `.compact` files.
- `compress`: a directory without `--batch` exits 1 with a message. The original tool stopped
  with an `EISDIR` stack trace. In batch mode, a directory without `--pattern` exits 1 with a
  message (the original reported an `EISDIR` failure for the folder), and `--pattern` with a
  file in place of a directory exits 1 with a message (the original stopped with `ENOTDIR`).
  `--batch --pattern` without a directory searches the working folder, as before.
- `compress -d` for JSON renames the keys by structure. The original tool replaced each
  abbreviation everywhere in the text, so an abbreviation such as `n` also changed every `n` in
  other keys and in values (`"items"` became `"itemetadatas"`). Now a JSON object with a
  top-level object round-trips to a deep-equal value. The compact format does not change. The
  three JSON restore goldens now hold the correct output.
- `chunk merge` and `chunk status` check the manifest before they read or write a file. A chunk
  file name must be a plain file name: a name with `/`, `\`, `:`, or the name `.` or `..`, exits
  1. A 2.x manifest with an absolute `sourceFile` exits 1; a 1.x manifest can still hold one.
  When the source file is outside the parent folder of the chunk folder, `merge` exits 1 unless
  `-o <file>` names the target or `--yes` is given, and `status` exits 1 unless `--yes` is given.
  Before this fix, a manifest from another person could make `merge` overwrite any file and read
  any file into it. The manifest reader also checks the shape (version, `sourceFile`, `chunks`
  with `filename` and `hash`). A bad shape exits 1 with a message that starts with
  "invalid manifest", not with an internal Node error.
- `chunk merge` (K7): a JSON array or an invalid JSON file merges back to its original text.
  `split` writes such a file as one whole-file chunk (`_array` or `_invalid_json`), but `merge`
  read every JSON chunk as an object, skipped the chunk and wrote `{}` over the source file.
- `chunk` (K8): a split and then a merge of the unchanged chunks gives the source file byte for
  byte, for each file type. A property test runs this cycle on every chunk fixture: Markdown, a
  JSON object, a JSON array, invalid JSON, TypeScript, and the de3118a lexer fixture. Before
  this fix, the TypeScript merge dropped blank lines, plain block comments, the final newline
  and each top-level statement that is not a declaration (for example `console.log(main());` and
  `module.exports = ...`). The TypeScript splitter now puts each line of the file into one
  section: the text between two units goes to the earlier unit up to its last blank line, and a
  comment directly above a declaration goes to that declaration. A top-level statement becomes a
  section `_statement`. `export default`, `declare`, `export abstract class`, `const enum` and
  `declare module` are declarations. A JSON key chunk now holds the member text of the source as
  it is, and the manifest field `jsonLayout` holds the text around the members, so the JSON
  merge keeps the formatting, the number text and the key order. A manifest without
  `jsonLayout` merges by object, as before. Changed goldens: the TypeScript chunks, manifest,
  merged file and output; the JSON chunks `004-list.json` and `005-nested.json`, manifest,
  merged file and output.
- `chunk merge` (K7): merge does not write a result that is smaller than the file it replaces,
  or an empty result over a non-empty file, unless `--allow-shrink` is given. Without the flag,
  merge exits 1, writes nothing and makes no backup. A merge that loses text is more often a
  defect than an edit, and before this fix the loss was silent.
- `chunk merge` writes a CRLF source file back with CRLF line endings. `split` writes chunk
  files with LF line endings and records `"lineEnding": "crlf"` in the manifest when every line
  break of the source is CRLF; `merge` then writes CRLF again. Before this fix, a merge changed
  every line of a CRLF file. The field is optional and the manifest stays version 2.0.0: an LF
  file writes no field, and an older 2.0.0 reader ignores it. For a file with mixed line
  endings, `split` prints a warning, and the chunks and the merge use LF.
- `chunk`: an unknown flag (for example `--ouput`), a flag of another action, a flag without
  its value and a second file exit 1 with a message, and write nothing. The original ignored
  them: `-o` without a value wrote to the default folder, and a mistyped flag ran with the
  default settings. Flags can now come before the file.
- `chunk merge` keeps a `__proto__` key of a JSON object. The merge used `Object.assign`, so a
  `__proto__` key set the prototype of the result and the key was lost from the file.
- `chunk` (fix K1): the manifest stores `sourceFile` relative to the chunk folder, with `/`
  separators. You can move the source file and the chunk folder together, and `merge` still
  finds the source. The manifest holds no absolute path. `merge` and `status` print the
  resolved source path.
- `chunk` (fix K2): the manifest has no `createdAt` field. Two splits of one file give
  byte-identical manifests. `merge` and `status` print the `Created:` line only for an old
  manifest that has the field.
- `chunk` (fix K3): chunk hashes and the source hash are SHA-256 (64 hex digits). The old
  32-bit hash gave the same value for different texts, for example `Aa` and `BB`, so `status`
  and `merge` reported a changed chunk as unchanged.
- `chunk`: `split` writes manifest version `2.0.0`, because K1, K2 and K3 change the format
  that a 1.1.0 reader expects. The manifest file ends with one LF. `merge` and `status` still
  read a 1.1.0 manifest, with an absolute or a relative `sourceFile`, and compare its chunks
  with the old 32-bit hash. A manifest of another major version exits 1 with a message.
- `chunk`: invalid flag values exit 1 with a message and write no files. This applies to a
  `--type` other than `auto`, `markdown`, `json` or `typescript`, a `--level` that is not a
  number of 1 or more, and a `--max-lines` that is not a number of 0 or more. The original
  wrote chunk files named `...undefined` for an unknown type, ignored a NaN level or max-lines,
  and crashed on level 0. A directory given as the file or the manifest exits 1 with a message;
  the original crashed with `EISDIR`.
- `chunk split`: the merge hint names `repo-tools chunk merge`, not the old `chunker merge`.
