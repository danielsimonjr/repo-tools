<!-- repo-map:no-verification -->
<!-- This document is the design; it makes no claim about the graph of this repository. -->

# repo-tools design

This document describes the design of `repo-tools`. It tells a maintainer what the tool
does, how the code is divided, which rules keep the output stable, and which checks prove the
product. The text follows ASD-STE100 Simplified Technical English.

Sections 1 to 13 describe version 1. Section 14 describes the 2.0.0 engine (`repo-tools map`),
which replaces the `depgraph` pipeline. Where the two differ, section 14 applies to 2.0.0.
Section 15 describes `repo-tools check`, the drift gate of the architecture documents. Section 16
describes `repo-tools docs`, which measures and gates the documentation comments of the source.
Section 18 describes `repo-tools api`, which writes the API reference.
Section 17 describes `repo-tools clones`, which lists the functions of a repository and finds the
functions that copy each other. The current release has eleven subcommands: `map`, `depgraph`,
`check`, `docs`, `chunk`, `compress`, `query`, `ste`, `clones`, `privacy` and `api`. The README lists
each one.

## 1. Purpose

Several repositories kept their own copies of the same repository tools. The copies drifted: a fix
in one copy did not reach the others. `repo-tools` replaces the copies with one tool, one source
and one test suite.

Version 1 of the tool had five subcommands:

| Subcommand | Job |
|---|---|
| `depgraph` | Writes the dependency graph and the architecture reports of a TypeScript tree. |
| `chunk` | Splits a large file into chunks, merges the chunks back, and shows which chunks changed. |
| `compress` | Writes a compact copy of a file for a model context, and restores a compact JSON file. |
| `query` | Answers structural questions from the `depgraph` reports, and writes two derived reports. |
| `ste` | Checks Markdown or docstring prose against Simplified Technical English. |

## 2. Distribution

The tool ships in two forms.

1. **Compiled executable (primary).** `bun build --compile` makes one file that holds the tool and
   the Bun runtime. The targets are `bun-windows-x64`, `bun-linux-x64` and `bun-darwin-arm64`. The
   executable needs no Bun, Node or `node_modules` on the computer that runs it.
2. **Node bundle (secondary).** `dist/cli.js` is one ESM file for Node 20 or later. It bundles all
   third-party code, js-yaml included. `package.json` lists that code in `devDependencies` only, so
   the npm package has no runtime dependencies. `NOTICE` carries the licence text of the code that
   needs it (section 11.1).

Both forms bundle the installed `node_modules`. Thus the build first compares `node_modules` with
`bun.lock` (`scripts/lockcheck.ts`). On a difference, the build stops with exit 1 and names each
package. A frozen install does not remove a package that the lockfile no longer names, so a stale
package can stay after a correct install. Without the check, the build succeeds and the artifact
fails.

## 3. Module architecture

Each module has one job. `src/cli.ts` calls the subcommand modules. A subcommand module does not
call `src/cli.ts`.

| Module | Job |
|---|---|
| `src/bin.ts` | The process entry. Calls `src/cli.ts` with the process arguments and streams. |
| `src/cli.ts` | Reads the subcommand, calls its module, and prints the help and the version. |
| `src/config.ts` | Reads `repo-tools.config.json`. Merges the flags, the config file and the defaults. Checks each value. |
| `src/io.ts` | Writes each output with LF line endings and one trailing LF. |
| `src/sort.ts` | Compares strings by UTF-16 code unit. No module uses `localeCompare`. |
| `src/mask.ts` | Replaces comment and string text with spaces (offsets and lines stay), and removes comments. It is the one copy of this code. A `/` after `++` or `--` is division. A `/` after `if`, `while`, `for` or `with` is a regular expression. |
| `src/map/command.ts` | Runs `repo-tools map`: the graph, the reports and the gates. `depgraph` is the alias. |
| `src/map/discovery.ts` | The census, the language, the area and the disposition. The skip list is not process state. |
| `src/map/parsing.ts`, `grammars.ts` | Reads imports and exports. A literal relative `import()` is an edge. |
| `src/map/graph.ts` | Joins discovery, reading and resolution, then sets reachability. |
| `src/map/artifacts.ts`, `layers.ts`, `reports.ts` | Writes the core graph, the inventory, the unused analysis and the subsystem view. |
| `src/depgraph/args.ts` | Reads the `map` flags. An unknown flag or a bad value stops the run. |
| `src/depgraph/dirlist.ts` | Lists a folder in sorted order. |
| `src/depgraph/exclude.ts` | The default skip names, and a walk that builds a fresh skip set on each call. |
| `src/depgraph/description.ts` | Reads a JSDoc summary and a fallback description. |
| `src/depgraph/workspaces.ts` | Finds npm, Yarn and pnpm workspaces, and structural workspaces. |
| `src/depgraph/paths.ts` | Makes every path POSIX and relative to the root. |
| `src/depgraph/resolver.ts` | Finds the file of a specifier: `.js` to `.ts`, `dist/` to `src/`, and `package.json` `exports`. |
| `src/depgraph/roots.ts` | Finds the reachability roots: exports, `bin`, scripts and build configs. |
| `src/depgraph/analysis.ts`, `cycles.ts` | Reachability, unused files and exports, statistics, and cyclic components. A package-name edge is included. |
| `src/depgraph/coverage.ts` | Which source files a test reaches, through barrels and side-effect imports too. |
| `src/depgraph/duplicates.ts` | Names that two or more files define, their classes, and the duplicate gate. |
| `src/depgraph/api-surface.ts` | The per-export facts report (`--api-surface`). |
| `src/depgraph/extensions.ts` | Loads the repository-local extensions and runs their hooks. |
| `src/depgraph/reporters/*` | One module per report file, and the generated-file banner. |
| `src/check/*` | `repo-tools check`: the claims parser, the metrics of a fresh graph, the verdict and the command (section 15). |
| `src/docs/*` | `repo-tools docs`: the analysers of Python and TypeScript, the rules, the report, the stub writer and the command (section 16). |
| `src/clones/*` | `repo-tools clones`: the settings, the function units, the normaliser, the clone detector, the report and the command (section 17). |
| `src/api/*` | `repo-tools api`: the settings, the compiler loader, the extractor, the hand-written content, the Markdown and HTML writers and the command (section 18). |
| `src/query/*` | Reads the `map` reports and answers each query. `safety.ts` holds the browser-safety check. |
| `src/chunk/*` | The `split`, `merge` and `status` actions, one splitter per file type, and the manifest. |
| `src/compress/*` | One compressor per format, the legend, and the JSON restore. |

The core holds no fixed path of one consumer repository. A feature that only one repository uses
goes into an extension in that repository (section 6).

## 4. Output rules

Every `depgraph` report obeys four rules. The rules make two runs on the same tree give the same
bytes, on every operating system.

- **R1.** A file ends with one LF. No file has CR characters.
- **R2.** A Markdown report starts with the generated-file banner. The banner names the command
  that makes the file again.
- **R3.** A report has no timestamp and no date field.
- **R4.** Every path is POSIX and relative to the root.

Two more rules keep the order stable:

- Every sort compares UTF-16 code units (`src/sort.ts`). A locale sort gives a different order on
  a different computer.
- Every directory listing is sorted before use. NTFS lists names in a case-insensitive order; other
  file systems do not.

Standard output and standard error show the root as `<root>`, never as an absolute path.

## 5. Config

The config file is `repo-tools.config.json` at the root, or the file of `--config=<path>`. The file
has a `depgraph` section, a `query` section, a `clones` section and an `ste` section. The order of
precedence is: a flag, then the config file, then the default. The `ste` command has no root: it
reads the file in the working folder.

The tool refuses a config file with an unknown key, a value of the wrong kind, or invalid JSON. A
misspelled key otherwise has no effect and gives no sign of it.

Every path in the config file and in a path flag is relative to the root. An absolute path stops
the run with exit 1, except in `--root`. This rule keeps user paths out of the reports and the
messages.

| Section | Keys |
|---|---|
| `depgraph` | `src`, `tests`, `out`, `exclude`, `alsoExclude`, `strictOrphans`, `dispatchCalls`, `duplicateAllowlist`, `duplicateBaseline`, `coveragePolicy`, `regenerateCommand`, `verificationMarker`, `extensions`, `skipReports`, `apiSurface` (`out`, `entry`, `stabilityTags`), `language`. For C and C++ (section 14.7): `headerSuffixes`, `sourceSuffixes`, `vendorDirs`, `includeDirs`, `buildDirs`, `generatedHeaders`, `externalHeaders`, `headerFolders`, `sourceFolders` |
| `query` | `out`, `nodeRuntimes`, `doneStates` |
| `clones` | `src`, `out`, `minNodes`, `shingleLength`, `nearThreshold`, `containmentThreshold`, `containmentMinShingles`, `rareShingleLimit`, `minSharedShingles`, `parseErrorList` |

### 5.1 The dispatch calls

`depgraph.dispatchCalls` is a list of call names. The name `map` is the new name of the section, and
`map.dispatchCalls` has the same meaning. The duplicate report of a TypeScript repository uses the list
to find a typed-dispatch registration: `export const NAME = call(...)`, where `call` is a name of the list.

- A call name is an identifier, or identifiers joined by dots, for example `defineTyped` or
  `registry.define`. A call can have type arguments (`call<X>(...)`).
- The default list is `["mathTyped"]`. With the default, the reports are the same as in version 2.3.0.
- Two or more files that register the same name through a listed call get the tag `DISPATCH_VARIANT`.
  The tag is not a merge target. `runtimeDuplicates` and `typeDuplicates` count `TRUE_DUPLICATE` only.
- An empty list switches the tag off. Such registrations are then `TRUE_DUPLICATE`, and the report says
  that the tag is never set.
- The note in `duplicate-symbols.json` and the text in `duplicate-symbols.md` show the names of the listed
  calls. The default list gives the text of version 2.3.0 byte for byte.
- `repo-tools check` reads the key like `repo-tools map`, so the measured counts of the two commands agree.

## 6. Extensions

An extension is a `.mjs` module in the consumer repository. `depgraph.extensions` names the modules,
relative to the root. They load in config order. The default export has this shape:

```text
{
  name: string,
  preflight?(ctx: { root, config, mask }): void | Promise<void>,
  report?(ctx: { root, config, mask, graph, write(relPath, text) }): void | Promise<void>
}
```

- `preflight` runs before the first write, in the modes that write. `--check-census` and
  `--check-duplicates --no-regen` run no hook.
- `report` runs after the analysis. `graph` is a frozen copy of the analysis result.
- `mask` gives the functions of `src/mask.ts`, so an extension keeps no copy of its own.
- `write` writes a file in the output folder, and applies rule R1. `write` refuses an empty
  path, an absolute path, and a path out of the output folder. `write` also refuses a symbolic
  link inside the output folder that points outside it.
- A hook that throws, or a module that does not load, stops the run with exit 1. The message names
  the extension.
- `--no-extensions` loads no extension.

## Overwrite guard

`writeReport` in `src/io.ts` is the one write function of every report. When the new text is a
generated Markdown report (it holds the banner) and the file at the path exists, is not empty and
has no banner, `writeReport` throws and writes nothing. The run exits 1. The message names the
file and the two ways out: `--skip-report=<name>` and `map.skipReports`. `writeReport` writes
nothing for a skipped name. The match is on the file name. Reports that map wrote before the
refusal stay on disk; they are generated files.

**`ctx.write` is a convenience boundary, not a security boundary.** An extension is trusted code of
the repository. An extension can call the file system directly, as any repository script can.
`write` makes the correct path easy. `write` does not stop an extension that writes to another
place. Review an extension as you review any other code in the repository.

## 7. The query subcommand

`repo-tools query` reads `dependency-graph.json` and `package-export-surfaces.json`. It parses no
source file, so `repo-tools depgraph` must run first. A missing report stops the run with exit 1,
and the message says to run `repo-tools depgraph`.

| Form | Answer |
|---|---|
| `query dependents <file>` | The files that import `<file>`. |
| `query symbol-users <symbol>` | The files that import `<symbol>`. |
| `query is-public <pkg> <symbol>` | Is `<symbol>` in the public export surface of `<pkg>`? |
| `query node-safety [pkg]` | The `node:` imports that the `.` entry of a browser-safe package reaches. |
| `query cycles` | The cyclic components, runtime and type-only. |
| `query order` | Every file or unit, sorted by the files that depend on it (section 7.1). |
| `query --emit` | Writes `dependency-reverse.json` and `node-safety.json`. |
| `query --check-browser-safety` | Exits 1 when the `.` entry of a browser-safe package reaches `node:` code. |

Every package is browser-safe, unless `--node-runtime=<pkg,...>` or `query.nodeRuntimes` lists it.
The derived reports obey rules R1 to R4.

### 7.1 The order report

`repo-tools query order` answers the question: which file do the most files need? The report serves each language,
because it reads only the edges of the graph. A port of a repository starts at the first row.

| Column | Meaning |
|---|---|
| `path` | The file, or the unit with `--units`. |
| `direct` | The number of files that import it. |
| `transitive` | The number of files that import it, also over other files. |
| `throughHeaders` | With `--units` in C and C++: the number of units that reach it over include lines only. |
| `needs` | The number of files that it imports, also over other files. |
| `cycle`, `cycleSize` | The number of its cyclic component, and the number of members. Component 1 is the largest. |
| `status`, `openNeeds` | With `--status`: its states, and the number of files that it needs and that are open. |

- The rows sort by `transitive`, then by `direct`, then by path. `--sort=<key>` changes the first key. The key `headers`
  sorts by `throughHeaders`, then `transitive`, then `direct`. The key `direct` sorts by `direct`, then `transitive`,
  then `throughHeaders`. The path ends each order. `--sort=headers` is an error without `--units`, and with `--units` on a
  graph that has no units, because the report has no `throughHeaders` column then. With `--status`, the open rows
  come first in any key.
- The members of a cycle reach the same files, so they have the same `transitive`. `throughHeaders` separates them.
  The count follows include lines only, and never goes from a header to its source file. These units are the ones
  that the compiler reads again after a change of the header.
- The report counts the files of each area, so a test or an example counts as a dependent.
- `--units` joins a header with its source file (section 14.7). In a graph without units, each file is a unit, and
  the run says so.
- `--limit=<n>` writes the first rows. `--format` is `tsv` (the default), `json` or `md`.
  In `tsv` and `md`, a tab, a line end and a carriage return in a cell are written as `\t`, `\n` and `\r`, so each
  row stays on one line. In `md`, a pipe is written as `\|`.
- `--status=<file>` reads a tab-separated table of path and state. The first column is the path, and the
  second one is the state. A header line can name other columns (`path`, `file` or `unit`; `state` or `status`). A path can
  name a file or a unit. The open rows come first. A row is open when it has no state, or a state that is not in
  `--done` or `query.doneStates` (the default is `done`). A unit is open while one of its states is open. A path that
  is not in the graph gives a warning. A path that the table lists twice with two states is an error (exit 1) that
  names the path. The same state twice is no error.

## 8. chunk and compress

`chunk split` writes the chunks of a Markdown, JSON or TypeScript file and a manifest.
`chunk merge` writes the file again from the chunks. The manifest holds relative paths and the
SHA-256 of each chunk. The merge refuses these cases, unless a flag permits them:

- a target out of the parent folder of the chunk folder (`--yes`);
- a result smaller than the file that it replaces (`--allow-shrink`).

The merge always refuses a chunk that is a symbolic link, a junction or a folder. The merge also
refuses a chunk whose real path is out of the real chunk folder. No flag permits these cases.

A split followed by a merge gives the input bytes.

`compress` writes a compact copy of a file for a model context. `compress -d` restores JSON only
in version 1. The restore keeps the source text of each number, so a restored value equals the
input value. A runtime without JSON source-text access (Node 20) cannot keep every number. There,
the restore stops with exit 1 when a number would change, and the message gives its JSON path.
`-d` on another format stops with exit 1 and writes no file. `-d` does not write over a file
without `--yes`.

## 9. The ste subcommand

`repo-tools ste` checks prose against the part of ASD-STE100 that a tool can decide. The rules
cover sentence length, wordy forms, ambiguous references and the passive voice with an agent. The
tool cannot judge the approved dictionary, because that dictionary is licensed.

One rule module (`src/ste/rules.ts`) holds the rules. Two harnesses apply the rules:

- the **Markdown harness** (`src/ste/markdown.ts`, the default mode) is a gate. A finding gives
  exit 1.
- the **docstring harness** (`src/ste/prose.ts`, `--prose <file>`) gives advice. The exit code
  is 0.

The two harnesses came from two skills, and they apply the same rules in different ways. Each row
below comes from a run of both harnesses on the same text.

