# scripts/

Helper programs of this repository. Each row names the command that runs the script.

| Script | Command | Job |
|---|---|---|
| `build.ts` | `bun run build`, `bun run compile` | Builds `dist/cli.js` and the three compiled executables. Refuses to build when `node_modules` does not match `bun.lock`. |
| `lockcheck.ts` | called by `build.ts` | Compares `node_modules` with `bun.lock` and names each difference. |
| `smoke.ts` | `bun run smoke -- <command>` | Runs the smoke steps (design 12.1) against one built artifact. |
| `design-refs.ts` | `bun run check:design` | Finds each reference to a section of `docs/design.md` that has no heading with that number. |
| `docs-compare.ts` | `bun run compare:docs` | Compares two `docs scan` reports for the parity record in `docs/parity-docs.md`. |
| `fix-ledger-audit.ts` | `bun run audit:ledger` | Reverts each fix of `docs/fix-ledger-2.0.0.md` in a scratch copy and checks that a test of that fix fails. |
| `fix-ledger-mutations.ts` | used by the audit | The mutation of each fix that the audit applies. |
| `mutation-run.ts` | `bun run mutants:privacy` | Runs a list of mutants in a scratch copy and checks that an assertion fails each one. |
| `notice.ts` | `bun run notice` | Regenerates `NOTICE` from `notice-head.txt` and `notice-packages.json`. |
| `privacy-check.ts` | used by the tests | Runs `repo-tools privacy` with `scripts/privacy-config.json` for this repository. |
| `privacy-hash.ts` | `bun scripts/privacy-hash.ts ...` | Prints the denylist lines of `scripts/privacy-denylist.sha256`. Keep the plaintext word list out of the repository. |
| `update-depgraph-goldens.ts` | run by hand | Rewrites the depgraph goldens of `tests/golden`. |
| `update-docs-goldens.ts` | run by hand | Rewrites the docs goldens of `tests/golden`. |
| `update-map-goldens.ts` | run by hand | Rewrites the map goldens of `tests/golden`. |

Data files: `notice-head.txt`, `notice-packages.json`, `privacy-config.json`,
`privacy-accepted.txt`, `privacy-denylist.sha256`, and `mutants/privacy.json`.

This repository has no `tools/` folder. `scripts/` is the tool folder.
