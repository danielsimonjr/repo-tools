# repo-tools documentation

An index of the documents of this folder. Each row names one file and its job.

## Website

The [project site](https://danielsimonjr.com/repo-tools/) includes a searchable
[command reference](https://danielsimonjr.com/repo-tools/api/).
The generator reads the install and query examples from the README.
It calls the command dispatcher with `--help` for every registered subcommand.

Run these commands from the root of the repository.

```sh
bun install --frozen-lockfile
bun run docs:site
bun test tests/unit/site.test.ts
```

Serve the `site/` directory with a local HTTP server.
The landing page links to the command reference under `api/`.
The smoke test builds the pages twice and compares the files.

The [Site workflow](../.github/workflows/site.yml) runs on pushes to `main` and manual runs on `main`.
The build job has read access.
A separate job accepts only the two HTML files and creates the Pages artifact.
The deploy job publishes the artifact.
The final job compares both live pages with the build.
Select GitHub Actions as the Pages source after merge.

## Active documents

| Document | Job |
|---|---|
| [design.md](design.md) | The design of the tool, section by section. |
| [fix-ledger-2.0.0.md](fix-ledger-2.0.0.md) | How each 1.x fix maps onto the 2.0.0 engine. `bun run audit:ledger` reads it at run time. |
| [fix-ledger-audit.md](fix-ledger-audit.md) | The result of the fix-ledger audit. Generated; do not edit it by hand. |
| [parity-2.0.0.md](parity-2.0.0.md) | The parity record of the `map` engine against the Python tool. |
| [parity-check.md](parity-check.md) | The parity record of `check` against the Python tool. |
| [parity-clones.md](parity-clones.md) | The parity record of `clones` against the prototype script. |
| [parity-docs.md](parity-docs.md) | The parity record of `docs` against the Python tool. |
| [architecture/](architecture/) | Run `bun run tools:deps` to refresh the reports that support the five guides. Run `repo-tools check . --docs=docs/architecture` to compare the numbers with the code. |

At the repository root: `README.md` is the user guide, `todo.md` is the task list, and
`CHANGELOG.md` holds the release history.

## Archive

[archive/](archive/) holds a plan document that has finished its work and that no live
check, script or test reads any more. No document is archived as of 2026-12-28.
`archive/README.md` records the candidates that were evaluated and why each one stays.