| Behavior | Markdown harness | Docstring harness |
|---|---|---|
| Input | A Markdown file, or each `.md` file below a folder | One docstring |
| Text removed first | Fences, tables, headings, quotes, HTML comments, frontmatter, `- Not:` lines, link targets | Tag lines (`@param`), section headers (`Args:`), doctest lines, rules, fences |
| Code-like tokens | The port removes the code-like tokens before the wordy, ambiguous and passive rules. Each code span counts as one word for the sentence limit | Removed before the wordy rule only |
| A backticked agent (`` by `parse` ``) | Not an agent: no passive finding | An agent: a passive finding |
| Sentence limit | 20 words for a numbered step or a check box, 25 for other text | 20 words |
| A list of identifiers | Not measured against the sentence limit when it has no prose word: only inline code, commas, `and` or `or` | Measured like any sentence |
| A word | A token with a letter or a digit | Any token (a lone `-` counts) |
| A wordy form | Lower case only; each occurrence, with its line | Any case; one finding per form |
| Passive and ambiguous | Each match, with its line | The first match per sentence |
| A paragraph | Wrapped lines join; each list item is its own paragraph | The whole docstring is one text |

The Markdown harness is a port of `ste_check.py` from the architecture-docs skill. The docstring
harness is a port of `code_docs/ste.py` from the code-docs skill. The two skills kept identical
copies of the rules. On a real corpus of Markdown files, the port and `ste_check.py` give the
same findings, byte for byte. The CHANGELOG records the measurement. The port differs from
`ste_check.py` in these ways only:

- **File order.** The port sorts the paths in code-unit order on every operating system. Python
  sorts them without case on Windows, so its order on Windows is different.
- **A file that is not UTF-8.** The port stops with exit 2 and names the file. Python stops with a
  traceback.
- **File selection.** The port reads a file whose name ends in `.md` on every operating system. A
  folder with a `.md` name is not a file, so the port does not read it.
- **The usage text** names `repo-tools ste`.
- **Identifier lists.** The port does not measure a list of identifiers with no prose word against
  the sentence limit. The Python checker has no such rule.
- **Two options.** `--require=<path>` and `--since=<rev>` do not exist in `ste_check.py`. A run
  without the two options gives the output of the Python tool, apart from the identifier-list difference above.

### 9.1 The options of the Markdown mode

- `--require=<path>` states that the gate must cover a file. The option repeats. The run exits 2 when
  the file does not exist. The run also exits 2 when it did not examine the file, for example
  because the paths of the run do not include it. A file that the run skips as a historical record
  counts as examined. A document that someone deletes inside a folder that still exists gives no
  finding. A gate that lists its required documents catches that deletion.
- `--since=<rev>` keeps only the findings on the lines that the working tree adds or changes since
  the commit `<rev>`. The module `src/ste/since.ts` reads these lines from `git diff -U0 <rev>`, so
  committed, staged and unstaged edits all count. A file that is not in `<rev>` counts in full.
- A sentence-length finding names the first line of its paragraph. It counts when any line of the
  paragraph is in the set. A deletion inside a paragraph also counts for that paragraph, because
  the remaining text can form a longer sentence. A deletion between two paragraphs counts for
  neither paragraph.
- The totals line gives the number of findings that `--since` hides. A folder outside a git work
  tree gives exit 2. A revision that git cannot resolve gives exit 2. A value that starts with a
  dash is not a revision.

## 10. Privacy check

The repository is public, and its source came from private repositories. The privacy check
runs on every push and on every pull request. It scans each tracked file and each commit message.
The job fails on one finding.

| Rule | Finds |
|---|---|
| Windows user path | a drive letter followed by the `Users` folder, with either separator |
| POSIX home path | a path in the `home` folder of Linux or the `Users` folder of macOS |
| Private name | a word token whose SHA-256 is in `scripts/privacy-denylist.sha256` |
| Session URL | a link to a coding-agent session |
| Email address | an address, except a `noreply` address and an address on a domain that RFC 2606 or RFC 6761 reserves (`.invalid`, `.example`, `.test`, `.localhost`, `example.com`, `example.net`, `example.org`, and their subdomains) |
| Tracked binary | a tracked executable, or a file larger than 5 MB |
| Stale entry | an entry of the accept-list that accepts no finding |

The check prints the file, the line and the rule. It never prints the matched value. A self-test
puts one finding per rule into the checker, and it fails the job when a rule does not fire. A
checker that cannot fail is not a check. The `commit-msg` hook runs the same check before a commit
exists.

**The history is fixed, so the check has an accept-list.** A commit message cannot change after a
merge. A new commit therefore cannot clear a finding in an old message. `scripts/privacy-accepted.txt`
records a reviewed finding of that kind. One entry holds a full commit sha, one finding kind, one
line of the message and a reason. The entry accepts that finding only. The list has no prefix, no
wildcard and no whole-commit waiver. The list never accepts a finding in a tracked file. An entry
that accepts no finding fails the job, so the list cannot outlive the history that it describes.
The check prints each accepted finding with its reason.

**The denylist hides names only from a reader, not from a guesser.** The list holds SHA-256
hashes, so the repository does not publish the names that it protects. But a hash of a short word
is an oracle. A person who guesses a name can hash the guess and find the hash in the list. The
list therefore protects against a casual reader and against an accidental leak. The list does not
keep a name secret from a person who already suspects the name. Do not put a secret value (a key, a token or a
password) on the list. A secret must never be in the repository in any form.

### 10.1 The shipped command

The check is the command `repo-tools privacy`. The code is in `src/privacy/`. The command runs
under plain node and has no runtime dependency. `scripts/privacy-check.ts` holds no rule. It runs
the command with the config of this repository, `scripts/privacy-config.json`.

| Command | Scans |
|---|---|
| `scan [path]` | each tracked file and each commit message (CI) |
| `check-staged` | the added lines and the new paths of the staged diff (`pre-commit`) |
| `check-msg <file>` | one commit message file (`commit-msg`) |
| `check-push <name> <url>` | the commits that the push adds (`pre-push`) |

`check-push` reads the pre-push lines from stdin. It scans the added lines, the new paths and the
message of each commit that no remote-tracking ref of the remote holds. Content that the remote
already holds is the baseline. Thus an old finding never blocks a new push, and no baseline file
is necessary. The command compares a merge commit with each parent: only a line that is new against every
parent counts. A delete scans nothing. An annotated tag also gets a scan of its message.

**The baseline of a fork.** A fork merges commits of its upstream. The remote of the fork does not
hold those commits, so `check-push` reads them. The local git config key
`repo-tools.privacyBaselineRemote` names a baseline remote, and the key can have many values:
`git config --local --add repo-tools.privacyBaselineRemote upstream`. The key is read from the
local config only: a tracked file cannot set the key.

The check asks the baseline repository itself and does not trust the local copy of its state:

1. The URL of the remote must be a GitHub repository. A remote at a local path is never a baseline.
2. The visibility provider must answer `public` now. The check does not read the visibility cache
   for a baseline. An old "public" answer would make the guard weaker.
3. `git ls-remote --heads` gives the branch tips of the repository. The check keeps each tip that
   the fork also holds.

A commit that a kept tip holds is public already, so `check-push` counts the commit as held. A
remote-tracking ref of the baseline remote is not proof. A ref of the fork can point at a commit
that the public repository does not hold. When a step fails, the remote gives no baseline, and the
check prints the name and the reason on stderr.

In a merge in progress, `check-staged` counts a line or a path only when it is new against
`HEAD` and against every commit of `MERGE_HEAD`, as `check-push` reads a merge commit. This holds
also when no baseline remote is set. Each parent is compared on its own, never with git's
combined diff. A file that is binary in a merged commit keeps each staged line.

### 10.2 Rule categories

| Category | Rules |
|---|---|
| `secret` | GitHub, npm, Anthropic, OpenAI, AWS access key id, Google API key, Slack, PEM private key header, high-entropy assignment |
| `user-path` | `windows-user-path`, `posix-home-path` (Git Bash and WSL forms included) |
| `email` | `email` |
| `session-url` | `session-url` |
| `denylist` | `denylist`, `accepted-stale` |
| `binary` | `binary` (`scan` only, and a new `.exe` path) |
| `unscanned` | `unscanned`: content over a limit (hooks); blocks by default |

Each provider rule has a fixed prefix and a fixed length or alphabet. The generic rule fires only
on a value of 20 or more characters, with letters and digits, and 3.5 or more bits of entropy per
character. These shapes are not rules, because their false-positive rate is high: an AWS secret
access key alone, a JWT, a bare hex or base64 string, and an OpenAI key without its fixed marker.

### 10.3 Config

One JSON file holds every setting. The command finds it in this order: `--config`, then the
variable `REPO_TOOLS_PRIVACY_CONFIG`, then `<home>/.config/repo-tools/privacy.json`. Each number
has one default in `DEFAULT_PRIVACY_CONFIG`. A missing file gives the defaults. A file that exists
but does not parse gives exit 2, and the hook refuses the commit or the push.

### 10.4 Exceptions

The config holds the allowed e-mail patterns, the owner names that a GitHub URL may hold, and the
attribution entries. By default, the attribution entries accept a person name and an e-mail
address in `LICENSE*`, `NOTICE*` and `COPYING*`, and in the `author`, `owner`, `repository`,
`bugs` and `homepage` fields of a JSON manifest. The code holds no user name and no machine name.

A repository accepts a reviewed finding in the tracked file `.privacy-accept`. One entry holds a
rule or category, a path glob and a reason. A `secret` entry must name one file: a glob with a
wildcard is an error.

### 10.5 Policy

A `secret` finding always blocks. Another finding blocks when the remote is public, and warns when
the remote is private. A warning prints on stderr and gives exit 0. The visibility comes from a
provider command in the config. The default is `gh api repos/{owner}/{repo} --jq .visibility`. A
cache file keeps each answer for a time to live. An unknown visibility counts as public, so the
check fails closed. A remote that is a local path gets `localRemoteVisibility` (default private).

The cache keeps the two answers for different times. A "public" answer keeps for
`visibilityCacheSeconds` (default one day). A "private" answer keeps for
`visibilityCachePrivateSeconds` (default 300 s; 0 keeps no "private" answer). An unknown answer is
never kept. Invariant: a stale cache can only make the guard stricter. It can make the guard weaker
only inside the short "private" window.

The pre-push hook passes the URL that git gives as the second argument. That URL is the push URL,
after `pushurl` and `insteadOf`. Thus the check judges the repository that receives the push.

### 10.7 Limits and errors

Content over a limit never counts as clean:

- The hook reads text from the diff, with no line limit and no file limit. A secret in a large file
  or on a long line is found.
- Git marks a file as binary when it holds a NUL byte. For a binary file that a commit adds or
  changes, the check reads the blob. It scans the printable runs of 4 or more characters with
  every rule.
- A binary blob larger than `maxFileBytes` gives an `unscanned` finding. The default policy of
  `unscanned` is `block`.
- A diff larger than `maxDiffBytes` stops the check with exit 2, and the hook refuses.

An error in a check gives exit 2 and one line on stderr, and the hook refuses. A pushed sha that git
cannot read is an error. A push of several refs is one check: one finding refuses the whole push. A
shallow clone works: the remote-tracking refs mark the baseline, so a missing parent is not read.

### 10.6 Hooks

`hooks install` writes a hook file for each git hook name into a machine folder. Then it sets the
global `core.hooksPath` to that folder. It refuses a global value that names another folder,
unless `--force` is given. The hooks `pre-commit`, `commit-msg` and `pre-push` run the privacy
command first. Each hook then runs the hook of the same name in
`$(git rev-parse --git-common-dir)/hooks`, with the same arguments and the same stdin. Without
this chain, the global value turns the hooks of each repository off. The global folder leaves out
`reference-transaction` and `post-index-change`, because git runs them very often. When the
command is not on PATH, the hook refuses and prints one line that tells how to install it.

A repository with a local `core.hooksPath` does not run the global hooks. `hooks adopt` closes
that gap:

- A local value that names the repository's own `.git/hooks` folder gets unset. The global hook
  then runs and chains to that folder.
- For another local value (for example `.githooks` or `.husky/_`), the command writes the hook
  files into `<git-common-dir>/repo-tools-hooks`. It records the original value in the local key
  `repo-tools.privacyOriginalHooksPath`. Then it points the local value at the new folder. Each
  hook chains to the hook of the same name in the original folder.

`adopt` never changes a tracked file, and a second run changes nothing. `hooks release` restores
the recorded value and removes the managed files by name. `hooks status --root` prints the state
of each repository below a folder: `global`, `adopted`, `own-hooks-default` or `UNGUARDED`. It
ends with a line that counts each state. An `UNGUARDED` repository gives exit 1. A husky install
sets the local value again, so the repository becomes `UNGUARDED` again until the next `adopt`.

A run of `adopt` or `release` over a folder keeps these rules:

- A linked worktree reads and writes the local config of its repository. The run groups the
  folders by git common directory. It handles one folder of each group (the main work tree when
  the folder lists it) and reports the others as covered.
- The run makes the plan of a folder when its turn comes, so the plan sees the changes of the
  earlier folders.
- An unset of a key that is absent is success. Git exits with 5 for that case and for a key with
  several lines, so the run reads the key again to tell them apart.
- A folder that fails does not stop the run. The run names each failure when it happens and in one
  last line, and the exit code is 2. A refused folder gives exit 1.

## 11. Build and CI

One script builds the product in two forms, and two workflows run that script. No workflow
publishes the product.

### 11.1 The Node bundle

`bun scripts/build.ts` writes `dist/cli.js`: one ESM file for Node 20 or later. The bundle holds
the third-party code, so the npm package has no runtime dependency (section 2). The script first
compares `node_modules` with `bun.lock`. On a difference, it exits 1.

The tool uses js-yaml in two places. `map` reads `pnpm-workspace.yaml` with `load`, and `map`
writes `dependency-graph.yaml` with `dump`. js-yaml needs `argparse` for its own command line only,
and the bundle holds no code of `argparse`. The js-yaml licence (MIT) requires its copyright and
permission notice in each copy of the code. The bundle keeps the one-line banner of js-yaml only,
so `NOTICE` holds the full text. A test packs the product, installs the tarball into an empty
folder, and checks that the install has no dependency (section 12).

### 11.2 The compiled executables

`bun scripts/build.ts --compile --target=<target>` writes one executable into `bin/`. Without
`--target`, the target is the host. The three targets are `bun-windows-x64`, `bun-linux-x64` and
`bun-darwin-arm64`. The files are `repo-tools-windows-x64.exe`, `repo-tools-linux-x64` and
`repo-tools-darwin-arm64`. This mode also checks `node_modules` first. The script writes no
checksum file.

### 11.3 The workflows

- Every action in a workflow is pinned to a full 40-character commit SHA. A tag can move; a SHA
  cannot.
- The workflows have `contents: read` permission only. No workflow holds a publish token or
  `id-token: write`. CI builds and tests. CI does not publish.
- `ci.yml` runs on each push and pull request. Its jobs run in parallel:
  - the privacy check;
  - type check, lint and unit tests on Linux, Windows and macOS;
  - on each of the three operating systems, the compiled executable, with the smoke test on the
    executable, on `node dist/cli.js` and on `bun dist/cli.js`;
  - a last job that packs the npm package and records its SHA-256.
- `build.yml` runs on a version tag. It checks that the tag equals the `package.json` version,
  builds the three executables, runs the smoke test on each, and writes their SHA-256 sums.

### 11.4 The release

No workflow creates a release, and no workflow holds a token. The last job of `ci.yml` packs the
npm package, writes its SHA-256 to `SHA256SUMS`, and uploads both as a workflow artifact.
`build.yml` uploads the three executables and their `SHA256SUMS` as workflow artifacts. The release
publishes the tarball that CI built, after a check of its hash against `SHA256SUMS`.

## 12. Verification

| Check | Proves |
|---|---|
| Unit tests (`bun test`) | Each module, and a regression test for each fix. They run on three operating systems. |
| Golden tests | Each report of each fixture equals its committed golden file, byte for byte. |
| Double run | Each golden set runs twice. The second run must be byte-identical to the first. |
| No extensions in goldens | The golden runs use `--no-extensions`. A planted extension that throws proves it. |
| Smoke test (`scripts/smoke.ts`) | On the product itself: `--version`, `--help`, an unknown subcommand, `depgraph` against the goldens, `--api-surface` against its golden, the `chunk` round trip, the `compress` JSON round trip, an extension with both hooks, and the `check` drift gate (a matching claim exits 0, a drifting claim exits 1), run from another folder. Section 12.1 lists the steps. |
| API-surface equivalence | `depgraph --api-surface` gives the same bytes as the generator that the module came from. |
| Fix-ledger audit (`bun run audit:ledger`) | Each fix of `docs/fix-ledger-2.0.0.md` has a test that fails when the fix is reverted. |
| Mutation run (`bun run mutants:privacy`) | Each mutant of `scripts/mutants/privacy.json` breaks one fail-open guard of `src/privacy`, and a test fails an assertion. CI checks the list (`-- --check`). |
| Design references (`bun run check:design`) | Each reference to a section of this document, in a comment, a test title or a workflow, names a heading that exists. The check cannot prove that the heading has the meaning that the reference gives. |
| Packed tarball (`tests/unit/package-tarball.test.ts`) | The npm package, packed and installed into an empty folder, has no dependency, holds the js-yaml notice, and runs `map`, which reads and writes YAML. |

