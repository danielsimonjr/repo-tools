# repo-tools

[Website](https://danielsimonjr.com/repo-tools/) · [Command reference](https://danielsimonjr.com/repo-tools/api/) · [Buy me a coffee](https://buymeacoffee.com/danielsimonjr)

`repo-tools` is one command-line tool with these subcommands for repositories:

| Subcommand | Job |
|---|---|
| `map` | Writes the dependency graph and the architecture reports of a TypeScript/JavaScript, Python, C#, Rust, C or C++ repository. |
| `depgraph` | The deprecated alias of `map` (through 2.x). |
| `check` | Checks the `## Verification` tables of Markdown documents against a fresh graph, and fails on drift. |
| `docs` | Measures the doc comments of TypeScript, JavaScript, Python, C#, Rust, Go, Java, Kotlin, C, C++, PHP and Ruby files, plans the missing ones, and gates the result. |
| `chunk` | Splits a large file into chunks, merges the chunks back, and shows which chunks changed. |
| `compress` | Writes a compact copy of a file for a model context, and restores it. |
| `query` | Answers structural questions from the graph of `map`, and writes two derived reports. |
| `clones` | Lists the functions of a TypeScript, JavaScript, Rust, C or C++ repository, and finds the functions that copy each other. |
| `ste` | Checks Markdown or docstring prose against Simplified Technical English. |
| `api` | Writes one Markdown (and HTML) reference page for each public export of a TypeScript repository, or checks that the pages are current. |
| `privacy` | Stops secrets, user paths and other private data before a commit or a push, and installs the git hooks that run the scan. |

Status: version 2.17.1.

- `map`, `check` and `query` read their settings from `repo-tools.config.json` in the root. The
  section of `map` is `map` (its old name, `depgraph`, is also read). `--config=<file>` makes any
  of the three read another file.
- `clones` reads its settings from the `clones` section of the same file. A flag overrides the
  file, and the file overrides the default.
- `api` reads its settings from the `api` section of the same file.
- `ste` reads its word limits from the `ste` section of the `repo-tools.config.json` in the working
  folder. The keys are `maxProcedural` and `maxDescriptive`. The flags `--max-procedural=<n>` and
  `--max-descriptive=<n>` override the file.
- `repo-tools depgraph` prints one deprecation line and runs `map`. It accepts the 1.x
  scan-scope flags (`--src`, `--tests`, `--exclude`, `--also-exclude`, `--all`,
  `--reachable-only`, `--include-tests`) with a warning, because they have no effect in 2.0.0.
  `map` exits 1 on them.
- `compress -d` restores JSON files only.

## Install

Install one of the two forms.

### npm package

The npm package needs Node 20 or later:

```sh
npm i -g @danielsimonjr/repo-tools
# or
bun add -g @danielsimonjr/repo-tools
repo-tools --version
```

### Compiled executable

The executable holds the tool and the Bun runtime. It needs no Bun, Node or `node_modules`.
The [GitHub release](https://github.com/danielsimonjr/repo-tools/releases/tag/v2.17.1) of the
current version holds the npm tarball and `SHA256SUMS`. The three compiled executables are
attached to the releases through `v2.12.0`. Download the file for your platform and
`SHA256SUMS` from one of those releases:

| Platform | File |
|---|---|
| Windows x64 | `repo-tools-windows-x64.exe` |
| Linux x64 | `repo-tools-linux-x64` |
| macOS arm64 | `repo-tools-darwin-arm64` |

Verify the file against `SHA256SUMS` before you run it:

```sh
# Linux
sha256sum --ignore-missing -c SHA256SUMS
# macOS: compare the output with the line of the file in SHA256SUMS
shasum -a 256 repo-tools-darwin-arm64
# Windows (PowerShell): compare the output with the line of the file in SHA256SUMS
Get-FileHash repo-tools-windows-x64.exe -Algorithm SHA256
```

On Linux and macOS, a downloaded file has no execute bit. The executable is not signed, so macOS
also marks a file that a browser downloads. Run these commands before the first run:

```sh
chmod +x repo-tools-linux-x64            # or repo-tools-darwin-arm64
xattr -d com.apple.quarantine repo-tools-darwin-arm64   # macOS only
```

## Run from source

Run the tool from source with Bun:

```sh
bun install
bun src/bin.ts --help
```

## Build an executable

The compiled executable is the main product: one file that holds the tool and the Bun runtime.
It needs no Bun, Node or `node_modules` on the machine that runs it.

Prerequisites: Bun 1.4.2 or later, and a clone of this repository.

1. Install the dependencies from the lockfile:

   ```sh
   bun install --frozen-lockfile
   ```

   Do this after every pull. The executable bundles the installed dependencies, so the build
   first compares `node_modules` with `bun.lock`. On a difference, the build stops with exit 1
   and names each package. A frozen install does not remove a package that `bun.lock` no longer
   names. When the build names such a package, remove `node_modules` and install again.

2. Compile the executable for this computer:

   ```sh
   bun run compile
   ```

   To compile for another platform, give the target:

   ```sh
   bun scripts/build.ts --compile --target bun-linux-x64
   ```

   The file goes into `bin/`. Use `--outdir <dir>` to choose another folder.

   | Target | File | Size (about) |
   |---|---|---|
   | `bun-windows-x64` | `bin/repo-tools-windows-x64.exe` | 108 MB |
   | `bun-linux-x64` | `bin/repo-tools-linux-x64` | 103 MB |
   | `bun-darwin-arm64` | `bin/repo-tools-darwin-arm64` | 84 MB |

3. Run the executable:

   ```sh
   bin/repo-tools-windows-x64.exe --version
   bin/repo-tools-windows-x64.exe map --root=path/to/repo
   ```

4. Test the executable, not only the source. The executable is the artifact that ships:

   ```sh
   bun run smoke -- bin/repo-tools-windows-x64.exe
   ```

`bun run build` writes a second channel, the Node bundle `dist/cli.js` (`node dist/cli.js --help`),
with the tree-sitter grammar files (`dist/*.wasm`) next to it.

## Reports

`repo-tools map` writes its reports into `docs/architecture/` under the root (`--out=<dir>`
names another folder; `--out=../reports` writes outside the root). Every file is generated: do
not edit it by hand. Run `repo-tools map` again to update it. Each Markdown report starts with
a "GENERATED FILE -- do not edit by hand" banner.

`map` never replaces a hand-written file. Before it writes a Markdown report, it reads the file
that exists at that path. If the file has no banner, `map` stops with exit 1, names the file, and
leaves it unchanged. A file with the banner is overwritten, and a missing file is written. To keep
a hand-written file in the output folder, skip its report with `--skip-report=<name,name>` or the
config key `map.skipReports`, for example `--skip-report=TEST_COVERAGE.md,test-coverage.json`.
The JSON and YAML reports carry no banner, so the check does not apply to them.

The census is the set of source files that git tracks (outside a git work tree, a pruned walk).
Map checks the census before it writes a Verification value. A source file that git does not track
and does not ignore stops `map` with exit 1, and nothing is written. Run `git add` for the file, or pass
`--census-ok` to write the values without it. The output then says how many files the counts
exclude.
The language with the most files decides how `map` reads the repository. `--language=<name>` or the
config key `map.language` chooses another one (`typescript`, `python`, `csharp`, `rust` or `cpp`). Input files never come
from the output folder. The duplicate allowlist, the duplicate baseline and the coverage policy
are in `docs/architecture/`, or at the path that the config gives. A repository that already has
its own allowlist must set `map.duplicateAllowlist` (the old key `depgraph.duplicateAllowlist`
is also read) to that file. Mathts has 283 allowlisted names. With the default path, the
duplicate gate fails on those names.

A literal relative `import()` is a graph edge. The Python `repo_map.py` records none. The parity
record in `docs/parity-2.0.0.md` gives the rules and the verdict.

| File | What it answers |
|---|---|
| `dependency-graph.json` | The core graph: each file by area, with its imports, exports and edges; the reachability; the cycle counts; and the statistics. |
| `file-inventory.json` | Where is each source file, and what is it? Package, area and disposition (reachable, build entry, test-only, orphan, test, tool, config, example, bench), and the links that the census did not follow. |
| `duplicate-symbols.json` | Which names do two or more files define? For TypeScript, also the classified lists. |
| `unused-analysis.json` | Which exports and files does nothing import? |
| `dependency-layers.json` | The subsystem view: the `src` files by module, the entry points, the layers and the cyclic components. |
| `DEPENDENCY_GRAPH.md` | How do the files and modules depend on each other? Per-file imports and exports, the dependency matrix, cyclic components (runtime and type-only), a Mermaid diagram, and statistics. |
| `dependency-graph.yaml` | `dependency-graph.json` as YAML. |
| `dependency-summary.compact.json` | A small summary of the graph, with short keys, to give to a model. |
| `FILE_INVENTORY.md`, `duplicate-symbols.md`, `unused-analysis.md` | The three JSON reports above, for a person to read. |
| `TEST_COVERAGE.md` | Which source files does a test load (directly, through a barrel, through a side-effect import, or by `import()`), and which files does no test reach? |
| `test-coverage.json` | The same coverage data, with the test-to-source map. |
| `package-export-surfaces.json` | Which names does each package export publicly? Not written for C#, C and C++. |

`docs/parity-2.0.0.md` records how these reports compare with the Python tool and with
depgraph 1.x.

`repo-tools query --emit` writes two more files into the same folder. They are also generated.

| File | What it answers |
|---|---|
| `dependency-reverse.json` | Which files import each file? The reverse edges of the graph. |
| `node-safety.json` | Which packages are browser-safe, which files import a `node:` builtin, and which of those files does the `.` entry of each browser-safe package reach? |

## Map a C or C++ repository

`repo-tools map` needs no config and no build for a C or C++ repository. The edges are the `#include` lines. A
header and its source file are one unit. The run prints the include folders that it uses, and it warns about each
quoted include that resolves to no file. The example uses a copy of `tests/fixtures/map/c-repo`:

```sh
repo-tools map
# Language: cpp; 9 source files; 6 roots
# Include folders (detected from the includes), with the includes that each one resolves: include (4), third_party (1)
# Includes: 6 in the census, 1 in other files of the repository, 3 standard, 1 external, 1 generated, 1 broken, 1 of a macro
# Vendored folder outside the census: third_party (1 files)
```

These keys of the `map` section in `repo-tools.config.json` change what the run reads. Each key is optional:

| Key | Meaning | Default |
|---|---|---|
| `includeDirs` | The include folders, in search order. | The folders of `compile_commands.json`, else the folders that the includes need. |
| `buildDirs` | The folders that can hold `compile_commands.json`, after the root. | none |
| `generatedHeaders` | The headers that the build makes. `*` stands for any text. | The names with a `.in` template. |
| `externalHeaders` | The headers of other libraries that the code includes with quotes. | none |
| `vendorDirs` | The names of the folders with vendored code. They are not in the census. | `thirdparty`, `third_party`, `3rdparty`, `vendor` and similar names |
| `headerFolders`, `sourceFolders` | The folder names that pair `include/a.h` with `src/a.cpp`. | `include`, `inc`; `src`, `source`, `lib` |
| `headerSuffixes`, `sourceSuffixes` | More file suffixes. | none |

`docs/design.md` (section 14.7) gives the rules and the limits.

## Check the documents against the graph

`repo-tools check --docs=<dir>` reads every `*.md` file of the folder. The check reads the
`## Verification` table of each document. Each row `| claim | value | source |` names a metric of
the graph (`totalFiles`, `orphanedFiles`, `runtimeCircularDeps` and so on). The value is the
number that the document states. The check builds the graph again, so a stale report cannot hide
drift. A relative `--docs` path is relative to the root. A row of another table is a claim too.
The table needs a `Value` column and a `Source` column. The `Source` cell holds exactly a graph
report and a metric, for example `dependency-graph.json`, `totalSourceFiles`. A count in a Key
metrics table cannot go stale while the gate passes.

```md
## Verification

| Claim | Value | Source |
|---|---|---|
| totalFiles | 243 | file-inventory.json |
```

```sh
repo-tools check --docs=docs/architecture
# check passed: every claim matches the graph (1 claim in 1 document).
```

When a value drifts, the exit code is 1, and standard error lists every problem, one per line:

```text
OVERVIEW.md: totalFiles claims 243 but actual is 244
```

A document passes without a check when one of its lines is exactly
`<!-- repo-map:no-verification -->`. The marker must stand alone on its line: a marker inside a
sentence, a code span or a table cell does not count.
`repo-tools map` writes that line at the top of each generated report. Every other gap is a
failure. A missing docs folder, a folder with no `*.md` file, a document without a Verification
section, and a section without a row are failures. An unknown claim name is a failure too. So is a
metric that the graph build declared unreliable. `docs/design.md` (section 15) gives the rules and the
differences from the Python tool. `docs/parity-check.md` records the comparison with that tool on
11 repositories.

## Gate the documentation comments

`repo-tools docs` reads the TypeScript, JavaScript, Python, C#, Rust, Go, Java, Kotlin, C, C++, PHP and Ruby files that git tracks. It
finds each function, class, interface, type alias and method, and the doc comment of each one. In
C# and Rust it also finds each struct, enum, trait and property. In TypeScript and JavaScript, the
option `--constants` adds the exported constants. Every run states which kinds it counted and how
many exports it did not check. It needs no Python, .NET or Rust toolchain on
the computer.

```sh
repo-tools docs scan .                      # writes docs/code-docs/COVERAGE.md and coverage.json
repo-tools docs check .                     # the gate: exit 1 on a MUST issue
repo-tools docs check . --constants         # also gate the exported constants (default: off)
repo-tools docs stub . --path=src/api       # a dry run: lists the stubs and writes nothing
repo-tools docs stub . --path=src/api --apply
repo-tools docs stub . --style=numpy --apply  # Python: google (default), numpy, rest
```

The stub style of a C# file is `xmldoc` (`/// <summary>`), and of a Rust file `rustdoc` (`///` with
`# Arguments` and `# Returns` sections). The stub style of a Go file is `godoc`: one `//` line that
starts with the name. The stub style of a Java file is `javadoc`, and of a Kotlin file `kdoc`. Both
write `@param` and `@return`. The stub style of a C or C++ file is `doxygen`. It writes a `@brief` line,
`@param` and `@return`. The stub style of a PHP file is `phpdoc` (`@param $x`). The stub style of a Ruby
file is `yard` (`#` lines with `@param x` and `@return`). A C or C++ header (`.h`, `.hpp`, `.hh`, `.hxx`) has
exported symbols. A source file (`.c`, `.cpp`, `.cc`, `.cxx`) has none, because the header is the contract.

The rules are:

| Rule | Tier | The rule |
|---|---|---|
| M1 | MUST | An exported symbol has a doc comment. A test file is exempt. |
| M2 | MUST | The doc comment has a summary line. |
| M3 | MUST | The doc comment names no parameter that the signature lacks. |
| M4 | MUST | The doc comment holds no `TODO:` marker. |
| M5 | MUST | A file uses one doc dialect: `google`, `numpy` or `rest` for Python, `tsdoc` or `jsdoc` for TypeScript, `xmldoc` for C#, `rustdoc` for Rust, `godoc` for Go, `javadoc` for Java, `kdoc` for Kotlin, `doxygen` for C and C++, `phpdoc` for PHP, `yard` for Ruby. |
| S2 | SHOULD | The summary ends with a full stop. |
| S5 | SHOULD | The doc comment does not repeat a type that the signature holds. |
| S6 | SHOULD | The prose follows Simplified Technical English (the rules of `repo-tools ste`). |

Only a MUST issue changes the exit code of `check`. A file that does not parse is also a failure,
because an unknown file is not a clean file. A repository with no source file fails too. So does a
repository with more files of another language (Swift, for example) than of all the languages
above together. The command names the language and exits 1.

### What the gate counts

`check` counts the exported declarations of the kinds in this table, and no other kind. A PASS means
that each exported symbol of a counted kind has a doc comment. A PASS does not mean that each
export has one.

| Language | Counted | Not counted |
|---|---|---|
| TypeScript, JavaScript | function, generator, class, abstract class, interface, type alias. With `--constants`: also `export const`, `export let` and `export var`. | enums, re-exports (`export { x } from`, `export { x }`, `export *`), namespaces, an ambient function, `export =`, a default export of an expression or of an anonymous function or class. A method is never exported, because its class is. |
| Python, C#, Rust, Go, Java, Kotlin, C, C++, PHP, Ruby | The kinds that `docs/design.md` (section 16.3) lists for each language. | The other declarations of the language. The run does not count them. |

Every run states its scope. The next block is the output of `check` on a repository of TypeScript files and
one Python file, with the option off:

```text
checked 72 file(s) via git ls-files
scope: counted 41 functions, 6 classes, 31 interfaces, 12 types
not checked (TypeScript, JavaScript): 49 constants (--constants adds 19 MUST issue(s)), 264 re-exports (out of scope: the declaration site carries the comment), 2 other exports (namespaces, ambient functions, default expressions, export =)
not counted: the skipped declarations of Python files
PASS -- 90/90 exported symbols documented, 0 MUST issues (not checked: 49 constants, 264 re-exports, 2 other exports; not counted: Python)
```

- `scope:` names the kinds that the percentage counts, with their numbers.
- `not checked` counts the exports of TypeScript and JavaScript files that the run did not read.
  Each export of such a file is in the counted kinds or in one of these counts. A language with no
  such count is named after `not counted`. The run does not claim that it skipped nothing there.
- The run states its scope on a failure, on a scan and with `--paths`. With `--paths`, the numbers
  are the numbers of the changed files.
- `scan` writes the same lines into `COVERAGE.md` (section "Scope") and the keys
  `exported_by_kind`, `not_checked`, `census_languages` and `not_counted_languages` into
  `coverage.json`. The key `not_checked` is `null` when no analyser kept a count.

A re-export is out of scope. `export { x } from './x'` and `export * from './x'` declare nothing:
the declaration is the place of the doc comment, and the gate reads the declaration there.

#### Exported constants

The option `--constants` puts the exported constants of TypeScript and JavaScript in scope. Each
name that an `export const`, `export let` or `export var` binds is a symbol of the kind `const`. It
needs a doc comment (M1), and the other MUST rules apply to it. One comment above a statement
documents each name of the statement. A constant that holds an arrow function or a function
expression has the parameters of that function, so M3 compares them with the `@param` lines. A
constant with another value (for example `memo(function C(props) {})`) has no signature, so M3
does not read its `@param` lines.

The option is off by default, so a new version of the tool does not turn a green gate red. The
line `not checked` shows the cost of the switch: `--constants adds 19 MUST issue(s)` is the number
of MUST issues that the constants give when the option is on. Turn the option on with the flag, or
with the key `constants` in `.code-docs.json`:

```json
{ "constants": true }
```

`--no-constants` turns the option off when the key turns it on. A flag wins over the key. A value
other than `true` or `false` in the key exits 2. The option applies to `scan`, `stub` and `check`,
also with `--paths` and `--paths-from`. With the option on, `stub` writes a stub above each
undocumented constant.

`stub` is a dry run until you pass `--apply`. Each stub holds the marker `TODO:`, so `check` fails
until you replace the stub with real prose. The command parses a file again after the change.
A file that would no longer parse stays unchanged. The command skips a file that is a link or
resolves outside the root, and it names the skipped file.

`--style=<style>` selects the form of the stubs: `tsdoc` (default) or `jsdoc` for TypeScript and
JavaScript, `google` (default), `numpy` or `rest` for Python. `--style=auto` follows the one dialect
of each file.

To gate a pull request and not the whole backlog, give `check` the changed files:

```sh
git diff --name-only origin/main... > changed.txt
repo-tools docs check . --paths-from=changed.txt
```

A `.code-docs.json` file excludes paths. The check uses the nearest file in the scanned folder or a
parent folder, up to the git root. An exclusion path is relative to the folder of its file. Each
entry needs a reason, and the output names each exclusion:

```json
{ "exclude": [ { "path": "assembly/", "reason": "AssemblyScript" } ] }
```

`docs/design.md` (section 16) gives the rules, the exit codes and the differences from the Python
tool. `docs/parity-docs.md` records the comparison with that tool on 9 repositories.

## Query the graph

`repo-tools query` answers questions from `dependency-graph.json` (and
`package-export-surfaces.json` for `is-public`). It parses no source file, so run
`repo-tools map` first. It reads each area of the graph, and a path that is not a file of the
graph exits 1. The examples use a copy of `tests/fixtures/depgraph/mono-repo`:

```sh
repo-tools map
repo-tools query dependents packages/core/src/math.ts
# packages/core/src/index.ts
# packages/core/src/worker.ts
# packages/core/tests/math.test.ts
repo-tools query symbol-users add
# packages/cli/src/main.ts
# packages/core/src/index.ts
# packages/core/tests/math.test.ts
repo-tools query is-public packages/core add
# PUBLIC: add is exported from packages/core
repo-tools query is-public packages/core double
# INTERNAL: double is not in the public export surface of packages/core
repo-tools query cycles
# 0 simple cycles
repo-tools query cycles --components
# runtime: 0 cyclic components
# type-only: 0 cyclic components
```

`query order` sorts the files of any language by the files that depend on them. The first row is the file that most
of the repository needs. `--units` gives one row for each header with its source file. `--status` joins a
tab-separated table of path and state, and puts the open files first:

```sh
repo-tools query order --limit=2      # the columns are separated by tabs
# path                         direct  transitive  needs  cycle  cycleSize
# packages/core/src/types.ts   2       5           0
# packages/core/src/math.ts    3       4           1
repo-tools query order --units --limit=20 --format=md
repo-tools query order --units --sort=headers   # the units that most others include, without their source files
repo-tools query order --status=port-state.tsv --done=done,checked
```

The browser-safety commands serve TypeScript/JavaScript only. A package is the folder above a
`src/index.ts` file (`.` for the root file). Each package is
browser-safe, unless `--node-runtime=<pkg,...>` or the config key `query.nodeRuntimes` lists it.
The `.` entry of a browser-safe package must not reach a file that imports a `node:` builtin:

```sh
repo-tools query node-safety
# packages/core: clean (the . entry reaches no node: code)
repo-tools query --check-browser-safety
# browser-safety check passed: the . entries of 1 browser-safe package reach no node: code.
repo-tools query --emit
# Written: docs/architecture/dependency-reverse.json (4 files)
# Written: docs/architecture/node-safety.json (0 node files, 0 leaks)
```

`--check-browser-safety` exits 1 on a leak. The query reads its reports from `--out`, else from
the config key `query.out`, else from `map.out`, else from `docs/architecture`. Run
`repo-tools query --help` for every option.

## Find the functions that copy each other

`repo-tools clones` lists the functions of a TypeScript, JavaScript, Rust, C or C++ repository. It finds the
functions that copy each other. The command only reads the repository. It writes files only when
you name an output folder.

```sh
repo-tools clones .                              # prints the summary and writes no file
repo-tools clones . --src=src --out=reports/clones
repo-tools clones . --min-nodes=30 --near=0.7
repo-tools clones path/to/crate --out=reports/clones   # a Rust crate: no package.json needed
repo-tools clones . --src=src --macros=MY_API,MY_CALL   # a C++ repository: name your export macros
repo-tools clones . --unreferenced --min-nodes=1         # add the unreferenced public functions
```

A function is a unit when it has a name and its body has at least 50 labels. A label is one node
of the body. Names, literals, types and comments give no detail, so a copy with other names still
matches. The command finds two kinds of result:

| Result | Meaning |
|---|---|
| Exact group | Units with the same label sequence. |
| Near pair | Two units that share enough runs of 6 labels. |

`--src=<path>...` names the folders to read. The default `auto` reads the files of the `src` area. For Rust,
`auto` reads the `src` folder of each crate (each `Cargo.toml`) and skips `target/`. The extension of a file picks
the language.

Rust units are `fn` items, methods of `impl` and `trait` blocks, nested functions and closures that `let` binds.
A unit is `exported` when it has any `pub` form (`pub(crate)` too). The command leaves out test code (`#[test]`,
`#[cfg(test)]`, and files below `tests/` or `benches/`) unless you pass `--include-tests`. A macro call keeps its
name and its tokens in the normal form (`docs/design.md`, section 17.9).

C and C++ units are function definitions: free functions, methods (in the class and out of line), constructors,
destructors, operators, templates, `extern "C"` functions and lambdas that a name holds. The container holds the
namespaces and the class. The normal form erases names, literals and types. It keeps `const`, `static`, how a value
passes (by value, by reference or by pointer) and the kind of a cast, so two alike bodies that differ in these are
not an exact group. A macro can break the grammar, so the reader hides the common shapes (an export macro, a CUDA
qualifier, a macro call with no semicolon, an unbalanced `#if` group). `--macros=<name>,<name>` and the config key
`clones.macros` name more. The summary counts the files and the functions with a parse error. The census leaves
vendored folders out (the key `map.vendorDirs`). A declaration in a header is no use of a name in the
`--unreferenced` list (`docs/design.md`, section 17.12).

`--unreferenced` adds a list of candidates: the public functions whose name occurs once in the whole text of the
repository (source, tests, bindings and documents). It is a hint for a dead-code audit and no proof.
`--out=<dir>` writes `inventory.jsonl` (one line for each unit) and `clones.json` (the groups and the
pairs) into a folder. Give the folder as a path relative to the root. Run `repo-tools clones --help` for every limit.

Exit codes: 0 when the run finished, even if it found no copy. 1 when the root holds no source file
to read. 2 on a usage error, a bad config file or a root that is not a folder.

The result is a list of candidates. Read both bodies of a pair before you change anything.

The command serves the owner of one repository during a refactoring. A score ranks the pairs of one run. Do not
compare counts or scores between repositories, settings or tool versions.

`docs/design.md` (section 17) gives the rules. `docs/parity-clones.md` records the comparison with the
prototype of the memoryjs audit, on memoryjs and on deepthinking-mcp. The record shows that the two parsers
agree. The record makes no claim about other repositories.

## Write the API reference

`repo-tools api` writes one page for each public export of a TypeScript repository. A page holds the call form,
the import line, the documentation comment and each signature. It also holds the public members, the examples and
a link to the source line.

```sh
repo-tools api .                        # writes docs/reference/ in Markdown
repo-tools api . --check                # writes nothing; exits 1 when a page is not current
repo-tools api . --html=site/reference  # also writes the website, in the style of the MathTS reference
```

The command uses the TypeScript compiler that the repository has installed. The version must be 7.1 or later.
`repo-tools` does not install a compiler. Install the dependencies of the repository first. A build is not
necessary.

Without settings, the one entry is `src/index.ts`. The `api` section of `repo-tools.config.json` names more:

```json
{
  "api": {
    "name": "Demo",
    "entries": [
      { "id": "demo", "entryFile": "src/index.ts" },
      { "id": "node", "entryFile": "src/node.ts", "subpath": "./node" }
    ],
    "categories": { "src/shapes/": "Shapes" }
  }
}
```

- A file `docs/reference/content/<entry id>/<export>.json` or `.md` holds hand-written content. It replaces the
  definition, the details, the examples or the links of the page. No run changes it.
- An export without a documentation comment gets the note "Unverified". The command never invents text.
- A re-export that does not resolve is an error. The pages never leave an export out without a message.
- The command deletes an old page only when the page has the generated marker. It refuses to replace a
  hand-written file.

To move from `api-docs-gen`, put its config in the `api` section, rename `siteOut` to `htmlOut` and remove
`description`. Delete the old HTML folder first, because its pages have no generated marker.

Run `repo-tools api --help` for every flag and setting. `docs/design.md` (section 18) gives the rules.

## Stop private data before a push

`repo-tools privacy` finds secrets, user paths, e-mail addresses, session URLs and denylisted
words. A global git hook runs it for every repository of the machine. A report line names the
file, the line and the rule. It never shows the matched value.

Install the hooks on a machine:

```sh
npm install -g @danielsimonjr/repo-tools
# or
bun add -g @danielsimonjr/repo-tools
repo-tools privacy hooks install
repo-tools privacy hooks status --root ~/Github
```

The install sets the global `core.hooksPath`. It refuses when that value names another folder.
Each hook runs the privacy command and then the repository's own hook of the same name.

A repository with a local `core.hooksPath` does not run the global hooks. `status --root` shows
each such repository as `UNGUARDED` and gives exit 1. Close the gap with `adopt`:

```sh
repo-tools privacy hooks adopt --root ~/Github --dry-run
repo-tools privacy hooks adopt --root ~/Github
```

A husky install sets the local value again. The repository is then `UNGUARDED` again. Run
`adopt` after each husky install. `hooks release --repo <path>` undoes an adoption.

Policy: a secret always blocks. Another finding blocks a push to a public remote and warns for a
private remote. An unknown visibility counts as public. Put the settings in
`~/.config/repo-tools/privacy.json`; the design document, section 10, lists each key. Accept a
reviewed finding in the tracked file `.privacy-accept`, one entry per line:
`<rule or category> <path glob> <reason>`. A secret entry must name one file.

A fork merges commits of a public upstream. Name the upstream as a baseline remote, so that a
push does not read those commits again:
`git config --local --add repo-tools.privacyBaselineRemote upstream`. The check uses the remote
only when its URL is a GitHub repository that is public now. The check reads the branch tips from
that repository, not from the local remote-tracking refs. In a merge, `check-staged` reads only a
line or a path that is new against `HEAD` and against every commit of `MERGE_HEAD`, also when no
baseline remote is set. An e-mail address on a domain that RFC 2606 or RFC 6761 reserves
(`.invalid`, `.example`, `.test`, `.localhost`, and `example.com`, `example.net` and
`example.org`, also their subdomains) is not a finding.

Verify the guard with a push that it must refuse. The test value has the shape of an npm token
and is not a real token. A secret blocks on every remote, also on a local one:

```sh
git init -q --bare /tmp/guard-remote.git && git clone -q /tmp/guard-remote.git /tmp/guard && cd /tmp/guard
printf "npm_%s\n" A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8 > leak.txt && git add leak.txt
git commit -q -m test --no-verify   # skip pre-commit, so that pre-push gets the test
git push origin HEAD:main           # refused: "leak.txt:1: secret-npm"; the remote stays empty
```

The `scan` command scans each tracked file and each commit message, for CI:
`repo-tools privacy scan .`

## Develop

| Command | Job |
|---|---|
| `bun test` | Runs the unit tests. |
| `bun run typecheck` | Runs the TypeScript type check. |
| `bun run lint` | Runs the lint and format check. |
| `bun run build` | Writes the Node bundle `dist/cli.js`. |
| `bun run compile` | Writes the compiled executable for this platform into `bin/`. |
| `bun run smoke -- <command...>` | Runs the smoke test against one way to run the tool. |
| `bun run privacy` | Runs the privacy check on the tracked files and the commit messages. |
| `bun run hooks` | Sets the local hooks folder `.githooks`: `pre-commit`, `commit-msg` and `pre-push` run the privacy check. |
| `bun run audit:ledger` | Reverts each fix of `docs/fix-ledger-2.0.0.md` in a scratch copy and checks that a test of that fix fails. |
| `bun run mutants:privacy` | Breaks each fail-open guard of `src/privacy` in a scratch copy and checks that a test fails an assertion. `-- --check` runs no test. |
| `bun run compare:docs` | Compares two `docs scan` reports, writes a parity row, or gives a cause to each unparsed file. |
| `bun run check:design` | Finds each reference to a section of `docs/design.md` that has no heading with that number. |

## Documentation

Run `bun run tools:deps` to refresh the [architecture reports](docs/architecture/) from the local source.
The census includes tests. The alias `bun run tools:deps:full` writes the same reports.

| Document | Contents |
|---|---|
| [docs/architecture/OVERVIEW.md](docs/architecture/OVERVIEW.md) | The project, its metrics and its layout. |
| [docs/architecture/ARCHITECTURE.md](docs/architecture/ARCHITECTURE.md) | The layers, the key decisions, the build and the test strategy. |
| [docs/architecture/COMPONENTS.md](docs/architecture/COMPONENTS.md) | Each module, with the real signatures of its exports. |
| [docs/architecture/DATAFLOW.md](docs/architecture/DATAFLOW.md) | One run of each subcommand, step by step. |
| [docs/architecture/API.md](docs/architecture/API.md) | The commands, the flags, the config keys, the exit codes and the report files. |
| [docs/architecture/FILE_INVENTORY.md](docs/architecture/FILE_INVENTORY.md) | Every source file with its area and disposition. Generated. |
| [docs/architecture/TEST_COVERAGE.md](docs/architecture/TEST_COVERAGE.md) | The source files that a test imports. Generated. |
| [docs/architecture/DEPENDENCY_GRAPH.md](docs/architecture/DEPENDENCY_GRAPH.md) | Who imports whom. Generated. |
| [docs/architecture/unused-analysis.md](docs/architecture/unused-analysis.md) | Files and exports with no importer. Generated. |
| [docs/architecture/duplicate-symbols.md](docs/architecture/duplicate-symbols.md) | Names that more than one file defines. Generated. |
| [docs/design.md](docs/design.md) | The design of each subcommand, section by section. |

Run `repo-tools check . --docs=docs/architecture` to compare the numbers in these documents with the code.

## Design

`docs/design.md` describes the modules, the output rules, the config, the extension contract,
the privacy check and the verification. Its section "The 2.0.0 engine" describes `map`.

## License

MIT. See `LICENSE`.

Third-party notices: `NOTICE` holds the licence of mintlify/writer (MIT), from which parts of
`repo-tools docs` derive.
