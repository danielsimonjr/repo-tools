# repo-tools documentation

An index of the documents of this folder. Each row names one file and its job.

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
| [architecture/](architecture/) | The architecture set: five hand-written documents and the generated reports. Run `repo-tools check . --docs=docs/architecture` to compare the numbers with the code. |

At the repository root: `README.md` is the user guide, `todo.md` is the task list, and
`CHANGELOG.md` holds the release history.

## Archive

[archive/](archive/) holds a plan document that has finished its work and that no live
check, script or test reads any more. No document is archived as of 2026-12-28.
`archive/README.md` records the candidates that were evaluated and why each one stays.