The fix-ledger audit reverts one fix at a time in a scratch copy of the repository. A shared git
clone of the work tree, plus the uncommitted files, forms the copy. Each mutation of
`scripts/fix-ledger-mutations.ts` is an exact text anchor and its replacement, and the anchor
must occur once. The audit runs the unchanged copy first, and the suite must pass there. For each
mutation, the audit runs the test file of the fix, and then the whole suite with `--bail=1`. A
failure in the test file of the fix is `caught-by-own`. A failure in another test is
`caught-elsewhere`, and no failure is `uncaught`. A run in which only tests hit their time limit
is an `error`, because machine load can cause it. Both `caught-elsewhere` and `uncaught` need a
test of the fix, so the exit code is 0 only when every mutation is `caught-by-own`. `docs/fix-ledger-audit.md` holds
the result.

The mutation runner (`scripts/mutation-run.ts`) uses the copy, the run and the time limits of the
fix-ledger audit. A mutant list is one JSON file. Each mutant has an id, a class and a defect
sentence. It has one or more exact edits, and each anchor must occur once. It can name its own test
files, its platforms, and an `equivalent` reason. The runner applies one mutant in a scratch copy
and runs only the test files that the mutant names. A catch counts only when a test fails an
assertion. A crash of the code under test is an `error`, because it shows no check of the
behavior. A test that ends at its time limit is an `error` too. A mutant survives when no test
fails.

The exit code is 0 when each mutant that is not marked equivalent is killed, and each mutant that
is marked equivalent survives. A mutant that a test kills, but that the list marks equivalent, is a
stale claim and fails the run. A mutant that does not run on the platform of the run is listed as
skipped. `--check` runs no test. It checks that each anchor occurs once, that each changed file
still parses, and that each test file exists. CI runs this check, and a unit test runs it too.

The list `scripts/mutants/privacy.json` covers `src/privacy`. It has mutants of each fail-open
class: an unknown visibility that counts as private, a size limit that skips content, a cache that
keeps "private" for too long, an accept-list match that is too wide, a hook that exits 0 after an
error, and a run of `hooks adopt` that stops at one failure or hides it (section 10.6). The tests
of these guards are in `tests/unit/privacy-failopen.test.ts`.

The mini-repo fixture holds names whose case order differs from code-unit order (`B.ts`, `a.ts`,
`_x.ts` and a folder `Z/`). A fixture with lowercase names only cannot find a missing sort.

A killed test run cannot remove its temporary folders. Each test folder name holds the process ID
of its run, and the next run removes the folders of runs that are no longer alive.

### 12.1 The smoke test

`scripts/smoke.ts` runs the steps below against one way to run the tool: a compiled executable,
`node dist/cli.js` or `bun dist/cli.js`. It exits 1 when a step fails.

1. `--version` prints the package version, `--help` lists the subcommands, and an unknown
   subcommand exits 1.
2. `map` on the mini-repo fixture gives its golden files, file by file.
3. `map --api-surface=<file>` gives the API-surface golden.
4. `chunk split` and then `chunk merge`, on a copy of a Markdown fixture, give the input bytes.
5. `compress` and then `compress -d`, on a JSON file, give the same JSON value.
6. CI runs the script for each of the three ways to run the tool, on each operating system.
7. A `map` run loads the fixture `.mjs` extension, and both hooks run.
8. The drift gate: `check` exits 0 on a matching claim and exits 1 on a drifting claim.

## 13. Limits of version 1

- `depgraph` reads TypeScript only (`.ts` and `.tsx`). Other languages are out of scope.
- `compress -d` restores JSON only.
- The API-surface report takes one entry file (`--api-entry`).
- `dependency-graph.json` has no `schemaVersion` key. A new key changes the output of every
  consumer.

## 14. The 2.0.0 engine

`repo-tools map` is the command of the 2.0.0 engine. The engine is a port of the Python tool
`repo_map` of the architecture-docs skill. It reads TypeScript and JavaScript, Python, C#, Rust, C and
C++. The extras of depgraph 1.x run on its graph. `repo-tools depgraph` is a deprecated alias of `map`
through 2.x.

### 14.1 Modules

| Module | Job |
|---|---|
| `src/map/discovery.ts` | The census: the files that git tracks (else a pruned walk), the language of the repository, and the area and disposition of each file. |
| `src/map/grammars.ts` | Loads the tree-sitter grammars (TypeScript, TSX, Python) once each, when a run needs them. |
| `src/map/parsing.ts` | One reader per language: tree-sitter for TypeScript/JavaScript and Python, regular expressions for C# and Rust, and a scanner of tokens for C and C++ (`cpp.ts`). |
| `src/map/resolvers.ts` | One resolver per language: an import to a file of the census, a built-in, or an external package. |
| `src/map/cpp.ts`, `cpp-includes.ts`, `cpp-stdlib.ts`, `units.ts`, `cpp-graph.ts` | C and C++: the reader, the include folders and outcomes, the standard headers, the units, and the graph of them (section 14.7). |
| `src/map/cpp-reports.ts` | C and C++: the unused exports, the duplicate definitions, the unit cycles and the Markdown section. |
| `src/map/graph.ts` | Builds the graph: edges, entry roots, barrel expansion, reachability and cycles. |
| `src/map/schema.ts` | The graph types and the core JSON shape (schema version 2.0.0). |
| `src/map/package-field.ts` | Reads a string field of the root `package.json`. The graph and the subsystem view take the project name from it. |
| `src/map/cycles.ts` | The simple cycles and the strongly connected components, for the graph and the query. |
| `src/map/artifacts.ts` | The four core files: `dependency-graph.json`, `file-inventory.json`, `duplicate-symbols.json` and `unused-analysis.json`. |
| `src/map/adapter.ts` | Changes the graph into the parsed-file records of depgraph, so that the depgraph analyzers run on the graph. |
| `src/map/layers.ts`, `reports.ts`, `markdown.ts`, `coverage.ts`, `surfaces.ts` | The extras: the subsystem view, the Markdown reports, test coverage and the export surfaces. |
| `src/map/query.ts` | The read-only queries of the Python tool: `dependents`, `symbolUsers` and `cycles`. |
| `src/map/command.ts` | The command: flags, config, the order of the reports, the gates and the extension hooks. |

### 14.2 The command

- The flags of depgraph stay. The 1.x scan-scope flags (`--src`, `--tests`, `--exclude`,
  `--also-exclude`, `--all`, `--reachable-only`, `--include-tests`) have no effect, because the
  census is the set of files that git tracks. `map` exits 1 on them, and the alias warns.
- The config section is `map`. Its old name, `depgraph`, is also read. A file with both sections
  exits 1.
- Input files never come from the output folder. The duplicate allowlist, the duplicate baseline
  and the coverage policy default to `docs/architecture/`.
- `--api-surface=<file>` writes the per-export facts report of one entry file. `--api-entry=<path>`
  names the entry file, and `--stability-tags=<a,b>` sets the tags. A missing entry file stops the
  run with exit 1 before the run writes any file.
- A repository with no source file, or with a language that the engine cannot read, exits 1
  and gets no output folder.
- A C# `using` usually names a namespace, not a type. A test therefore covers each file that
  declares the namespace. The C# coverage report states this basis. `TEST_COVERAGE.md` has a note under the
  summary table, and `test-coverage.json` has `metadata.coverageBasis` (`namespace-import`) and
  `metadata.coverageCaveat`. A test in the same namespace, or in a nested namespace, needs no
  `using` and does not count. The percentage can therefore be too high or too low. It stays the
  raw figure. The reports of the other languages have no note and no key.
- `TEST_COVERAGE.md` measures imports. A source file counts when a test file imports it: directly,
  through a barrel, through a side-effect import, or by `import()`. A test that runs a file without
  an import does not count it. An end-to-end spec that starts the program is one example. The two
  file lists therefore have the headings "Source Files Not Imported By A Test" and "Source Files
  Imported By A Test".

### 14.3 Output rules

The output rules R1 to R4 (section 4) apply. The core graph has the shape of the Python tool,
with `schemaVersion` 2.0.0 and no `generated` date. The 2.0.0 additions are listed in
`docs/parity-2.0.0.md`: the component and export-kind statistics, the subsystem view in
`dependency-layers.json`, and the superset keys of `file-inventory.json` and
`duplicate-symbols.json`.

### 14.4 Deliberate differences from the Python tool

- A workspace monorepo gets the entry roots of each workspace package.
- Every report carries the same project name: the `name` field of the root `package.json`, else the name of the
  folder that holds the checkout. The Python tool writes the folder name in `dependency-graph.json` and
  `dependency-graph.yaml`. That name changes with the place of the checkout, so two checkouts of one repository gave
  two graphs.
- A package with no `src/` tree gets the files that its `package.json` entries name as entry roots.
  The Python tool maps entries into `src/` only, so such a package showed no root and every file
  as an orphan.
- An import of a workspace package by name is an edge to its entry file.
- A Rust `use` alias is the whole word `as` and a name. A path keeps the letters `as` inside a
  name (`HashMap`, `wasm`).
- A literal relative `import()` is an edge. The Python tool records none. A runtime call is a
  namespace use (`*`). A type-position `import('./c').Name` records that name. `typeof import()`
  records no names. A template that contains `${`, and a specifier that is not relative, are not
  edges. The parity record gives the merge rules and the verdict `repo_map-wrong`.
- A namespace import (`import * as ns`, `export * as ns`) is a namespace use. It counts every
  export of the target file as used, as a runtime `import()` does. The Python tool lists those
  exports as unused. The parity record gives the verdict `repo_map-wrong`.
- `export type * from 'm'` and `export type * as ns from 'm'` are type-only edges, so a cycle through one is a
  type-only cycle. Grammar 0.23.2 does not know this syntax and puts the word `type` inside an error node. The
  reader tests the text of the statement, and the statement and its source stay in the tree.
- A name that a file mentions only in a comment is not an in-module reference. The count reads
  the source with the comments removed. The Python tool counts the comment, so the name is
  "referenced in module" there and "unreferenced anywhere" here.
- A bodiless `export function f(): T;` is not an export. The Python tool does the same
  (`repo_map-kept`). An overload plus an implementation records the name once.
- A `.tsx`, `.jsx`, `.js`, `.mjs` or `.cjs` file uses the TSX grammar, and a `.ts` file uses the
  TypeScript grammar. The Python tool reads `.tsx` with the TypeScript grammar, which cannot read JSX.
  That grammar gives error nodes, and the export statements that survive the error recovery depend on
  the text of the file. The same component file then gave a different export list with and without
  doc comments. A JavaScript file can hold JSX, and it cannot hold an angle-bracket type assertion,
  so TSX is the right grammar for every JavaScript suffix.

A folder named `dist`, `build`, `coverage`, `node_modules` or `.git` under `src/` stays on the
skip list. When that folder holds a source file, the run warns, and the files stay out of the
census. A `build/` folder at the root stays silent. A top-level `$schema` key in the config file
is not a setting. Census messages name the configured regenerate command. The test-coverage note
names the configured coverage-policy path. A root config that names a source file with
`new URL`, and a source file that launches a sibling with `new URL('./x.js', import.meta.url)`,
seed roots. A root config also seeds the source files in the value of an `entry`, `input`,
`setupFiles`, `globalSetup` or `globalTeardown` key, for example
`path.resolve(__dirname, 'electron/main.ts')`. The module script of `index.html` or
`src/index.html` seeds a root. In a repository without workspaces, the scripts of the root
package seed roots, as they do for a workspace package. A `tsc -p` tsconfig can hold comments
and trailing commas. An `exports` or `main` target is a root after `dist/` maps to `src/`, including when
that file is not `src/index.ts`. A workspace subpath uses the export target, then
`<sub>.ts`, then `<sub>/index.ts`. A package-name import is an edge for cycles and for test
coverage.

### 14.5 The query

`repo-tools query` reads the core graph and refuses a 1.x graph. `dependents`, `symbol-users` and
`cycles` read each area of the graph. A path that is not a file of the graph exits 1. `cycles`
lists the simple cycles, and `cycles --components` lists the strongly connected components. The
browser-safety commands serve TypeScript/JavaScript only.

### 14.6 Assets

The Node bundle needs one tree-sitter `.wasm` file for the runtime. It needs one more for each
grammar in `GRAMMAR_NAMES` of `src/map/grammars.ts`. The 12 grammars are TypeScript, TSX, Python,
C#, Rust, Go, Java, Kotlin, C, C++, PHP and Ruby. A grammar ships only with the analyser that
reads it, because each grammar adds to the size of the package. The C++ grammar is the largest,
with 3.4 MB. The PHP grammar is `tree-sitter-php.wasm`, which reads HTML around the PHP code. The
grammar `tree-sitter-php_only.wasm` cannot read that HTML, and does not ship. The
build writes them next to
`dist/cli.js`, and the npm package holds them. The compiled executable holds them in its file
system. A relative asset path resolves against the URL of its module, never against the working
folder.

### 14.7 C and C++

C and C++ are one language with the id `cpp`, because a `.h` file can be either.

#### The census

- The header suffixes are `.h`, `.hh`, `.hpp`, `.hxx`, `.inl`, `.ipp`, `.tpp` and `.cuh`. The source suffixes are
  `.c`, `.cc`, `.cpp`, `.cxx` and `.cu`. The config keys `map.headerSuffixes` and `map.sourceSuffixes` add
  suffixes.
- A folder with vendored code is not in the census, as `node_modules` is not. The default names are in
  `DEFAULT_VENDOR_DIRS` of `src/map/discovery.ts`: `thirdparty`, `third_party`, `3rdparty` and `vendor`, with their
  other spellings, and a name that ends in `_thirdparty`. The comparison ignores case. The config key
  `map.vendorDirs` replaces the list, and a `*` in a name stands for any text. An empty list puts vendored code into
  the census.
- A file is a test when it lies in a `test`, `tests`, `unittest` or `unittests` folder. A file is also a test when its
  name has the form `x_test.cc`, `x_tests.cc`, `x_unittest.cc` or `test_x.cc`.
- The language with the most files decides how `map` reads the repository. A tie goes to the first of TypeScript,
  Python, C#, Rust, C and C++. The flag `--language=<name>` or the config key `map.language` chooses another one.
  The names are `typescript`, `python`, `csharp`, `rust` and `cpp`. When a folder holds files of more than one
  language, the run prints one line with the file count of each language, the language that it reads and the way to
  choose another one.

#### The includes

The reader takes each `#include` line that is not in a comment or in a literal. A backslash before a line end joins
the lines of a directive. A line in an `#if` branch counts, because the graph knows no build configuration. Only a
literal condition drops a branch: `#if 0`, `#if false`, and the branches after `#if 1` or `#if true`. The names of
the file follow the same rule. The reader is `src/map/cpp.ts`, and the resolver is
`src/map/cpp-includes.ts`.

- A quoted include (`"x.h"`) looks in the folder of its file, then in the include folders. An angle include
  (`<x.h>`) looks in the include folders only.
- The include folders come from the first of these sources that exists. The run prints the source, the folders and
  the number of includes that each folder resolves.
  1. The config key `map.includeDirs`, in search order.
  2. The `-I`, `/I`, `-isystem` and `-iquote` arguments of a `compile_commands.json`, in the root or in a folder of
     `map.buildDirs`. A response file (`@flags.rsp`) in the root is read. A folder of the build machine maps into the
     root: the longest end of the source file of its entry that exists in the root shows the project folder on that
     machine. A folder outside the root, such as a system folder, is left out. The run warns with the number of
     entries that it cannot use. When the database gives no folder, the includes give them (source 3).
  3. The includes of the repository. The root is an include folder when one include resolves in it. The same rule holds
     for a folder with a name of `map.headerFolders` or `map.sourceFolders`. Another folder is an include folder
     when a quoted include resolves in that folder only.
- Detected folders have no search order. When two of them hold the file, the folder nearest to the including file
  wins. A standard header name (`<string.h>`) then never means a file of the repository.

Each include line has one outcome, and `dependency-graph.json` holds the counts in `includes`:

| Outcome | Meaning | Edge |
|---|---|---|
| `internal` | A file of the census. | yes |
| `outsideCensus` | Another file of the repository: vendored code, or a suffix that the census does not read. | no, the file is in `externalDependencies` |
| `standard` | A header of the C or C++ standard, POSIX or Windows. | no, the header is in `nodeDependencies` |
| `external` | An angle include that resolves to no file, or a match of `map.externalHeaders`. | no, the header is in `externalDependencies` |
| `generated` | A header that the build makes: a match of `map.generatedHeaders`, or a name with a `.in` template in the repository. | no |
| `broken` | A quoted include that resolves to no file. The run warns. | no |
| `macro` | `#include MACRO`. Only the preprocessor knows the file. The run warns. | no |

#### The exports

An export is a name at file or namespace scope: a class, struct, union, enum, function, alias, concept or
constant. The names can have an export macro in front of them (`class API_EXPORT Name`).

- A header exports what it defines and what it declares. A source file exports only the types and the functions that
  it defines, because another file cannot use its declarations.
- A `static` function and a name in an anonymous namespace are private, so they are no exports.
- A macro, an operator, a specialisation and the entry function of a program are no exports. A member that is defined
  outside its class is none either.
- Code in a branch with a literal false condition gives no names. When the branches of a condition do not have the same braces, the reader keeps the
  first branch.

The reader is a scanner of tokens, not a tree-sitter grammar. A macro has no fixed syntax, and the C++
grammar gives an error node for many of them. One large repository has 3,853 files: 764 of them get an error node,
and the parse needs 18.8 s. The scanner reads the
head of each statement and skips each body. On the 3,134 files without an error node, the two agree in 3,127. The
other 7 files hold prototypes in a source file, or code in `#if 0`, which the rules above leave out.

#### The units

A unit is a header with its source file (`src/map/units.ts`). The files with one name in one folder are one unit.
A header and a source file in two folders are one unit when the folders match. For example, `include/a.h` and
`include/project/a.h` match `src/a.cpp`. A file with two possible partners has none. The names of these folders are
`map.headerFolders` and `map.sourceFolders`. Each other file is a unit by itself.

The pair is not an include edge. The source file includes the header, and a user of the header needs the source file
to link. The two directions together would make each pair a cycle. So `dependency-graph.json` holds the `unit` of
each file and the `pairedSources` of each header, apart from `internalDependencies`.

#### The roots and the reports

- Each source file of the `src` area is a root, because the build compiles it and no file includes it. Each header of
  a public folder (`map.headerFolders`) is a root, because its users are outside the repository. So an orphan is a
  header that no source file reaches.
- `dependency-layers.json` lists the programs (the files with an entry function) as entry points. It lists the
  cyclic components of the units in `unitCyclicComponents`, each with one shortest cycle. A component of 170 units has
  more simple cycles than a run can count, so the report lists none of them.
- `unused-analysis.json` searches the code of the other units for each name. An include names a file and no symbol,
  so an import list cannot answer the question. The caveats of the report state what the search does not see.
- `duplicate-symbols.json` groups the qualified names that two or more units define.
- `test-coverage.json` counts a header that a test includes, and the source file of that header.
- `DEPENDENCY_GRAPH.md` has the section "Includes and Units".
- `package-export-surfaces.json` is not written, because no file lists the names of a library API.

#### The limits

The graph reads no build file. So the files of a target and the macros of a build are unknown. A source file that a
test compiles without an include counts as not covered. The reader expands no macro, and resolves no name to its
declaration.

## 15. The check subcommand

`repo-tools check` is the drift gate of the architecture documents. The command is a port of
`check.py` of the architecture-docs skill. The check reads the `## Verification` tables of the
Markdown files in a folder. The check builds a fresh graph of the repository, and the check
compares each claim with the graph. A stale report on disk cannot hide drift, because the check
never reads one.

### 15.1 The command

`repo-tools check [root] --docs=<dir> [--config=<file>]`

- The root is the first argument that is not a flag, or `--root=<path>`. The default is the
  current folder.
- `--docs` is required. A relative path is relative to the root and can start with `../`. An
  absolute path is used as given, so a staged document set outside the repository can pass the
  gate before it is installed. Standard error shows the folder as `<root>/<path>`, or as
  `<docs>` when the path is absolute.
- The check reads the files of the docs folder that end in `.md` (any letter case), without a
  sub-folder, in code-unit order. A document is UTF-8. A byte that is not valid UTF-8 stops the run with a
  message.
- The check loads the config file as `map` does. The check uses two keys of the `map` section:
  `duplicateAllowlist` and `verificationMarker`. The allowlist defaults to
  `docs/architecture/duplicate-allowlist.json` and never comes from the docs folder. The check
  writes nothing in the repository. `repo-tools map` writes the values. After `map` writes its
  reports, `map` replaces each mismatched value in the Verification tables of the Markdown files
  in its output folder. `map` keeps an unknown claim, a truncated count and a tainted metric
  unchanged. `map` also skips a document with the opt-out marker. The check still reports these items. The four core reports go into a scratch folder, and the
  check removes that folder before the check returns.

### 15.2 What a claim is

A claim is a row `| name | value | source |` of a table inside a Verification section. The heading
must be "Verification", with an optional colon and an optional trailing parenthesis. A heading
that only contains the word does not open a section. The section ends at the next heading of the
same level or a shallower level. A table outside a section is not a claim. The header row and the
separator rows are not claims.

The claim names are the scalar entries of five sources. A later source replaces an earlier
source on a shared name. The order is: `metadata` and `statistics` of `dependency-graph.json`,
`totalFiles` of `file-inventory.json`, and `summary` of `duplicate-symbols.json` and
`unused-analysis.json`. A table value, such as the tag counts of the
duplicate summary, is not a metric. A claim that names one is an unknown claim.

A row of a table outside the Verification section is a claim too, and the check calls it a
sourced row. A sourced row has two conditions. The header row of its table has a `Value` column and
a `Source` column. The `Source` cell of the row is exactly two code spans. The first span is the
name of a graph report: `dependency-graph.json`, `file-inventory.json`, `duplicate-symbols.json` or
`unused-analysis.json`. The second span is a metric name. The metric is the claim, and the
`Value` cell is the value. A row with another Source cell, such as a direct count or a path into a
table value (`byArea.src`), is not judged. A table in a fenced code block holds no sourced row. The
reason is a Key metrics table that a person writes by hand. The Verification table of the same
document stays true, and a count beside it goes stale while the gate passes. A sourced row cannot
open the Verification section and cannot make an empty section good. `map` writes the measured
value into a sourced row as it does into a Verification row.

### 15.3 What the check reports

Every failure mode is a problem line on standard error, and the exit code is 1. An empty problem
list means "checked, and every claim matched". It never means "found nothing to check".

| Case | Problem |
|---|---|
| The docs folder is missing, or holds no `.md` file | A message that stops the run. |
| A document without a Verification section | A problem that names the opt-out marker. |
| A section without a parseable row | A problem with other words than the previous case. |
| A claim that names no metric | `unknown claim`. The check never skips it. |
| A cycle count, when the cycle enumeration was truncated | The claim cannot be verified. The count is a floor. |
| A reachability metric, when the build found no entry-point root | The claim cannot be verified. The metric is an artifact of the missing roots. |
| A value that differs from the graph | `claims A but actual is B`. |

The reachability metrics are `orphanedFiles`, `reachableFiles`, `dormantFiles`,
`testOnlyFiles`, `entryRoots` and `noImporterFileCount`. `unusedExportsCount` is not in the set,
because it counts import edges and never reads the roots. A warning of another kind taints no
metric. A package-derivation warning, for example, only changes the package of a file.

A drift line for `orphanedFiles`, `unusedExportsCount`, `unusedExportCount`, `dormantFiles`,
`testOnlyFiles`, `unreferencedAnywhereCount` or `noImporterFileCount` ends with a note: the count
is not a deletion list. A file that only a dynamic `import()` with a computed path loads is live,
and it still counts.

The check skips a document that has the opt-out marker on a line of its own. A line matches when
it equals the marker after the spaces at both ends are removed. A marker inside a sentence, a
code span or a table cell does not match. Such a document would skip its own table, and a stale
claim would pass in silence. The check looks for the marker first, before the sections. So
the marker wins over a heading that looks like a Verification heading. `repo-tools map` writes the
marker alone on a line at the top of each generated report. The marker is
`<!-- repo-map:no-verification -->`, and the config key `map.verificationMarker` adds a second
line of this kind. A blank value of that key matches no line.

On success the check prints one line on standard output.

### 15.4 Differences from the Python tool

| Topic | Python tool | `repo-tools check` |
|---|---|---|
| Success | No output. | One line on standard output. |
| Docs flag | `--docs DIR`. | `--docs=<dir>`, as every flag of this tool. |
| Boolean metric | The document states `True` or `False`. | The document can state the value in any letter case. A drift line shows `true` or `false`. |
| Table values | None exist. | A table value is not a metric (section 15.2). |
| Dead-looking note | Not on `unusedExportCount`. | On `unusedExportCount` too. |
| Opt-out marker | One fixed marker. It matches anywhere in the text. | The fixed marker, and the marker of `map.verificationMarker`. Each must stand alone on a line. |
| Repository without a source file | A graph of zero files. | Exit 1 with the message of `map`. |
| Error text | Wraps only `OSError`, `ValueError` and `TypeError`. | Every error is a message with exit 1, and no stack trace. |
| Line breaks | `splitlines` also splits on form feed, vertical tab and U+2028. | A line break is CRLF, LF or CR. |
| File names | `glob("*.md")` is case-insensitive on Windows only. | The ending `.md` matches in any letter case on every system, so no file is skipped silently. |
| Byte-order mark | Stays in the first line, and hides a heading there. | Removed. |

## 16. The docs subcommand

`repo-tools docs` measures the documentation comments of the source files, plans the missing
comments, and gates the result. The command is a port of `code_docs.py` of the code-docs skill. It
reads TypeScript, JavaScript, Python, C#, Rust, Go, Java, Kotlin, C, C++, PHP and Ruby. Tree-sitter parses each file. A regular expression cannot
tell an exported declaration from the word "export" in a string. A regular expression also cannot
attach a comment to the declaration below it.

### 16.1 The command

```
repo-tools docs scan  [root] [--out=<dir>]
repo-tools docs stub  [root] [--apply] [--path=<path>] [--style=<style>]
repo-tools docs check [root] [--paths <path>... | --paths-from=<file>]
```

Every action also takes `--constants` or `--no-constants` (section 16.3).

- The root is the first argument that is not a flag, or `--root=<path>`. The default is the
  current folder. A root that is not a folder exits 2.
- `scan` writes `COVERAGE.md` and `coverage.json`. The default folder is `docs/code-docs` below the
  root. `--out=<dir>` sets another folder. A relative `--out` path is relative to the current
  folder. `scan` prints the counts and exits 0.
- `stub` plans one skeleton comment for each symbol that has an M1 issue. The default is a dry run.
  A dry run prints one line for each planned stub and writes nothing. `--apply` writes the stubs.
  `--path=<path>` limits the stubs to one file, or to the files below one folder. The root itself
  (`.`, `./` or the absolute root) selects every file. A path that matches no file plans no stub
  and is not an error. `--style=<style>` selects the docstring form (section 16.5).
- `check` is the gate. On success it prints `PASS` and exits 0. On a failure it prints `FAIL` and
  one line for each MUST issue, up to 100 lines, and exits 1. A file that does not parse is a MUST
  issue. Before the verdict, `check` prints the scope of the run (section 16.3).
- `--paths` limits `check` to the given files, for example the files of a pull request. The flag
  takes every argument up to the next flag, so the root goes before it. `--paths-from=<file>`
  reads one path on each line, as `git diff --name-only` writes them. A path can start with `./`
  or be absolute. A path in double quotes with octal escapes is the form that git writes for a
  non-ASCII name, and the command decodes it. An empty list checks nothing and passes. A path with no report is skipped,
  because a deleted file is a changed file. A `note:` line names each source path that the run did
  not measure.
- A flag with a value takes `--name=value` or `--name value`. An unknown flag, a missing value, a
  second root and a flag of another action exit 2.
- Standard error shows the root as `<root>`.

The exit codes are:

| Code | Meaning |
|---|---|
| 0 | The action succeeded. For `check`, the gate passed. |
| 1 | The gate failed, the root holds no source file to measure, or most of its files are of a language that the command cannot read. |
| 2 | A usage error, a root that is not a folder, or a malformed `.code-docs.json` (also a value of the key `constants` that is not `true` or `false`). |

A root with no source file is a failed gate and not a pass. A gate that measures nothing has the
look of enforcement and none of the substance. The rule holds for `scan`, `check` and `stub`.

A root can have more files of an unreadable language than of all the languages of the registry
(section 16.2). Such a root has the same result. The command names that language and the two
counts, and the command exits 1. A tie is measured. The count is the file walk of `map`, so `map` and `docs` give the
same repository the same language. A pass over the few readable files of a Rust repository would
describe the wrong files.

### 16.2 Modules

| Module | Job |
|---|---|
| `src/docs/index.ts` | The command: the flags, the three actions and the exit codes. |
| `src/docs/model.ts` | The shapes `DocSymbol`, `FileReport`, `Stats`, `AnalyseOptions` and the census `Skipped`, and the `TODO:` marker. |
| `src/docs/discovery.ts` | The source files, the skip lists, and the exclusions and the key `constants` of `.code-docs.json`. |
| `src/docs/languages.ts` | The language registry: for each language, its suffixes, analyser, parse check, stub position and styles. Discovery, the stub writer and the help text read the registry and name no language. |
| `src/docs/analyse.ts` | Reads each file and calls the analyser of its language. |
| `src/docs/python.ts`, `typescript.ts`, `csharp.ts`, `rust.ts`, `go.ts`, `java.ts`, `kotlin.ts`, `cfamily.ts`, `php.ts`, `ruby.ts` | One analyser for each language. Each finds the declarations and the doc of each one. `cfamily.ts` reads both C and C++. |
| `src/docs/comments.ts` | The driver of the tree-sitter analysers (all but Python and TypeScript): the run of doc comments above a declaration, the optional hooks `docSiteOf`, `adjacentDoc`, `nameOf`, `reports` and `shadowKeyOf`, and the parse check. The hook `reports` skips a node of a declaration type that is not a symbol, for example a C variable. |
| `src/docs/rules.ts` | The rules M1 to M4, S2, S5 and S6. Every analyser calls one function. |
| `src/docs/report.ts` | The counts, the scope lines, `COVERAGE.md` and `coverage.json`. |
| `src/docs/stub.ts` | Plans the skeleton comments and applies them. |
| `src/docs/styles.ts` | The docstring styles of `stub --style`. Each style renders the lines of one stub. |

The analysers use the tree-sitter loader of `repo-tools map` (section 14.1). The S6 rule calls the
prose check of `repo-tools ste`.

### 16.3 What the tool measures

**The files.** The files are the files that git tracks with a suffix of the registry. The suffix
`.py` is for Python. The suffixes `.ts`, `.tsx`, `.js`, `.jsx`, `.mjs` and `.cjs` are for TypeScript
and JavaScript. The suffixes `.cs`, `.rs`, `.go`, `.java`, `.kt` and `.kts` are for C#, Rust, Go,
Java and Kotlin. C and C++ use `.c`, `.h`, `.cpp`, `.cc`, `.cxx`, `.hpp`, `.hh` and `.hxx`. PHP
uses `.php`, and Ruby uses `.rb`. A `.cs` file below a folder named `obj` or `bin` is
not read, because a C# build writes generated code there. That rule applies to C# files only: a
`bin` folder of Python scripts is source. A file below a folder named `node_modules`, `dist`, `build`,
`bundle`, `out`, `coverage`, `vendor` or `target` is not read. The same holds for the other
generated or cache folders that `src/docs/discovery.ts` lists. A file with a generated name
(`.d.ts`, `.min.js`, `.bundle.js`, `.g.ts`, `_pb2.py`) is not read either. A stub in a generated
file disappears at the next build.

Outside a git work tree, a walk of the file system finds the files. The provenance string says so.
If git tracks no source file but the folder holds untracked source, the run measures the untracked
files and says so. If git tracks source and the folder also holds untracked source, the run does
not measure the untracked files. It warns with their count. Every report states its provenance,
because two counts from two methods cannot be compared.

`.code-docs.json` at the root excludes paths from every action. Each entry has a `path` and a
non-empty `reason`. The path matches whole segments: `assembly/` does not match
`assembly_tools/`. The output names each exclusion. A file that is not valid JSON, an entry
without a reason, or a wrong shape exits 2. A broken config would hide files. The same file holds
the key `constants` (section 16.3), which must be `true` or `false`.

**The symbols.** The tool reports the declarations that can have a doc.

- In TypeScript and JavaScript: functions, generators, classes, abstract classes, interfaces,
  type aliases and methods. With the option `constants` on, also each name that an exported
  `const`, `let` or `var` binds (the kind `const`). A constant that holds an arrow function is a
  constant, not a function. The constant is a symbol only with the option on. A method is
  not exported, because its class is. A declaration is exported when an `export` statement wraps
  it. A doc is a block comment that starts with `/**` and ends directly above the declaration, or
  above the outermost `export` statement. A plain block comment and a line comment are not
  documentation. A line comment that is a tool directive does not detach the doc. Examples are
  `// eslint-disable-next-line`, `// @ts-expect-error`, `// prettier-ignore` and `// biome-ignore`.
  The closed list `DIRECTIVE` in `src/docs/typescript.ts` holds the other directives. A directive
  applies to the next line, so it cannot move away from the declaration. A plain line comment can
  move, so it still detaches the doc. `docs stub` writes a new block above such a directive, so the
  directive still applies to the declaration. An implementation signature that follows overload
  signatures of the same name has no doc of its own. The implementation signature takes the doc of
  the first overload, because a caller sees only the overloads. A doc that directly precedes the
  implementation signature wins.
- In Python: functions, async functions and classes, at any depth. With a literal `__all__` at the
  top of a module, a name is exported when `__all__` lists it. Without `__all__`, a name is
  exported when it has no leading underscore, or when it has the form `__x__`. The doc is the
  docstring: the first statement of the body, when it is a string.
- In C#: classes, structs, interfaces, enums, records, delegates, methods, constructors and
  properties. A `record struct` is a struct. A declaration is exported when it is `public`,
  `protected` or `protected internal`, and each type that encloses it is exported too. A member of
  an interface with no modifier is public. Any other declaration with no modifier is `internal` or
  `private`, and is not exported. `private protected` is not exported. The doc is the run of `///`
  lines, or the `/** */` block, above the declaration. An attribute is part of the declaration in
  the grammar, so the doc can stand above the attributes. A blank line or a plain comment between
  the doc and the declaration does not detach the doc, as in the compiler.
- In Rust: functions, structs, unions, enums, traits, type aliases, constants, statics and modules.
  A function in an `impl` or a `trait` block is a method. An item is exported when it carries the
  bare `pub` and each enclosing module is `pub`. `pub(crate)`, `pub(super)` and `pub(in path)` are
  not exported. An item of a trait has the visibility of the trait. A method of an
  `impl Trait for T` block is not exported, because its doc is on the trait. A method of an inherent
  `impl` block needs its own `pub`. An item in a function body is not exported. The doc is the run of
  outer doc comments (`///`, but not `////`, or `/** */`) above the item. Attributes, plain comments
  and blank lines between the doc and the item do not detach the doc, as in rustc. An inner doc
  comment (`//!`) documents the enclosing module and stops the walk.
- In Go: functions, methods, type specs, constants and variables. A type spec is a struct when its
  type is a struct, an interface when its type is an interface, and a type otherwise. A variable
  has the kind `const`, as a Rust static does. A spec with many names (`var V, W int`) is one
  symbol with the first name; the tool does not gate the other names. A name is exported when its
  first letter is an upper-case letter (any script). A method is exported by its own name.
  `go/doc` also requires that the receiver type is exported. The tool does not apply that second
  condition, so the rule needs only the declaration. A declaration in a function body is not
  exported. The doc is the run of `//` lines, or the `/* */` block, with no blank line between the
  run and the declaration. A blank line detaches the doc, as in `go/doc`. A directive comment
  (`//go:noinline`) joins the run and gives no text. The doc of a type, constant or variable
  outside a group stands above the keyword (`type`, `const`, `var`). In a group the doc stands
  above the spec, and the stub goes there.
- In Java: classes, interfaces, enums, records, annotation types, methods and constructors. A
  field is not a symbol. A declaration is exported when its modifiers hold `public` or
  `protected`, or when it is a member of an interface with no modifier, and each type that
  encloses it is exported too. A package-private or `private` declaration is not exported. A local
  class, an anonymous class and the body of an enum constant are not exported. The doc is the
  `/** */` block above the declaration. A blank line or a plain comment between the doc and the
  declaration does not detach the doc, as in `javac`. An annotation is part of the declaration in
  the grammar, so the doc stands above the annotations.
- In Kotlin: classes, interfaces, enum classes, objects, functions, type aliases and properties.
  A function in a class body is a method. A property is reported at file scope and in a class
  body, and a local `val` is not reported. A companion object and a secondary constructor are not
  symbols. A declaration is public unless it has `private` or `internal`, and each type that
  encloses it must be public too. A declaration in a function body is not exported. The doc is the
  `/** */` block above the declaration. As in Java, a blank line or a plain comment does not
  detach the doc, and an annotation is part of the declaration. The tool did not check this
  against the Kotlin compiler. The grammar `1.1.0` gives an error node for a class body whose last
  member ends on the line of the closing brace, with no semicolon (`class C { fun f() {} }`). A
  file with such a body is an unparsed file. The upstream issues are
  tree-sitter-grammars/tree-sitter-kotlin#10 and #12. The grammar also reads a class body after a
  delegation (`class A : B by c { }`) as a call with a trailing lambda, and gives no error node.
  The analyser finds a call with a lambda in an `explicit_delegation` node. A file with such a
  node is an unparsed file. The check also matches a delegate that is itself a call with a
  trailing lambda (`class A : B by lazy { x }`). That file is valid Kotlin, but the analyser
  reports it as unparsed. An unparsed report is an error that a reader sees, and a silent pass is
  not.
- In C and C++: functions, methods, classes, structs, unions, enums, type definitions, `using`
  aliases, concepts and named namespaces. One registry entry, `cpp`, reads both languages, because
  a style names one language id. A `.c` file reports the language `cpp` in `coverage.json`, and
  `map` calls a C repository `cpp`. A `.c` file uses the C grammar. Every other suffix, `.h`
  included, uses the C++ grammar, which reads C too. A function-like macro (`#define SQ(x)`) is a
  function. A data member is a property, and a function-pointer member is a property too. A
  member line with several names (`int a, b;`) gives one property per name. The tool reports no object-like
  macro and no file-scope variable. It also reports no enumerator, no `using` declaration and no
  `friend` declaration. It reports no forward declaration and nothing in a function body. A type definition of a struct, union or enum with
  a body is one symbol: `typedef struct Point {..} Point;` gives `Point`. A declaration is
  exported when it is in a header (`.h`, `.hpp`, `.hh`, `.hxx`) and none of these cases holds:
  - `static` at file scope.
  - A private member. A class starts private, a struct starts public, and an access specifier
    changes the state.
  - A declaration in an anonymous namespace or in a function body.
  - An out-of-class definition such as `A::f`.

  A template declaration is one symbol with its wrapper. The doc and the stub stand above the
  `template` line. A doc is a Doxygen comment above the declaration: `/** */`, `/*! */`, a run of
  `///` or a run of `//!`. The after-member forms (`/**<`, `///<`) and a
  comment with four slashes are not docs. A comment that holds `@file`, `@defgroup`, `@name` or a
  group brace is not a doc. A plain comment is not a doc. A blank line or a plain comment between the doc and the declaration does
  not detach the doc. The tool did not check this against Doxygen. A header can hold a definition
  and a declaration of one function. When an undocumented free function has the same scope, name
  and parameters as a documented free function in the same file, the undocumented one is not
  exported. The scope is the chain of enclosing namespace and class names, plus the qualifier of
  a name such as `a::f`. A method does not take part, so `S::m` and `T::m` stay two symbols. This
  serves a single-header library. A struct, union or enum without a name is not a symbol. A
  pointer to a function (`int (*hook)(int);`, a member `int (*cb)(int);`) is a variable, not a
  function. A function that returns a function pointer, such as
  `void (*signal(int, void (*)(int)))(int)`, is a function.
- In PHP: functions, methods, classes, interfaces, traits and enums. A property, a constant, an
  enum case, a closure and an arrow function are not symbols. A `private` method is not exported.
  A declaration in a function body or in an anonymous class is not exported. A declaration is not
  exported when its enclosing type is not exported. A method with no visibility word is public. A
  function in a braced namespace is exported. The doc is a `/** */` block above the declaration.
  PHP keeps only the last doc comment, so of two blocks only the nearer one is the doc. A plain
  comment or a blank line does not detach the doc. The doc stands above the attribute list
  (`#[Attr]`). A doc written between the attribute list and the declaration is a child of the
  declaration in the grammar. The tool does not find it, and rule M1 reports a symbol with such a
  doc. The grammar `tree-sitter-php.wasm` reads a file that mixes HTML and PHP.
- In Ruby: classes, modules, methods and singleton methods. A method at the top level is a
  function. A constant, an attribute and a `define_method` call are not symbols. The doc is the run
  of `#` lines, or the `=begin`/`=end` block, directly above the declaration. A blank line detaches
  the doc. A comment on the line of a previous statement is not a doc. A directive comment such as
  `# frozen_string_literal: true` joins the run and gives no text. The grammar moves a comment above
  the first statement of a body (a class, a module, a method or a block) to the parent node. The
  analyser reads the doc of that first statement from the body node. Visibility is a convention
  scan, not an evaluation. A class and a module are exported unless a method encloses them. A
  method is not exported in these cases:
  - A bare `private` or `protected` above it in the same body.
  - `private def x`.
  - `private :x` or `private_class_method :x` in the same body.
  - A block, for example `Struct.new do .. end`.
  - Another method that encloses it.

  `public` and `module_function` make the methods below them exported again. A bare `private`
  does not reach `def self.x`. The calls `private_constant`, `public_class_method`, `attr_*` and
  `define_method` are not read.

A `.tsx`, `.jsx`, `.js`, `.mjs` or `.cjs` file needs the TSX grammar, and a `.ts` file needs the
TypeScript grammar. The wrong grammar gives a tree of error nodes and not an exception. Thus a file
with a parse error is an unparsed file. The tool does not know the content of such a file, so the
file never counts as clean. Two constructs are valid TypeScript that
the grammar cannot read: a property named `abstract`, and `export type * from 'm'`. The analyser
rewrites both to text of equal length before the parse, so each position of the tree still points
at the real source. The analyser reads the text of each node from the original source and not from
the rewritten text. Thus a parameter named `abstract` keeps its name.
A third case is a bare `&` in JSX text (`<h3>Review & Start</h3>`). React and `tsc` accept it, and
the grammar gives an error node. The analyser repairs only an error node that is a direct child of a
JSX element and whose first character is `&`. It writes a space over that one character, which keeps
the length, and parses again. Any other error stays an error, so a file with a real syntax error is
still an unparsed file.
A fourth case is an `import("m")` type: `let v: import("fs").Dirent[]` and
`f<typeof import("m")>()`. `tsc` accepts both. The grammar reads the call as a member expression of
a value. Thus the grammar cannot take `[]` after the call. The grammar reads the call in a type
argument as a comparison. A file that parses is never rewritten. When the first parse has an error,
the analyser rewrites each `import("m")` call that holds a string literal. The analyser writes an
identifier of equal length over the call and keeps the line breaks of the call. Then the analyser
parses again.
A fifth case is an invalid escape in a tagged template, as in ``String.raw`\usepackage{x}```.
ES2018 allows it, because the raw text is the source. The grammar gives an error node when a `\u`
or a `\x` has no digits after it. The analyser replaces the backslash of each such escape with an
underscore before the parse, and the text keeps its length. An escaped backslash (`\\u`) and a
valid escape (`A`, `\u{41}` or `\x41`) stay as written. Thus a LaTeX test file that uses
`String.raw` is not an unparsed file. The `clones` command parses each file after the same
rewrites (section 17.3).

**The parameter names.** Rule M3 compares the names in the doc with the names in the signature.

- A TypeScript parameter gives the names that it binds. A pattern gives each bound name:
  `{ opts: { b } }` gives `b`, and `{ a = fallback }` gives `a` and not `fallback`. A rest
  element gives its name. A class, an interface and a type alias have no parameters.
- A TSDoc or JSDoc `@param` names a parameter with letters, digits, `_` and `$`. A name in
  brackets, `[name]` or `[name=default]`, gives `name`. A `{type}` before the name is not part of
  the name.
- A reST field `:param type name:` gives `name`. The text between `:param` and the name is the
  type. The type can hold spaces and brackets.
- A C# parameter gives its name, also with `ref`, `out`, `in`, `this` or `params`. A record gives
  the parameters of its primary constructor. A C# doc names a parameter with `<param name="x">`.
- A Rust parameter gives the names that its pattern binds: `(a, b): (i32, i32)` gives `a` and `b`.
  `self` and `_` give no name. A Rust doc names a parameter with a bullet `` * `x` `` or
  `` - `x` `` below a `# Arguments` or `# Parameters` heading.
- A Go parameter gives every name of its declaration: `a, b int` gives `a` and `b`. A variadic
  parameter gives its name. A parameter with no name, and `_`, give none. A receiver and a type
  parameter are not parameters. GoDoc has no parameter tag, so the doc names no parameter and rule
  M3 has nothing to compare.
- A Java parameter gives its name, also for a varargs parameter. A record and a compact
  constructor give the components of the record. A Javadoc `@param x` names a parameter. An
  `@param <T>` names a type parameter and is not a name.
- A Kotlin parameter gives its name, also with a default value or `vararg`. A class gives the
  names of its primary constructor. A KDoc `@param x` or `@property x` names a parameter.
- A C or C++ parameter gives the name at the end of its declarator chain: `const char *name`,
  `int arr[]`, `int (*cb)(int)` and `Args&&... args` give `name`, `arr`, `cb` and `args`. A
  parameter with no name, `void` and `...` give none. A K&R parameter list gives the identifiers.
  A Doxygen doc names a parameter with `@param x`, `@param[in] x` or `\param x`.
- A PHP parameter gives its name without the `$`, also for a by-reference, variadic or promoted
  constructor parameter. A PHPDoc `@param type $x` names a parameter. The type can hold spaces.
- A Ruby parameter gives its name: a required, optional, splat, keyword, hash-splat or block
  parameter, and each name of a destructured parameter. An anonymous `*`, `**` and `&`, and `...`,
  give none. A YARD `@param x [Type]` or `@param [Type] x` names a parameter.

**A source file of C or C++ exports nothing.**

- Decision: a file with the suffix `.c`, `.cpp`, `.cc` or `.cxx` has no exported symbol. The
  symbols are in the report. The gate does not measure them.
- Rationale: the header is the contract of a C or C++ library. A caller reads the header, and a
  definition in a source file is an implementation detail. A rule that gated both would ask for the
  same doc twice.
- Trade-offs: a C program with no header gates nothing. The rule is one line in `cfamily.ts`
  (`isExported` returns the flag of the header). The measurement in `docs/parity-docs.md` holds
  no library without headers. The measurement does not test a library without headers.

**A declaration with several names makes the file unparsed.**

- Decision: the C and C++ reader reports a file as unparsed for three shapes. The first shape is
  one declaration of two or more functions (`int m1(void), m2(void);`). The second is a typedef
  with two or more declarators (`typedef struct P2 {..} P2, *P2Ptr;`). The third is a typedef of
  a named tag with a body and a pointer name (`typedef struct Point {..} *PointPtr;`). The check
  runs for the C grammar and for the C++ grammar.
- Rationale: the driver makes one symbol from one declaration node, with one name. Each of these
  shapes declares more names than that, so a name would disappear and the gate would pass without
  a notice. An unparsed file is an error that a reader sees.
- Trade-offs: a file with one such declaration reports no symbol at all, and so gates nothing. One
  symbol for each declarator would keep the file. Such symbols need a driver hook that returns several
  symbols for one node, each with a name, parameters and an anchor. `typedef struct _T {..}
  T, *PT;` is a common C idiom, and a header in that style gates nothing. The measurement in
  `docs/parity-docs.md` found no such file, so the driver has no such hook.

**Limits of the C and C++ reader.**

- A guard of the form `#ifdef __cplusplus` / `extern "C" {` / `#endif` makes an error node, because
  the brace crosses a preprocessor branch. The analyser writes a space over each character of such
  a guard before the parse, and keeps every line and column. A guard region that holds any other
  line stays as written. The parse then gives an error, and the file is unparsed.
- An export macro before the type (`EXPORT_API int f(int a);`) is an error node in both grammars.
  The file is unparsed. A rewrite would need the names of the macros.
- The C++ grammar reads `void g(int (&arr)[3]);` as a variable with an initialiser and gives no
  error node. The function would disappear without a notice. The analyser finds that shape and
  reports the file as unparsed.
- An Objective-C `.h` file reads as C++. It reports a parse error, which is the honest result.
- The Ruby heredoc, the PHP heredoc and nowdoc, and the C++ templates and concepts parse with no
  error node.

The coverage percentage is the exported symbols with a doc, divided by all exported symbols. The
count includes the symbols of test files. A report with no exported symbol shows 100.

**The scope of a run.** The percentage is over the kinds that the analysers count, and over no
other kind. A run that does not state this lets a reader take "90/90, PASS" for "each export has a
doc". So each run states its scope, and the rules below hold for `check`, `scan`, a run with
`--paths`, and the reports.

- The line `scope:` names the exported symbols of the run by kind, with the number of each kind.
  The kinds come from the symbols that the run counted, so the line cannot name a kind that the
  analysers did not read. With `--paths`, the line covers the changed files.
- The TypeScript and JavaScript analyser keeps a census of the export statements that it does not
  gate. Each export of such a file has one place: a counted symbol, or one count of the census.
  The census has five counts:
  - `constants`: each name that an exported `const`, `let` or `var` binds, when the option is off.
    The count `constantsMust` holds the MUST issues that these constants give with the option on.
    The issues are M1 for a constant with no doc, and M2 to M4 for a doc that breaks them. The run
    prints the count as "`--constants` adds N MUST issue(s)". A repository sees the cost of the
    switch. M5 (mixed dialects in one file) is not in the number.
  - `enums`: each exported `enum` and `const enum`.
  - `reExports`: each name of an export list (`export { a, b as c }`, with or without `from`), and
    each `export *` and `export * as ns`. A re-export declares nothing. The declaration is the place
    of the doc comment, so a re-export is out of scope, and the output says so.
  - `other`: a namespace or module, an ambient function (`export declare function`), `export =`,
    `export import`, and a default export of an expression or of an anonymous function or class.
    An overload signature is not in this count: the implementation is the symbol.
- The line `not checked` names the languages that have a census and prints the counts that are not
  zero. A census with no count prints `nothing found`.
- A language with no census (every language except TypeScript and JavaScript) has no count of what
  it skips. The line `not counted` names it. The run does not print zero for a number that nobody
  measured. In `coverage.json` the key `not_checked` is `null` when no parsed file has a census.
- The PASS line keeps its earlier text and adds the short form in parentheses:
  `PASS -- 90/90 exported symbols documented, 0 MUST issues (not checked: 49 constants, 264 re-exports; not counted: Python)`.
- A file that does not parse is in no count.
- A local declaration that an export list names (`function h() {}` and `export { h }`) is not an
  exported declaration. An exported declaration has an `export` statement around it. The census
  counts the list name, so the gap is visible.

**The option `constants`.** The option puts the exported constants in scope. The flag `--constants`
turns it on, `--no-constants` turns it off, and the key `"constants": true` of `.code-docs.json`
sets it. A flag wins over the key, and the key wins over the default. The default is off.
A version that turned it on would turn a green gate red in each repository that has an
undocumented constant. The option is available for `scan`, `stub` and `check`, so the coverage,
the stubs and the gate read the same population. It works with `--paths` and `--paths-from`: the
gate then reads the constants of the changed files.

- A statement with several names (`export const a = 1, b = 2;` and a destructuring) gives one
  symbol for each name. One doc comment above the statement documents each name. `stub` writes one
  stub for a statement.
- A constant that holds a function has the parameters of that function. The function is an arrow
  function, a function expression or a generator, also through `as`, `satisfies`, `!` and
  parentheses. Rule M3 compares the parameters with the `@param` lines. A constant with another value has no signature. Rule M3
  does not read its `@param` lines, because a comparison with an empty list would call each
  `@param` stale.
- A constant in a test file is exempt from M1, as any symbol of a test file is.
- With the option off, a constant is not a symbol: `symbols`, `exported_symbols`, the SHOULD
  count and the dialects of the report do not change.
- The census counts a name of a `declare` statement (`export declare const x: number`) too.

### 16.4 The rules

| Rule | Tier | The rule |
|---|---|---|
| M1 | MUST | An exported symbol has a doc. A test file is exempt. |
| M2 | MUST | The doc has a summary line. |
| M3 | MUST | The doc names no parameter that the signature lacks. |
| M4 | MUST | The doc holds no `TODO:` marker. |
| M5 | MUST | A file uses one doc dialect. |
| S2 | SHOULD | The summary ends with a full stop. |
| S5 | SHOULD | The doc does not repeat a type that the signature holds. |
| S6 | SHOULD | The prose follows Simplified Technical English. The detail names the `STE-*` rule. |

Only a MUST issue decides the exit code of `check`. A SHOULD issue is in the report and the gate
does not read it. A test file is a path below `test`, `tests`, `__tests__` or `spec`, or a file
named `test_*`, `*_test.*`, `*.test.*` or `*.spec.*`. A test file is exempt from M1 only. A stale
doc is wrong in a test file too, so M3, M4 and M5 still apply. A symbol with an M1 issue gets no
other issue, because every other rule reads the doc.

The dialects are `google`, `numpy` and `rest` for Python. TypeScript has `tsdoc` and `jsdoc`. The
dialect is `xmldoc` for C#, `rustdoc` for Rust, `godoc` for Go, `javadoc` for Java and `kdoc` for
Kotlin. C and C++ use `doxygen`, PHP uses `phpdoc` and Ruby uses `yard`. A C#
doc with an XML tag such as `<summary>` or `<param>` is
`xmldoc`. A Rust doc with a section heading such as `# Arguments`, `# Panics` or `# Examples` is
`rustdoc`. A Go doc whose first words are the name of the symbol, with an optional `A`, `An` or
`The` before it, is `godoc`. A Java doc with a tag such as `@param`, `@return` or `{@link}` is
`javadoc`. A Kotlin doc with a tag such as `@param`, `@property` or `@return` is `kdoc`. A C or C++ doc with a Doxygen tag
such as `@brief`, `@param` or `@return` is `doxygen`. A PHP doc with a tag such as `@param`, `@return`,
`@var` or `{@inheritdoc}` is `phpdoc`. A Ruby doc with a YARD tag such as `@param`, `@return`, `@option` or `@raise`
is `yard`. A comment with no marker of a dialect has none, and it never makes a file mixed. JSDoc puts a
`{type}` after a tag and TSDoc never does. Thus the `{type}` form is the evidence of JSDoc. M5
shows the dialects as a list in the Python style, for example `['jsdoc', 'tsdoc']`.

S5 reads an `Args` or `Parameters` block with a type in brackets in Python. In a `.ts` or `.tsx`
file, S5 reads a `{type}` after `@param`. In a `.js` file the brace is correct JSDoc, so S5 does
not apply there. The S6 check reads the prose of the doc. The prose has no comment delimiter, tag
line or code.

### 16.5 The stub writer

`stub` is the only part of the command that changes a source file. Seven properties make the change
safe.

1. A dry run is the default. A write needs `--apply`.
2. An existing doc is never changed. Only a symbol with an M1 issue gets a stub.
3. The insertions go bottom up. Each remaining insertion point stays valid.
4. The file is parsed again after the insertions. A file that no longer parses is not changed, and
   the output says `REVERTED`.
5. Every stub holds the marker `TODO:`. The gate fails on a surviving marker (M4), so a skeleton
   cannot become the finished doc.
6. The writer never writes through a link. The output names a skipped file as `SKIPPED`. The writer
   skips a symbolic link, and a file with a real path outside the root. A tracked link can point
   at a file of another repository. A write there changes a file that this run does not own.
7. A stub goes only above a declaration that starts its line. Another token can come first on the
   line, for example the end of a template or an earlier declaration. Then the output says
   `cannot place a stub` and names the symbol. A stub is a block on its own lines, and the writer
   cannot put such a block in the middle of a line.

The writer keeps the line ends of the file. A file with CRLF stays CRLF. A file that holds a
carriage return with no line feed is skipped, and the output names the file. A Python stub goes
inside the body, below the line that ends the signature. The writer finds that line from the code
of the signature only. The writer removes the strings and the comments. Then the writer counts the
round, square and curly brackets. The line is the first line at depth 0 that ends with a colon. Thus a
signature on many lines, a bracket in a default string and a comment after the colon all work. A
TypeScript stub goes above the outermost `export` statement, and thus above each decorator. A C#
stub goes above the declaration and thus above its attributes. A Rust stub goes above the first
attribute of the item. A Go stub goes above the declaration, or above the spec in a group, with the
indent of that line. A Java or Kotlin stub goes above the declaration and thus above its
annotations. A C or C++ stub goes above the declaration, and above the `template` line of a template.
A PHP stub goes above the attribute list. A Ruby stub goes above the `def`, `class` or `module` line. A stub of these languages writes no return line for a declaration that gives no value
back: a `void` method, a constructor, a Rust function with no return type, a Go function with no
result, or a Kotlin function with a block body and no return type. A Go stub is one line and has
no parameter section.

The style of a stub comes from `--style`. Each language of the registry has a list of styles and a
default:

| Language | Styles | Default |
|---|---|---|
| TypeScript, JavaScript | `tsdoc`, `jsdoc` | `tsdoc` |
| Python | `google`, `numpy`, `rest` | `google` |
| C# | `xmldoc` | `xmldoc` |
| Rust | `rustdoc` | `rustdoc` |
| Go | `godoc` | `godoc` |
| Java | `javadoc` | `javadoc` |
| Kotlin | `kdoc` | `kdoc` |
| C, C++ | `doxygen` | `doxygen` |
| PHP | `phpdoc` | `phpdoc` |
| Ruby | `yard` | `yard` |

With no flag, each file gets the default of its language. `--style=auto` takes the one dialect of
a file (section 16.4). A file with no dialect, or with two, gets the default. A named style must
belong to the language of each file that gets a stub. Otherwise the command exits 2 before the
command writes a file. The message names the file and its styles. Only the `jsdoc` style writes a
type slot, and the slot holds the marker. In a TypeScript file, rule S5 reports a filled type
slot, and the writer decides. The `jsdoc` style stays a TypeScript style, because `auto` must keep a
file in JSDoc in one dialect (rule M5). The `phpdoc` style writes `@param $x` with no type, and the `yard` style writes
`@param x` with no type bracket. The `doxygen` style starts with a `@brief` line. The Ruby entry has one style. An
`rdoc` style is not built, because no evidence selects it: `--style=auto` could never choose it. The
templates follow `mintlify/writer` (MIT); `NOTICE`
holds its licence.

`map` keeps its own regular-expression readers for C# and Rust, and its own scanner for C and C++ (section 14). They build the module
graph and need no comment and no parameter list. `docs` needs both, so it uses the tree-sitter
grammars. The golden sets `cs-repo` and `rs-repo` of `tests/golden/map` fix the output of the
`map` readers, so a later move of `map` to the grammars shows as a diff.

### 16.6 Differences from the Python tool

`docs/parity-docs.md` gives the measurement. The table lists each difference.

| Topic | Python tool | `repo-tools docs` |
|---|---|---|
| Python parser | The `ast` module. | Tree-sitter. The declarations and the lines are the same. A few errors that CPython finds while it builds the tree, for example `def f(*)` and `del f()`, pass here. |
| Python syntax error | `SyntaxError: ` and the message of CPython. | `SyntaxError: invalid syntax at line N`, or an `IndentationError`, a Python 2 statement or a leading zero. The line is the line of the first error node. |
| Byte-order mark in a Python file | The file does not parse. | The mark is removed, and the file parses. |
| Docstring text | Decoded by CPython. | Decoded with the same rules. `\N{name}` stays as written, because the tool has no table of Unicode names. |
| Order of the symbols | A Python file: breadth first (`ast.walk`). A TypeScript file: by line, and two symbols on one line in reverse order. | The order of the file, for both languages. |
| One-line summary | `/** Text. */` gives `Text. */`, so S2 fails. | The closing `*/` is not part of the summary. |
| STE of a comment | The delimiters count as words. | A delimiter is not prose. This removes false STE-LEN issues and finds the STE-REF issue of the first sentence. |
| `.tsx` and `.jsx` | The TypeScript grammar. | The TSX grammar, for the scan and for the check after a stub. |
| Root with no source file | `scan` and `check`: `PASS` with 0 of 0, exit 0. `stub`: a dry run of 0 stubs, exit 0. | Exit 1 with a message, for all three. |
| Root that is not a folder | The same pass, with 0 files. | Exit 2 with a message. |
| Malformed `.code-docs.json` | A Python trace, exit 1. | Exit 2 and one message. |
| Targets of `stub` | Each exported symbol with no doc, test files too. | Each symbol with an M1 issue. A test file is exempt from M1, so it gets no stub. |
| Line ends of `stub` | Writes LF in a file that had CRLF. | Keeps CRLF. |
| `--paths` | Compares the text of the paths. | Removes a `./` prefix and makes an absolute path relative to the root. A `note:` line names an unmeasured source path. |
| `exported_documented_pct` in JSON | A float: `55.0`. | A number: `55`. The key names are the same. |
| Line ends of standard output | The line end of the platform. | LF always (rule R1). |
| `COVERAGE.md` | Ends with a Verification list. The footer says that `check` recomputes each value of the report. | The same list. `check` measures the code again and does not read the file, and the footer says so. |
| Link in `stub --apply` | Writes through the link. A link to a file outside the root changes that file. | Skips the file and names it as `SKIPPED`. |
| Non-ASCII file name | Git quotes the name, the tool does not decode it, and the scan does not see the file. | The scan, `check` and `stub` see the file. |
| Quoted name in `--paths-from` | The quoted text matches no file, so the file is not checked and the gate passes. | Decodes the octal escapes and checks the file. |
| TypeScript stub on a shared line | Writes the block in the middle of the line, for example inside a template. Two declarations on one line get two blocks above both. | Writes above a declaration that starts its line. Names each other declaration. |
| Scope of a run | `PASS` shows the count and no kind. | Each run prints the lines `scope:`, `not checked` and `not counted` (section 16.3). The PASS line adds the short form in parentheses. |
| Exported constants | Not read. | Not read by default. `--constants` and the key `constants` read them (section 16.3). |
| End of a Python signature | A comment after the colon hides the colon, so the stub goes below a later line. A bracket in a default string gives a file that does not parse, and the write is reverted. | Reads the code of the signature only. Both cases get a stub in the right place. |
| `stub --path=.` | Matches no file, so a dry run plans 0 stubs. | Selects every file. |
| reST field with a type | `:param int x:` is not a field. A stale parameter passes M3. | The type is not part of the name. |
| JSDoc name with `$` or brackets | `foo$bar` gives `foo`, so M3 fails a correct doc. `[name]` is not read, so a stale optional parameter passes. | Reads both forms. |
| Parameter named `abstract` | M3 fails a correct doc. | Reads the name from the original source. |
| Binding pattern | `{ opts: { b } }` gives no `b`, so M3 fails a correct doc. `{ a = fallback }` gives `fallback`. | Gives the bound names: `b` and `a`. |
| NumPy description with a colon | A description line such as `Note: x` under a parameter gives a parameter `Note`, so M3 fails a correct doc. | Reads the entry lines only: the lines at the smallest indent of the section. |
| Stub of a signature over several lines | Takes the indent from the last signature line. An aligned argument line gives a file that does not parse, and the write is reverted. | Takes the indent of the first body line. |

## 17. The clones subcommand

`repo-tools clones` lists the functions of a repository and finds the functions that copy each
other. The command reads the source and writes nothing into the repository. The result is a list of
candidates for a refactoring audit. A person must read both bodies of a pair before any change. A
high score is a reason to look. A high score is not proof of a copy.

The command serves the owner of one repository during a refactoring. The command makes no claim that
a count or a score compares between repositories, settings or versions of the tool.

The command reads TypeScript, JavaScript, Rust, C and C++. Tree-sitter parses each file with the loader of
`repo-tools map` (section 14.1). One table maps a file extension to the reader of a language
(section 17.10).

### 17.1 The command

```
repo-tools clones [root] [--out=<dir>] [--config=<path>] [--src=<path>...]
                  [--min-nodes=<n>] [--shingle=<n>] [--near=<f>]
                  [--containment=<f>] [--containment-min=<n>]
                  [--rare=<n>] [--min-shared=<n>] [--list-errors=<n>]
                  [--include-tests] [--unreferenced] [--search-max-bytes=<n>]
                  [--macros=<name>,<name>...]
```

- The root is the first argument that is not a flag, or `--root=<path>`. The default is the
  current folder. A root that is not a folder exits 2.
- The command prints the summary to standard output. It writes files only when `--out` or the
  `clones.out` key names a folder.
- Each limit is a flag and a config key (section 17.5). A flag overrides the config file. The
  config file overrides the default.
- `--include-tests` and `--unreferenced` take no value. `--include-tests=false` is the same as the
  default. A bare flag turns the setting on.
- `--src` takes every argument up to the next flag, so the root goes before it. Any other flag
  with a value takes `--name=value` or `--name value`.
- An unknown flag, a missing value, a value of the wrong kind, a second root and an absolute path
  in `--src` or `--out` exit 2. Standard error shows the root as `<root>`.

The exit codes are:

| Code | Meaning |
|---|---|
| 0 | The run finished. The run can find no copy. |
| 1 | The root holds no function that the command can measure. |
| 2 | A usage error, a bad config file, or a root that is not a folder. |

A run that measures nothing is a failure and not a clean result. The summary of such a run would
look like a report that found no copy.

### 17.2 Modules

| Module | Job |
|---|---|
| `src/clones/index.ts` | The command: the flags, the exit codes and the output files. |
| `src/clones/settings.ts` | The defaults, and the merge of the flags, the config file and the defaults. |
| `src/clones/units.ts` | Finds the functions of one parsed TypeScript or JavaScript file. Gives each one a name, a kind and a line range. |
| `src/clones/rust.ts` | The same for Rust: the units, the normal form, and the test-code rules (section 17.9). |
| `src/clones/cpp.ts` | The same for C and C++: the units, the normal form, the test-code rule and the declaration sites (section 17.12). |
| `src/clones/cpp-text.ts` | The rewrite of the text of a C or C++ file that hides macros from the parser (section 17.12). |
| `src/clones/languages.ts` | The language table: file extension to reader (section 17.10). |
| `src/clones/references.ts` | The report of unreferenced public functions (section 17.11). |
| `src/clones/normalise.ts` | Turns a TypeScript or JavaScript function body into a sequence of node labels. |
| `src/clones/detect.ts` | Groups the exact copies and scores the near copies. |
| `src/clones/report.ts` | The summary text and the two JSON files. |

`src/config.ts` holds the keys of the `clones` section with the keys of the other sections.

### 17.3 What a unit is

A unit is a function that has a name and a body. The files are the TypeScript, JavaScript, Rust, C and C++
files of the census of `repo-tools map` (section 14.1), except the `.d.ts` files. The extension of a
file picks its reader (section 17.10). This section and section 17.4 describe the TypeScript and
JavaScript reader. Section 17.9 describes the Rust reader, and section 17.12 the C and C++ reader. With `src` set to
`auto`, the command reads the files of the `src` area. For Rust, `auto` reads the `src` folder of each
crate (section 17.9). This area holds each file that `map` does not
class as a test, a tool, a config file, a benchmark, an example or a document. With a list, the
command reads the files below each listed folder, in every area. A folder of `.` selects every file.
The command parses the text after the rewrites of section 16.3 for valid syntax that the grammar
cannot read. The rewrites keep the length, so each unit reads its lines and its text from the
original source.

| Source form | Kind | Name |
|---|---|---|
| A function or generator declaration | `function` | The declared name. |
| A variable that holds a function expression or an arrow function | `function` | The variable name. |
| A method of a class | `method` | The method name. |
| A constructor | `ctor` | `constructor`. |
| A `get` or `set` accessor | `get`, `set` | The property name. |
| A class field that holds a function | `field` | The field name. |
| A method or a property of an object literal that holds a function | `prop` | The key. |

A declaration or a variable inside a class has the kind `local`. The container of a unit is the name
of the nearest class, or an empty string. An anonymous function is not a unit, and its labels are
part of the body that holds it. A unit with fewer labels than `minNodes` is not kept. A unit that
sits inside another unit is a separate unit. The command never pairs a unit with a unit that
contains it.

A unit is `exported` when an export statement holds the declaration. The `doc` field holds the text
of the JSDoc block that ends directly above the declaration. The text stops before the first tag.
The field joins the lines with spaces and keeps the first 160 characters.

### 17.4 The normal form

The normaliser walks the body in pre-order. It writes one label for each named node:

- `ID` for an identifier. The lower-case name goes into the name set of the unit.
- `LIT` for a string, a number, a regular expression, `true`, `false` and `null`. `TPL` for each
  text fragment of a template string.
- The node type for any other node. A binary, unary, update or augmented assignment expression adds
  its operator, for example `binary_expression:+`.

Type syntax gives no label: type annotations, type arguments, type parameters, and the
declarations of types and interfaces. An `as` or `satisfies` expression, a non-null assertion and
an angle-bracket assertion give the label of the inner expression. Comments, decorators and
modifier keywords give no label.

Two functions that differ only in names, literals, types and comments have the same sequence. The
SHA-1 hash of the sequence is the `exactHash`. The SHA-1 hash of the body text without white space
is the `textHash`.

### 17.5 The settings

| Key | Flag | Default | Meaning |
|---|---|---|---|
| `src` | `--src` | `auto` | The folders to read, or `auto` for the `src` area. |
| `out` | `--out` | none | The folder for the two JSON files. |
| `minNodes` | `--min-nodes` | 50 | The smallest number of labels of a unit. |
| `shingleLength` | `--shingle` | 6 | The labels in one shingle. |
| `nearThreshold` | `--near` | 0.6 | The smallest Jaccard score of a near pair. |
| `containmentThreshold` | `--containment` | 0.9 | The smallest containment of a near pair. |
| `containmentMinShingles` | `--containment-min` | 20 | The smallest shingle count of the smaller unit, for the containment rule. |
| `rareShingleLimit` | `--rare` | 60 | A shingle in more units than this number does not pick candidate pairs. |
| `minSharedShingles` | `--min-shared` | 3 | The rare shingles that a candidate pair must share. |
| `parseErrorList` | `--list-errors` | 20 | The most paths of files with a parse error that the summary lists. |
| `includeTests` | `--include-tests` | false | Keep the units of test code (section 17.9). |
| `unreferenced` | `--unreferenced` | false | Add the report of unreferenced public functions (section 17.11). |
| `searchMaxBytes` | `--search-max-bytes` | 4194304 | The largest file, in bytes, that the report of section 17.11 reads. |
| `macros` | `--macros` | the CUDA qualifiers | The names of macros that the C and C++ reader blanks (section 17.12). |

The defaults are in `src/clones/settings.ts` only. A count must be an integer of 1 or more. A
threshold must be a number from 0 to 1. `includeTests` and `unreferenced` must be `true` or `false`. `macros` must be
a list of names of letters, digits and underscores. The flag takes the names separated by commas.

### 17.6 How the copies are found

1. **Exact groups.** Units with the same `exactHash` form a group. Units with the same `textHash`
   form a text group. A group has two or more units.
2. **Shingles.** A shingle is `shingleLength` labels in a row. The command hashes each shingle with
   32-bit FNV-1a. Two different shingles can have one hash. Such a collision raises a score a
   little, so a score is a hint and not a measurement.
3. **Candidates.** An index maps each shingle to its units. A shingle in more than
   `rareShingleLimit` units is skipped. A pair of units that share at least `minSharedShingles`
   rare shingles is a candidate.
4. **Scores.** `jStruct` is the Jaccard score of the two shingle sets. `contain` is the shared
   count divided by the size of the smaller set. `jNames` is the Jaccard score of the two name
   sets.
5. **Near pairs.** A candidate is a near pair when `jStruct` is at least `nearThreshold`. A candidate
   is also a near pair when `contain` is at least `containmentThreshold`. The containment case needs
   at least `containmentMinShingles` shingles in the smaller set. The pairs are in the order of `jStruct`
   (high first), then of the two ids.

A pair from an exact group is also a near pair with `jStruct` 1.

A group or a pair never holds two units of two languages. The detector keys an exact group by the
language and the hash, and it skips a candidate pair of two languages.

### 17.7 The output

The summary on standard output has five lines. Three more lines appear only on request or when they
have a value (see below):

- The file count, the parse-error count and the unit count.
  When the parse-error count is not 0, a list of the files follows this line (see below).
  A run that keeps a C or C++ unit adds the line `functions with a parse error=N` after that list (section 17.12).
- The 50th, 90th and 99th percentile and the maximum of the label counts.
- The exact groups, the units in them, and the text groups.
- The near pairs, in five bands of `jStruct`.
- The unit count of each folder. A folder is the first two folders of the path, or `.` for a
  file at the root.

A run that leaves out units of test code adds the line `test units left out=N` after the first line (and
after the list of files with a parse error). A run with `unreferenced` set adds the line
`unreferenced public functions (candidates)=N` at the end. It adds the line `unreferenced: files not
searched (over B bytes)=M` when M is not 0.

A file with parse errors still gives the units that tree-sitter recovered. The summary counts such
files, and a count of 0 is the clean result.

The list has the line `files with a parse error (N of M):` and one indented path on each following line.
The paths are in code-unit order. The list holds at most `parseErrorList` paths. The line reads
`(first N of M)` when M is larger. A file that gives no tree appears in the list. `clones.json` does
not hold `parseErrorList`. The setting changes only the display.

With an output folder, the command writes two files:

- `inventory.jsonl` has one JSON object for each unit: `id`, `file`, `name`, `container`, `kind`,
  `exported`, `startLine`, `endLine`, `loc`, `params`, `async`, `nodes`, `doc`, `exactHash` and
  `textHash`. A unit of test code adds `test: true` after `textHash`. No other unit has the key. A C or C++
  unit whose tree holds an error node adds `parseError: true` after that.
- `clones.json` has `params` (the settings of the run), `exactGroups`, `textGroups` and `near`.
  Each group is a list of unit ids. Each near pair has `a`, `b`, `jStruct`, `contain` and `jNames`.
  `params` leaves out `out`, `parseErrorList`, `includeTests`, `unreferenced`, `searchMaxBytes` and `macros`: these
  settings do not change how the detector compares two units. With `unreferenced` set, the file adds
  the key `unreferencedCandidates` (a list of unit ids) after `near`.

The units are in the order of the path (code units), then of the line. The files obey the rules R1,
R3 and R4 (section 4), so the same input gives the same bytes.

### 17.8 Limits

- The command reads TypeScript, JavaScript, Rust, C and C++. It does not read Python yet.
- A copy that a person renamed, reordered or split can score below `nearThreshold`. A pair that
  scores above it can still do different jobs.
- The command compares the shape of the code. A pair of functions with the same job and a different
  shape is not a candidate.
- A count of groups or pairs depends on the repository, the settings and the version. Two parsers
  give different pair counts on the same input (`docs/parity-clones.md`). Do not rank repositories
  by a count.
- A decorator before a top-level function, such as the AssemblyScript `@inline`, is a parse error in
  tree-sitter-typescript. The summary lists the file as a file with a parse error. The functions of the
  file still give units. On the AssemblyScript sources of MathTS, one of 26 files has the error, and
  all 16 functions of that file give units with `--min-nodes=1`.

### 17.9 The Rust reader

The reader handles the files with the extension `.rs`. It reads the units with the Rust grammar of
`repo-tools map`. It takes the doc walk, the attribute walk and the visibility test from the analyser
of `repo-tools docs` (`src/docs/rust.ts`).

**Which files.** With `src` set to `auto`, the reader reads the files of the `src` area (section 17.3) that
lie in the `src` folder of a crate. A crate is a folder with a `Cargo.toml`. A workspace gives one `src` folder
for each member. A crate below `tests/`, `examples/` or another folder that is not in the `src` area is not read. A repository with no
`Cargo.toml` reads the files of the `src` area (section 17.3). No `package.json` is needed. The
census skips `target/`. With a list in `src`, the reader reads every `.rs` file below each listed folder.

**Which units.**

| Source form | Kind | Name | Container |
|---|---|---|---|
| A `fn` item at module level | `function` | The function name. | An empty string. |
| A `fn` item in an `impl` or a `trait` block | `method` | The function name. | The type of the block. |
| A `fn` item in the body of a function or a closure | `local` | The function name. | The container of the outer unit. |
| A closure that `let` binds to a name | `closure` | The bound name. | The container of the outer unit. |

The container of `impl Type` is the text of the type, for example `Stack<T>`. The container of
`impl Trait for Type` is `Type as Trait`. The container of a `trait` block is the trait name. A `fn`
with no body (a trait signature) is not a unit. A closure that no `let` binds is not a unit, and its
labels are part of the body that holds it. A unit with fewer labels than `minNodes` is not kept. A nested
unit is a separate unit, and the command never pairs it with the unit that contains it.

**The fields.**

- `exported` is true when the `fn` has any `pub` form: `pub`, `pub(crate)`, `pub(super)` or
  `pub(in path)`. A `fn` in a `trait` block takes the visibility of the trait. A `fn` in an
  `impl Trait for Type` block is not exported. A `fn` or a closure inside a function body is not
  exported. The command does not test whether an enclosing `mod` is `pub`, so `exported` means
  "written with `pub`", and does not mean "reachable from outside the crate". This rule differs from
  the rule of `repo-tools docs`, which counts only the bare `pub` of a reachable path.
- `doc` is the text of the `///` lines (and the `/** */` comments) above the item. The walk steps over
  attributes and plain comments. The text stops before the first Markdown heading line (`# Examples`).
  The field joins the lines with spaces and keeps the first 160 characters.
- `startLine` is the line of the first attribute above the item, the way a TypeScript unit starts at its
  `export` keyword. A doc comment is not part of the range. `endLine` is the last line of the function.
- `params` counts the parameters without `self`. `async` is true for an `async fn` and an `async` closure.

**The normal form.** The walk follows section 17.4 with the node types of the Rust grammar:

- `ID` for an identifier or a field name. `LIT` for a string, a raw string, a character, a number
  and a boolean.
- The node type for any other node. A binary expression and a compound assignment add the operator,
  for example `binary_expression:+`. A unary expression adds its sign (`-`, `!` or `*`), and a range
  expression adds `..` or `..=`.
- Types give no label: the type of a parameter, a `let`, a cast, a turbofish, a `where` clause and a bound.
  A cast keeps the label `type_cast_expression`. Struct, enum, union and type declarations and `use`
  declarations inside a body give no label. Comments, attributes, lifetimes, loop labels, `mut`, `pub`
  and the `async` or `unsafe` modifier of a function give no label. A parenthesised expression gives the
  label of the inner expression.

**Macro calls.** The grammar gives a macro call as a name and a token tree, with no expressions inside.
The rule is:

- The label is `macro_invocation:` and the last segment of the macro path. The call `log::info!(...)`
  gives `macro_invocation:info`. The macro name is part of the label because a macro is a syntax
  extension, as an operator is. A call to `vec!` and a call to `format!` are not a renamed pair.
- The token tree gives the label `token_tree` and then one label for each token: `ID` for a name, `LIT`
  for a literal, `token_tree` for a nested tree, and `tt:` with the text for every other token. Thus a
  comma, an operator and a keyword stay, and `assert!(a == b)` and `assert!(a != b)` differ.
  A delimiter, a lifetime and a comment give no label.
- The command does not expand a macro. A function that a `macro_rules!` body defines is not a unit.

**Test code.** A unit is test code (and the inventory writes `test: true`) when:

- the function, or an item that holds it (`mod`, `impl`, `trait`, `fn`), has the attribute `#[test]`,
  `#[bench]`, `#[test_case]`, `#[rstest]`, a path that ends in `::test` (for example `#[tokio::test]`),
  or `#[cfg(...)]` with `test` outside `not(...)` (`cfg(test)` and `cfg(all(test, ...))`); or
- the file has the inner attribute `#![cfg(test)]`; or
- the path has a `tests/` or `benches/` folder, or the file is named `tests.rs`, `test.rs`, `*_test.rs` or
  `*_tests.rs`; or
- another file declares the module with `#[cfg(test)] mod name;`. The file `name.rs` or `name/mod.rs`
  in the module folder of the declaring file is test code. A `#[path]` attribute is not followed.

The command leaves out the units of test code unless `includeTests` is true. The summary counts the
units that it left out. The TypeScript reader has no such rule: a test file of a TypeScript repository
is outside the `src` area, and `--src` reads it as any other file.

### 17.10 The language table

`src/clones/languages.ts` holds one table of language readers. A reader has: the file suffixes, the
census language of `repo-tools map`, the rule that skips a census file, the `auto` rule, the grammar,
the rewrite of the text before the parse, the function that gives the units of a tree, and an optional
function that names the files that a file declares as test code. The command holds no test for a
language name. It asks the table.

A run selects the files of each language in the table and then picks the reader of each path by its
extension. A repository can hold more than one language. The units of two languages never form a group
or a pair (section 17.6). A new language is a new entry in the table and a new module of units.

### 17.11 Unreferenced public functions

With `unreferenced` set, the command lists the exported units whose name occurs once in the text of
the repository. The result is a list of candidates for a dead-code audit. It is not proof of dead code.

- **The search.** The command reads every file that the file census lists: the tracked files in a git
  work tree, or every file of a walk, without the folders that no walk enters (`target`, `node_modules`,
  `dist` and the others). The files are the source, the tests, the bindings and the documents. A file
  larger than `searchMaxBytes` and a binary file (a NUL byte in the first 8,000 bytes) are not searched.
  The summary counts the files over the limit.
- **The word.** A name is a run of letters, digits and underscores. The search counts each unit name over
  all files. A unit is a candidate when its name has at most one occurrence: the declaration itself. A
  reader can name places that declare a function and define nothing. The C and C++ reader does so for a
  prototype, a member declaration and a friend declaration (section 17.12). Such a place is not an
  occurrence, so a function that a header declares and a source file defines is a candidate when no
  other place names it.
- **The false negatives.** A comment, a string, a field and a second function with the same name count
  as a place. A name such as `new` or `len` is never a candidate. A recursive function is never a
  candidate. The report is a floor, and a person must check each candidate.
- **The false positives.** A function that code calls through a name that the text builds (a macro, a
  `format!` string, reflection) has one occurrence. A function that a binding generator names by another
  spelling also has one occurrence. In C and C++ the same holds for a function that generated code
  calls (a class that a SWIG interface wraps, a runtime that a generator writes into a header), and for a
  member that a template library calls by a fixed name (a customisation point).
- **The scope.** The report covers the units of the run, so a function below `minNodes` labels is not in it.
  Run with `--min-nodes=1` to cover every function. The report uses `exported` as section 17.9 defines it,
  so a `pub(crate)` function is a candidate. The report works for each language of the table.
- **Where it lives.** The report is part of `clones` and not of `repo-tools query`. `query` reads the graph
  that `map` writes and parses no source file. The report needs the function inventory (name, kind and
  `exported`), which only `clones` has, and a text search, which needs no graph.

### 17.12 The C and C++ reader

The reader handles the files of the census of C and C++ (section 14.7). A `.c` file uses the C grammar.
Every other file uses the C++ grammar, because a `.h` file can be either. The units of both are of the
language `cpp`. With `src` set to `auto`, the reader reads the files of the `src` area (section 17.3). With a
list, it reads every file of the census below each listed folder. The census leaves out the vendored
folders. The config keys `map.headerSuffixes`, `map.sourceSuffixes`, `map.vendorDirs` and `map.tests` apply to
`clones` too.

**Which units.**

| Source form | Kind | Name | Container |
|---|---|---|---|
| A function at namespace level, in an anonymous namespace or in an `extern "C"` block | `function` | The function name. | The namespaces, joined by `::`. An anonymous namespace adds no name. |
| A member function in the class body, or out of line (`void Foo::bar() {}`) | `method` | The function name. | The namespaces and the class, for example `ns::Foo`. |
| A constructor, in the class body or out of line | `ctor` | The class name. | As a method. |
| A destructor | `dtor` | `~Foo`. | As a method. |
| An operator, a conversion operator | `method`, or `function` when free | `operator==`, `operator bool`. | As a function or a method. |
| A function in the body of a function (a member of a local class) | `local` | The function name. | As a method. |
| A lambda that a variable or a data member holds (`auto f = [](...) {...};`) | `closure` | The name of the variable. | As the function that holds it, or the namespaces and classes. |

A template function, a template member and a specialization are units. The template header is part of
the unit, so `startLine` is the line of `template`. A single-line `extern "C" int f() {...}` starts at
`extern`. A specialization has the plain name, and the template arguments are not in the name. The
container of a member of `Foo<int>` is the text of the qualifier without white space: `Foo<int>`. Two
overloads and two specializations are two units with one name. A declaration with no body, `= default`
and `= delete` are no units. A lambda that no variable holds is no unit, and its labels are part of
the body that holds it. A function that is defined as `ns::f` out of line is a method when the same file
does not declare the namespace `ns`: the file alone cannot tell a class from a namespace. A unit with
fewer labels than `minNodes` is not kept. A nested unit is a separate unit, and the command never pairs it
with the unit that contains it.

**The fields.**

- `exported` is true when the function has external linkage and public access. A `static` function, a
  function in an anonymous namespace, a function in a function body, a lambda and a member that is not
  public in every enclosing class are not exported. A function that is defined out of line (`Foo::bar`)
  takes its flag from its declaration. The key of a declaration is the namespaces and the class, then the
  name (`ns::Foo::bar`). The function is exported when the run finds a declaration with the key and every
  declaration with the key is reachable: public in every enclosing class, not `virtual`, `override` or
  `final`, and not `static` at namespace level. The declaration can be in another file of the run. A
  definition with no declaration in the run is not exported, and neither is a definition whose
  qualifier the run cannot match with the namespaces of its declaration (a `using namespace` directive).
  A constructor, a destructor, an operator, `main`, and a function with `virtual`, `override` or `final`
  are never exported, so the report of section 17.11 never lists them.
- `doc` is the text of the `///`, `//!`, `/** */` and `/*! */` comments directly above the unit. The text
  stops before the first tag line, and `@brief` gives its text. The field keeps 160 characters.
- `params` counts the parameters. `f(void)` has none. `async` is false.
- `test` is true for the units of a test file. The census classes a file as a test when it lies in a
  `test`, `tests`, `unittest` or `unittests` folder, or when its name has the form `x_test.cc`, `test_x.cc` or
  `x_unittest.cc`. A folder that `map.tests` lists is a test folder too. A unit has no other test mark.
- `parseError` is true when the tree of the function holds an error node.

**The normal form.** The walk follows section 17.4 with the node types of the C++ grammar. It covers the
initializer list of a constructor and the body. The rules are:

- `ID` for a name, and `LIT` for a string, a character, a number, `true`, `false` and `nullptr`. The text of
  a string gives no label.
- The node type for any other node. A binary, unary, update and assignment expression adds its operator,
  a pointer expression adds `*` or `&`, and a member access adds `.` or `->`. A parenthesised expression gives the label of the inner
  expression. A `delete` expression adds `[]` when it deletes an array (`delete[] p`), and a lambda
  keeps the character of its default capture (`[=]` and `[&]`). The two forms of an increment (`++i` and `i++`)
  give one label, as in the TypeScript reader.
- A type gives no label: the type of a declaration, of a parameter, of a `new` and of a catch, the
  template arguments of a type, and the declarations of a class, a struct, a union, an enum, an alias and
  a `typedef`. So `std::vector<int>` and `std::map<int, std::string>` read the same.
- A qualifier or a storage word keeps its word: `const`, `volatile`, `static`, `extern` and `mutable` give
  `type_qualifier:const`, `storage_class_specifier:static` and so on. A local `const int x` and `int x` differ.
- A declarator keeps its shape: a pointer, a reference (`&`), a forwarding reference (`&&`) and an array. A
  local `auto& r`, `auto&& r`, `auto* r` and `auto r` differ. A type descriptor keeps its shape and loses its
  type name, so `(int)x` and `(int*)x` differ.
- A cast keeps its kind: `static_cast`, `dynamic_cast`, `const_cast` and `reinterpret_cast` give
  `cast:static_cast` and so on, and the type argument gives no label. The grammar reads a cast as a call of a
  template function, and a call to `foo<int>(x)` is a different thing.
- A call whose callee is one name of capital letters, digits and underscores, three characters or more,
  is a macro call by the convention of C and C++. It gives `macro:NAME`. The macro name is part of the label
  for the reason that holds for Rust (section 17.9): a macro is a syntax extension, and `LOG_ERROR(x)` and
  `LOG_INFO(x)` are not a renamed pair. Any other callee gives `ID`.
- A comment, an attribute, a `#define`, an `#include` and an alias give no label. A `#if` group inside a
  body gives its node types, and the condition gives names and literals.

**The signature.** The label sequence starts with the labels of the signature. A change in the way a
value passes is a change in what the function does, and the type names do not show it. The labels are:

- `sig:r=` and how the result passes: `val`, `ref`, `rref`, `ptr`, or a combination as `const-ref`. A
  constructor and a destructor have no such label.
- `sig:m=const`, `sig:m=&` and `sig:m=&&` for the qualifiers of a member function.
- `sig:p=` and the passing of each parameter, in the same form: `val`, `const-ref`, `ptr`, `...`.

`noexcept`, `virtual`, `override`, `static`, `inline`, `constexpr`, a default argument, the template
header and the type names give no label. Two functions with one body that differ in `const`, in a
reference or in a value have different label sequences. They are not in one exact group, and they stay
a near pair. This differs from Rust (section 17.9), where the types of the signature are not read.

**Macros that break the grammar.** A macro is not C++ text, so the parser can fail on it. The reader
rewrites the text before the parse. The rewrite changes a token to spaces. It keeps the length of the
text and each line break, so the positions of the tree hold. The unit lines and the text hash come from
the original text. The rewrite does not run a preprocessor: it evaluates no `#include`, `#define` or
`#if`, and a `#if` group keeps all its branches, except in the case of rule 3.

The rewrite applies these rules:

1. The guard of `extern "C"` in a header (`#ifdef __cplusplus`) is blanked, as in `repo-tools docs`.
2. The other rules read a view of the text with no comment, no string or character literal and no
   preprocessor line, so no rule reads one of them as code.
3. **Unbalanced `#if` group.** A `#if` group whose branches do not close what they open (two branches
   that each open a block, as `if (a) {` and `if (b) {`) gives the parser two openings and one closing.
   The rule keeps the first branch. It blanks the other branches, from the `#else` line to the `#endif`
   line, and the `#if` line too, because a group that holds half a block is a parse error. A group whose
   branches balance stays whole. The walk goes from the inside out, so a group hands the balance of what it
   keeps to the branch that holds it. The cost: a function that exists only in a pruned branch gives no unit. A `#if 0` group with an `#else` and no other branch keeps the `#else` branch, because the first branch is dead code.
4. **Class key.** In `class Macro Name :` and `struct Macro Name {`, two names follow the key. The first is
   a macro (an export or attribute macro). The rule blanks it. When the first name is a plain name and the
   second name has capital letters and an underscore (`struct Widget FINAL_CLASS : Base`), the second is the
   macro, and the rule blanks that one.
5. **Decoration.** A name directly before a type word (`int`, `void`, `unsigned`, `auto` and the others) or
   before `virtual`, `static`, `inline`, `extern`, `explicit`, `friend`, `typedef` or `constexpr` is a macro,
   because no declaration puts a type name there (`SIMD_INLINE int get()`). The rule blanks it.
6. **Leading name.** A name in front of a type and a name that end in `(` is a macro when a third name
   follows, or `const`: a declaration has a type and a name only (`CH_API AngleSet Convert(...)`,
   `SIMD_INLINE const Vec& get(...)`). The type can hold template arguments of up to 256 characters, and the name can be an
   operator. A name in front of `Class::Class(` is a macro too, because a constructor has no result type.
   A keyword in the row stops the rule. The rule blanks the first name.
7. **Launch configuration.** The rule blanks `<<<...>>>` of a CUDA kernel launch.
8. **Named macros.** The rule blanks each name of the setting `macros`, with its argument list when one
   follows. The default list holds the CUDA qualifiers (`__device__`, `__host__`, `__global__` and the
   others). The config key `clones.macros` and the flag `--macros=<name>,<name>` replace the list. A project
   puts the names of its own export macros here.
9. **Macros in a namespace or a class.** The walk tracks the blocks, so these rules apply only where no
   function body is open:
   - A call with a name of capital letters that stands alone on its line, with no semicolon
     (`CH_FACTORY_REGISTER(X)`), becomes a `;` and spaces: an empty declaration. A call that a `{`, a `:` or a
     header word (`const`, `noexcept`, `override`) follows is a function header, and the rule leaves it.
   - A call of that kind with a semicolon (`ALIGNED_ALLOCATOR();`) is blanked, unless an enclosing class has
     the name of the call: that is a constructor.
   - A name of capital letters alone on its line, before `}`, before an access word or at the end of the
     text (`Q_OBJECT`), is blanked.
   - A name of capital letters after `)` or after `const`, `noexcept` or `volatile`, and before `;` or `{`
     (`void f() OVERRIDE;`), is blanked.
   - A brace list as a default argument (`const V& v = {}`) becomes `0`, because the grammar cannot read it.

No rule holds the name of a project. A macro that no rule finds and the setting does not name (`EXPORT
const T& get()`) can give a parse error. The summary shows it.

**Parse errors.** The first line of the summary counts the files with a parse error (section 17.7). A
second line, `functions with a parse error=N`, counts the units whose tree holds an error node. The line
appears for a run that keeps at least one C or C++ unit, and not for other languages. A function that lies in an
error region and that the parser does not read as a function is in no unit and in neither count: the
count of files shows the region. The number of such files is a floor for the work of a person who reads
the result.

**Declarations.** A prototype, a member declaration and a friend declaration declare a function and
define nothing. The reader gives these places to the run. The report of section 17.11 does not count
them as a use of the name. The run also uses them to set the `exported` flag of a function that the
source defines out of line (see the fields above). The walk enters namespaces, classes, `extern "C"`
blocks and `#if` groups, and it does not read function bodies.

## 18. The api subcommand

`repo-tools api` writes one reference page for each public export of a TypeScript repository. The pages
are Markdown files that the repository commits. The command can also write HTML pages.

### 18.1 The command

```
repo-tools api [root] [--check] [--html=<dir>] [--stats]
               [--config=<path>] [--typescript=<dir>] [--source-ref=<ref>]
```

The exit codes are:

| Code | Meaning |
|---|---|
| 0 | The pages are written, or `--check` found each page current. |
| 1 | `--check` found a missing, stale or extra page, or hand-written content that matches no export. |
| 2 | An error in the flags, the config file, the compiler, the source or the hand-written content. |

An unknown flag exits 2. A wrong flag never starts a run that writes.

### 18.2 The compiler

`repo-tools` has no runtime dependency. A page needs inferred types, and only a compiler gives them. The
command loads the `typescript` package that the repository has installed. It looks in the root and then in the
folder of each entry. `--typescript` and the key `api.typescript` name another folder.

The command uses the `typescript/sync` entry. That entry is stable from version 7.1, so an older version exits
2 with the necessary version. The load runs code of the repository. Use the command only on a repository whose
`tsc` you also run.

The compiler client needs Node 20.16 or later. On macOS and Linux it takes the file descriptors of the pipes to its
child process from fields that only Node has. Under Bun, and thus in the compiled executable, `src/api/pipes.ts`
starts the child on two named pipes and gives their descriptors to the client.

The `typescript` package in the development dependencies of `repo-tools` gives the types and the test compiler.
The bundle does not hold it.

### 18.3 The extraction

- One program reads each group of entries with the same tsconfig. The tsconfig of an entry is its `tsconfig`
  key, else the nearest `tsconfig.json` up to the root. Without a file, `strict` is on.
- `workspacePaths` and the `workspaces` of the root `package.json` map a workspace package to its source.
- The command checks each file with re-exports and each file that declares an export. A module or a name that
  does not resolve exits 2.
- An export with the tag `@internal` is left out, unless `includeInternal` is true.
- A class page lists the public members that the repository declares. It leaves out private and protected
  members, names that start with `_`, and members that a library declares.
- Each overload is one line. The call, construct and index signatures of an interface are members.
- A value and a type with the same name give one page with both declarations. The import line imports the value.
- The source of an export that a library declares is the npm page of the library. Its category comes from the entry file.
- A type text is complete. The command never cuts a long type. It never holds a path. Names sort by code unit without regard to case.

### 18.4 The Markdown pages

The pages are below `markdownOut`: `<entry id>/<category>/<export>.md`, an index for each category and one root
index. `apiIndexOut` lists each export. The first rule of `categories` that is a part of the source path names
the category. Without a rule, the category is the folder below `src`.

The marker `<!-- BEGIN GENERATED (api-docs-gen) -->`, as one of the first ten lines, shows a generated page. Pages in committed repositories hold
this text. The marker text never changes. A run deletes an old page only when the page has the marker. A run that would
replace a file without the marker exits 2 and changes nothing.

The root index records the commit of the source links. `--check` uses the recorded commit, so a commit of the
pages does not make them stale. The comparison ignores CRLF line ends.

### 18.5 The hand-written content

A file `<contentDir>/<entry id>/<export>.json` or `.md` replaces parts of one page. The JSON keys are
`definition`, `unverified`, `usage`, `otherImports`, `details`, `members`, `exampleImports`, `examples`,
`seeAlsoText`, `seeAlso`, `surfaces` and `optionalDispatch`. The Markdown headings are `## Definition`,
`## Usage`, `## Other imports`, `## Details`, `## Examples` and `## See Also`. An unknown key or heading
exits 2. In the text, a link `(<export>.md)` gets the path of the page of that export, in each category. A file that matches no export and a folder that matches no entry are warnings, and they
fail `--check`. The content folder must be outside `markdownOut`.

### 18.6 The HTML pages

The HTML pages are the reference for a website, in the style of the MathTS reference:

- The home page shows the number of exports, the number of categories and the version. A card for each category
  shows its first names. The search field finds the category of an export name.
- A category page has a card for each export, in groups by kind. A card shows the description and the syntax, or
  the import line of an export without a call form.
- The API index has one row for each export, by entry and category.
- An export page has the sections Import, Usage, Details, Examples, Public members, Other imports, See also and
  Reference, in this order. A long Usage or member section starts closed.

No page holds a date, so `--check` can compare it. Each HTML page is one file with its style and its script. The writer escapes all text of the repository. A link
keeps its address only when the address is relative or has the scheme `http`, `https` or `mailto`.

### 18.7 Limits

- The command reads TypeScript only.
- It does not run the examples. An example without a recorded output says that it was not executed.
- It writes no text with a model.
