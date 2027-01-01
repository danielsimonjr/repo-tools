<!-- repo-map:no-verification -->
<!-- GENERATED FILE -- do not edit by hand.
     Regenerate with `repo-tools map`. -->

# Complete File Inventory

This report lists each source file that the map census finds, with a disposition. The census reads the files that git tracks. Outside a git work tree, it walks the folder. The census skips tool state, dependency folders and build output (for example `.git/`, `node_modules/`, `dist/` and `target/`), and `obj/` and `bin/` for C#.

**Language**: typescript

**Total files**: 395

## Disposition counts

| Disposition | Count | Meaning |
| --- | --: | --- |
| `reachable` | 128 | A `src`-area file that an entry root reaches. |
| `build-entry` | 3 | A `src`-area file that is an entry root, or an ambient `.d.ts` file that the compiler reads. |
| `test-only` | 0 | A `src`-area file that only a test reaches. |
| `orphan` | 0 | A `src`-area file that nothing reaches. Delete it, or wire it to a root. |
| `test` | 247 | A file in a `test/` or `tests/` folder, or a `*.test.ts` or `*.spec.ts` file. |
| `tool` | 16 | A file in a `tools/` or `scripts/` folder outside `src/`. |
| `config` | 1 | A `*.config.*` file of TypeScript or JavaScript. |
| `example` | 0 | A file in `examples/` or `docs/`. |
| `bench` | 0 | A file in `bench/` or `benchmarks/`, or a `*.bench.*` file. |
| **Total** | **395** | |

## Per-area counts

| Area | Files |
| --- | --: |
| `config` | 1 |
| `src` | 131 |
| `tests` | 247 |
| `tools` | 16 |

## Per-package counts

| Package | Files |
| --- | --: |
| `(root)` | 264 |
| `@danielsimonjr/repo-tools` | 131 |

## All files

| File | Package | Area | Disposition | Lines |
| --- | --- | --- | --- | --: |
| `scripts/build.ts` | (root) | tools | tool | 122 |
| `scripts/design-refs.ts` | (root) | tools | tool | 125 |
| `scripts/docs-compare.ts` | (root) | tools | tool | 554 |
| `scripts/fix-ledger-audit.ts` | (root) | tools | tool | 727 |
| `scripts/fix-ledger-mutations.ts` | (root) | tools | tool | 683 |
| `scripts/generate-site.mjs` | (root) | tools | tool | 58 |
| `scripts/lockcheck.ts` | (root) | tools | tool | 128 |
| `scripts/mutation-run.ts` | (root) | tools | tool | 467 |
| `scripts/notice.ts` | (root) | tools | tool | 54 |
| `scripts/privacy-check.ts` | (root) | tools | tool | 77 |
| `scripts/privacy-hash.ts` | (root) | tools | tool | 53 |
| `scripts/site.mjs` | (root) | tools | tool | 154 |
| `scripts/smoke.ts` | (root) | tools | tool | 614 |
| `scripts/update-depgraph-goldens.ts` | (root) | tools | tool | 19 |
| `scripts/update-docs-goldens.ts` | (root) | tools | tool | 107 |
| `scripts/update-map-goldens.ts` | (root) | tools | tool | 83 |
| `src/api/compiler.ts` | @danielsimonjr/repo-tools | src | reachable | 64 |
| `src/api/extract.ts` | @danielsimonjr/repo-tools | src | reachable | 583 |
| `src/api/html.ts` | @danielsimonjr/repo-tools | src | reachable | 437 |
| `src/api/index.ts` | @danielsimonjr/repo-tools | src | reachable | 342 |
| `src/api/jsdoc.ts` | @danielsimonjr/repo-tools | src | reachable | 85 |
| `src/api/markdown.ts` | @danielsimonjr/repo-tools | src | reachable | 292 |
| `src/api/model.ts` | @danielsimonjr/repo-tools | src | reachable | 138 |
| `src/api/overlays.ts` | @danielsimonjr/repo-tools | src | reachable | 283 |
| `src/api/pipes.ts` | @danielsimonjr/repo-tools | src | reachable | 71 |
| `src/api/settings.ts` | @danielsimonjr/repo-tools | src | reachable | 222 |
| `src/api/theme.ts` | @danielsimonjr/repo-tools | src | reachable | 160 |
| `src/assets.d.ts` | @danielsimonjr/repo-tools | src | build-entry | 5 |
| `src/bin.ts` | @danielsimonjr/repo-tools | src | build-entry | 8 |
| `src/check/claims.ts` | @danielsimonjr/repo-tools | src | reachable | 221 |
| `src/check/docs.ts` | @danielsimonjr/repo-tools | src | reachable | 45 |
| `src/check/index.ts` | @danielsimonjr/repo-tools | src | reachable | 183 |
| `src/check/line-refs.ts` | @danielsimonjr/repo-tools | src | reachable | 64 |
| `src/check/line-source.ts` | @danielsimonjr/repo-tools | src | reachable | 66 |
| `src/check/measure.ts` | @danielsimonjr/repo-tools | src | reachable | 52 |
| `src/check/metrics.ts` | @danielsimonjr/repo-tools | src | reachable | 70 |
| `src/check/verify.ts` | @danielsimonjr/repo-tools | src | reachable | 240 |
| `src/chunk/index.ts` | @danielsimonjr/repo-tools | src | reachable | 706 |
| `src/chunk/manifest.ts` | @danielsimonjr/repo-tools | src | reachable | 203 |
| `src/chunk/splitters.ts` | @danielsimonjr/repo-tools | src | reachable | 780 |
| `src/cli.ts` | @danielsimonjr/repo-tools | src | build-entry | 150 |
| `src/clones/cpp-text.ts` | @danielsimonjr/repo-tools | src | reachable | 604 |
| `src/clones/cpp.ts` | @danielsimonjr/repo-tools | src | reachable | 795 |
| `src/clones/detect.ts` | @danielsimonjr/repo-tools | src | reachable | 138 |
| `src/clones/index.ts` | @danielsimonjr/repo-tools | src | reachable | 388 |
| `src/clones/languages.ts` | @danielsimonjr/repo-tools | src | reachable | 123 |
| `src/clones/normalise.ts` | @danielsimonjr/repo-tools | src | reachable | 113 |
| `src/clones/references.ts` | @danielsimonjr/repo-tools | src | reachable | 78 |
| `src/clones/report.ts` | @danielsimonjr/repo-tools | src | reachable | 180 |
| `src/clones/rust.ts` | @danielsimonjr/repo-tools | src | reachable | 434 |
| `src/clones/settings.ts` | @danielsimonjr/repo-tools | src | reachable | 94 |
| `src/clones/units.ts` | @danielsimonjr/repo-tools | src | reachable | 272 |
| `src/compress/formats.ts` | @danielsimonjr/repo-tools | src | reachable | 455 |
| `src/compress/index.ts` | @danielsimonjr/repo-tools | src | reachable | 506 |
| `src/compress/legend.ts` | @danielsimonjr/repo-tools | src | reachable | 351 |
| `src/config.ts` | @danielsimonjr/repo-tools | src | reachable | 610 |
| `src/depgraph/analysis.ts` | @danielsimonjr/repo-tools | src | reachable | 395 |
| `src/depgraph/api-surface.ts` | @danielsimonjr/repo-tools | src | reachable | 800 |
| `src/depgraph/args.ts` | @danielsimonjr/repo-tools | src | reachable | 262 |
| `src/depgraph/coverage.ts` | @danielsimonjr/repo-tools | src | reachable | 280 |
| `src/depgraph/cycles.ts` | @danielsimonjr/repo-tools | src | reachable | 114 |
| `src/depgraph/description.ts` | @danielsimonjr/repo-tools | src | reachable | 76 |
| `src/depgraph/dirlist.ts` | @danielsimonjr/repo-tools | src | reachable | 54 |
| `src/depgraph/duplicates.ts` | @danielsimonjr/repo-tools | src | reachable | 555 |
| `src/depgraph/exclude.ts` | @danielsimonjr/repo-tools | src | reachable | 48 |
| `src/depgraph/extensions.ts` | @danielsimonjr/repo-tools | src | reachable | 197 |
| `src/depgraph/paths.ts` | @danielsimonjr/repo-tools | src | reachable | 60 |
| `src/depgraph/reporters/banner.ts` | @danielsimonjr/repo-tools | src | reachable | 34 |
| `src/depgraph/reporters/coverage.ts` | @danielsimonjr/repo-tools | src | reachable | 209 |
| `src/depgraph/reporters/duplicates.ts` | @danielsimonjr/repo-tools | src | reachable | 111 |
| `src/depgraph/reporters/json.ts` | @danielsimonjr/repo-tools | src | reachable | 178 |
| `src/depgraph/reporters/markdown.ts` | @danielsimonjr/repo-tools | src | reachable | 491 |
| `src/depgraph/reporters/surfaces.ts` | @danielsimonjr/repo-tools | src | reachable | 55 |
| `src/depgraph/reporters/yaml.ts` | @danielsimonjr/repo-tools | src | reachable | 44 |
| `src/depgraph/resolver.ts` | @danielsimonjr/repo-tools | src | reachable | 130 |
| `src/depgraph/roots.ts` | @danielsimonjr/repo-tools | src | reachable | 486 |
| `src/depgraph/types.ts` | @danielsimonjr/repo-tools | src | reachable | 210 |
| `src/depgraph/workspaces.ts` | @danielsimonjr/repo-tools | src | reachable | 174 |
| `src/docs/analyse.ts` | @danielsimonjr/repo-tools | src | reachable | 80 |
| `src/docs/cfamily.ts` | @danielsimonjr/repo-tools | src | reachable | 950 |
| `src/docs/comments.ts` | @danielsimonjr/repo-tools | src | reachable | 195 |
| `src/docs/csharp.ts` | @danielsimonjr/repo-tools | src | reachable | 174 |
| `src/docs/discovery.ts` | @danielsimonjr/repo-tools | src | reachable | 285 |
| `src/docs/go.ts` | @danielsimonjr/repo-tools | src | reachable | 179 |
| `src/docs/index.ts` | @danielsimonjr/repo-tools | src | reachable | 579 |
| `src/docs/java.ts` | @danielsimonjr/repo-tools | src | reachable | 232 |
| `src/docs/kotlin.ts` | @danielsimonjr/repo-tools | src | reachable | 275 |
| `src/docs/languages.ts` | @danielsimonjr/repo-tools | src | reachable | 181 |
| `src/docs/model.ts` | @danielsimonjr/repo-tools | src | reachable | 173 |
| `src/docs/php.ts` | @danielsimonjr/repo-tools | src | reachable | 223 |
| `src/docs/python.ts` | @danielsimonjr/repo-tools | src | reachable | 483 |
| `src/docs/report.ts` | @danielsimonjr/repo-tools | src | reachable | 345 |
| `src/docs/ruby.ts` | @danielsimonjr/repo-tools | src | reachable | 360 |
| `src/docs/rules.ts` | @danielsimonjr/repo-tools | src | reachable | 79 |
| `src/docs/rust.ts` | @danielsimonjr/repo-tools | src | reachable | 180 |
| `src/docs/stub.ts` | @danielsimonjr/repo-tools | src | reachable | 185 |
| `src/docs/styles.ts` | @danielsimonjr/repo-tools | src | reachable | 154 |
| `src/docs/typescript.ts` | @danielsimonjr/repo-tools | src | reachable | 593 |
| `src/io-types.ts` | @danielsimonjr/repo-tools | src | reachable | 10 |
| `src/io.ts` | @danielsimonjr/repo-tools | src | reachable | 98 |
| `src/map/adapter.ts` | @danielsimonjr/repo-tools | src | reachable | 172 |
| `src/map/artifacts.ts` | @danielsimonjr/repo-tools | src | reachable | 745 |
| `src/map/command.ts` | @danielsimonjr/repo-tools | src | reachable | 509 |
| `src/map/coverage.ts` | @danielsimonjr/repo-tools | src | reachable | 83 |
| `src/map/cpp-graph.ts` | @danielsimonjr/repo-tools | src | reachable | 220 |
| `src/map/cpp-includes.ts` | @danielsimonjr/repo-tools | src | reachable | 397 |
| `src/map/cpp-reports.ts` | @danielsimonjr/repo-tools | src | reachable | 246 |
| `src/map/cpp-stdlib.ts` | @danielsimonjr/repo-tools | src | reachable | 28 |
| `src/map/cpp.ts` | @danielsimonjr/repo-tools | src | reachable | 659 |
| `src/map/cycles.ts` | @danielsimonjr/repo-tools | src | reachable | 178 |
| `src/map/discovery.ts` | @danielsimonjr/repo-tools | src | reachable | 636 |
| `src/map/grammars.ts` | @danielsimonjr/repo-tools | src | reachable | 120 |
| `src/map/graph.ts` | @danielsimonjr/repo-tools | src | reachable | 714 |
| `src/map/layers.ts` | @danielsimonjr/repo-tools | src | reachable | 85 |
| `src/map/markdown.ts` | @danielsimonjr/repo-tools | src | reachable | 235 |
| `src/map/package-field.ts` | @danielsimonjr/repo-tools | src | reachable | 19 |
| `src/map/parsing.ts` | @danielsimonjr/repo-tools | src | reachable | 894 |
| `src/map/python-stdlib.ts` | @danielsimonjr/repo-tools | src | reachable | 300 |
| `src/map/query.ts` | @danielsimonjr/repo-tools | src | reachable | 139 |
| `src/map/reports.ts` | @danielsimonjr/repo-tools | src | reachable | 114 |
| `src/map/resolvers.ts` | @danielsimonjr/repo-tools | src | reachable | 325 |
| `src/map/schema.ts` | @danielsimonjr/repo-tools | src | reachable | 237 |
| `src/map/surfaces.ts` | @danielsimonjr/repo-tools | src | reachable | 176 |
| `src/map/units.ts` | @danielsimonjr/repo-tools | src | reachable | 115 |
| `src/mask.ts` | @danielsimonjr/repo-tools | src | reachable | 267 |
| `src/privacy/accept.ts` | @danielsimonjr/repo-tools | src | reachable | 138 |
| `src/privacy/config.ts` | @danielsimonjr/repo-tools | src | reachable | 213 |
| `src/privacy/git.ts` | @danielsimonjr/repo-tools | src | reachable | 107 |
| `src/privacy/hooks.ts` | @danielsimonjr/repo-tools | src | reachable | 405 |
| `src/privacy/index.ts` | @danielsimonjr/repo-tools | src | reachable | 403 |
| `src/privacy/policy.ts` | @danielsimonjr/repo-tools | src | reachable | 146 |
| `src/privacy/rules.ts` | @danielsimonjr/repo-tools | src | reachable | 499 |
| `src/privacy/scan.ts` | @danielsimonjr/repo-tools | src | reachable | 667 |
| `src/py.ts` | @danielsimonjr/repo-tools | src | reachable | 183 |
| `src/query/args.ts` | @danielsimonjr/repo-tools | src | reachable | 234 |
| `src/query/commands.ts` | @danielsimonjr/repo-tools | src | reachable | 255 |
| `src/query/graph.ts` | @danielsimonjr/repo-tools | src | reachable | 57 |
| `src/query/index.ts` | @danielsimonjr/repo-tools | src | reachable | 151 |
| `src/query/load.ts` | @danielsimonjr/repo-tools | src | reachable | 124 |
| `src/query/order.ts` | @danielsimonjr/repo-tools | src | reachable | 379 |
| `src/query/safety.ts` | @danielsimonjr/repo-tools | src | reachable | 100 |
| `src/sort.ts` | @danielsimonjr/repo-tools | src | reachable | 18 |
| `src/ste/index.ts` | @danielsimonjr/repo-tools | src | reachable | 305 |
| `src/ste/markdown.ts` | @danielsimonjr/repo-tools | src | reachable | 241 |
| `src/ste/prose.ts` | @danielsimonjr/repo-tools | src | reachable | 104 |
| `src/ste/rules.ts` | @danielsimonjr/repo-tools | src | reachable | 110 |
| `src/ste/since.ts` | @danielsimonjr/repo-tools | src | reachable | 95 |
| `tests/fixtures/chunk/module.ts` | (root) | tests | test | 51 |
| `tests/fixtures/chunk/parser.ts` | (root) | tests | test | 59 |
| `tests/fixtures/compress/sample.js` | (root) | tests | test | 21 |
| `tests/fixtures/compress/sample.ts` | (root) | tests | test | 27 |
| `tests/fixtures/depgraph/mini-repo/src/B.ts` | (root) | tests | test | 13 |
| `tests/fixtures/depgraph/mini-repo/src/Z/index.ts` | (root) | tests | test | 1 |
| `tests/fixtures/depgraph/mini-repo/src/Z/loop.ts` | (root) | tests | test | 6 |
| `tests/fixtures/depgraph/mini-repo/src/Z/zed.ts` | (root) | tests | test | 10 |
| `tests/fixtures/depgraph/mini-repo/src/_x.ts` | (root) | tests | test | 4 |
| `tests/fixtures/depgraph/mini-repo/src/a.ts` | (root) | tests | test | 17 |
| `tests/fixtures/depgraph/mini-repo/src/ambient.d.ts` | (root) | tests | test | 1 |
| `tests/fixtures/depgraph/mini-repo/src/cli.ts` | (root) | tests | test | 6 |
| `tests/fixtures/depgraph/mini-repo/src/dyn.ts` | (root) | tests | test | 2 |
| `tests/fixtures/depgraph/mini-repo/src/index.ts` | (root) | tests | test | 7 |
| `tests/fixtures/depgraph/mini-repo/src/orphan.ts` | (root) | tests | test | 2 |
| `tests/fixtures/depgraph/mini-repo/src/ping.ts` | (root) | tests | test | 6 |
| `tests/fixtures/depgraph/mini-repo/src/pong.ts` | (root) | tests | test | 5 |
| `tests/fixtures/depgraph/mini-repo/src/register.ts` | (root) | tests | test | 2 |
| `tests/fixtures/depgraph/mini-repo/src/util/index.ts` | (root) | tests | test | 4 |
| `tests/fixtures/depgraph/mini-repo/src/view.tsx` | (root) | tests | test | 4 |
| `tests/fixtures/depgraph/mini-repo/tests/a.test.ts` | (root) | tests | test | 3 |
| `tests/fixtures/depgraph/mini-repo/tests/barrel.test.ts` | (root) | tests | test | 3 |
| `tests/fixtures/depgraph/mono-repo/packages/cli/src/format.ts` | (root) | tests | test | 4 |
| `tests/fixtures/depgraph/mono-repo/packages/cli/src/main.ts` | (root) | tests | test | 5 |
| `tests/fixtures/depgraph/mono-repo/packages/core/src/index.ts` | (root) | tests | test | 3 |
| `tests/fixtures/depgraph/mono-repo/packages/core/src/internal.ts` | (root) | tests | test | 2 |
| `tests/fixtures/depgraph/mono-repo/packages/core/src/math.ts` | (root) | tests | test | 11 |
| `tests/fixtures/depgraph/mono-repo/packages/core/src/types.ts` | (root) | tests | test | 2 |
| `tests/fixtures/depgraph/mono-repo/packages/core/src/worker.ts` | (root) | tests | test | 4 |
| `tests/fixtures/depgraph/mono-repo/packages/core/tests/math.test.ts` | (root) | tests | test | 3 |
| `tests/fixtures/depgraph/mono-repo/packages/core/tsup.config.ts` | (root) | config | config | 6 |
| `tests/fixtures/depgraph/pnpm-repo/apps/web/src/index.ts` | (root) | tests | test | 4 |
| `tests/fixtures/depgraph/pnpm-repo/apps/web/tests/index.test.ts` | (root) | tests | test | 3 |
| `tests/fixtures/depgraph/pnpm-repo/packages/core/src/index.ts` | (root) | tests | test | 6 |
| `tests/fixtures/depgraph/pnpm-repo/packages/util/src/index.ts` | (root) | tests | test | 4 |
| `tests/fixtures/docs/mixed-repo/src/jsdoc.js` | (root) | tests | test | 14 |
| `tests/fixtures/docs/mixed-repo/src/mixed.ts` | (root) | tests | test | 17 |
| `tests/fixtures/docs/mixed-repo/src/tsdoc.ts` | (root) | tests | test | 32 |
| `tests/fixtures/extension/probe.mjs` | (root) | tests | test | 15 |
| `tests/golden/chunk/typescript/chunks/001-imports.ts` | (root) | tests | test | 8 |
| `tests/golden/chunk/typescript/chunks/002-function-render.ts` | (root) | tests | test | 9 |
| `tests/golden/chunk/typescript/chunks/003-const-quote-re.ts` | (root) | tests | test | 2 |
| `tests/golden/chunk/typescript/chunks/004-function-escaped.ts` | (root) | tests | test | 5 |
| `tests/golden/chunk/typescript/chunks/005-class-box.ts` | (root) | tests | test | 14 |
| `tests/golden/chunk/typescript/chunks/006-interface-shape.ts` | (root) | tests | test | 3 |
| `tests/golden/chunk/typescript/chunks/007-type-pair.ts` | (root) | tests | test | 1 |
| `tests/golden/chunk/typescript/chunks/008-enum-color.ts` | (root) | tests | test | 4 |
| `tests/golden/chunk/typescript/chunks/009-function-helper.ts` | (root) | tests | test | 3 |
| `tests/golden/chunk/typescript/chunks/010-const-limit.ts` | (root) | tests | test | 1 |
| `tests/golden/chunk/typescript/merged.ts` | (root) | tests | test | 59 |
| `tests/golden/compress/js.aggressive.compact.js` | (root) | tests | test | 1 |
| `tests/golden/compress/js.light.compact.js` | (root) | tests | test | 21 |
| `tests/golden/compress/js.medium.compact.js` | (root) | tests | test | 15 |
| `tests/golden/compress/ts.aggressive.compact.ts` | (root) | tests | test | 1 |
| `tests/golden/compress/ts.light.compact.ts` | (root) | tests | test | 27 |
| `tests/golden/compress/ts.medium.compact.ts` | (root) | tests | test | 17 |
| `tests/golden/docs/mixed-repo/sources/src/jsdoc.js` | (root) | tests | test | 21 |
| `tests/golden/docs/mixed-repo/sources/src/mixed.ts` | (root) | tests | test | 17 |
| `tests/golden/docs/mixed-repo/sources/src/tsdoc.ts` | (root) | tests | test | 48 |
| `tests/unit/anchors.ts` | (root) | tests | test | 75 |
| `tests/unit/api-command.test.ts` | (root) | tests | test | 367 |
| `tests/unit/api-parts.test.ts` | (root) | tests | test | 109 |
| `tests/unit/api-surface.test.ts` | (root) | tests | test | 297 |
| `tests/unit/build.test.ts` | (root) | tests | test | 257 |
| `tests/unit/check-claims.test.ts` | (root) | tests | test | 120 |
| `tests/unit/check-command.test.ts` | (root) | tests | test | 582 |
| `tests/unit/check-line-refs.test.ts` | (root) | tests | test | 94 |
| `tests/unit/check-metrics.test.ts` | (root) | tests | test | 125 |
| `tests/unit/check-sourced-rows.test.ts` | (root) | tests | test | 215 |
| `tests/unit/check-verify.test.ts` | (root) | tests | test | 357 |
| `tests/unit/chunk-golden.ts` | (root) | tests | test | 70 |
| `tests/unit/chunk-review-2.test.ts` | (root) | tests | test | 348 |
| `tests/unit/chunk-review.test.ts` | (root) | tests | test | 376 |
| `tests/unit/chunk.test.ts` | (root) | tests | test | 322 |
| `tests/unit/ci-workflow.test.ts` | (root) | tests | test | 24 |
| `tests/unit/cli.test.ts` | (root) | tests | test | 123 |
| `tests/unit/clones-command.test.ts` | (root) | tests | test | 556 |
| `tests/unit/clones-cpp-command.test.ts` | (root) | tests | test | 452 |
| `tests/unit/clones-cpp.test.ts` | (root) | tests | test | 786 |
| `tests/unit/clones-detect.test.ts` | (root) | tests | test | 225 |
| `tests/unit/clones-rust-command.test.ts` | (root) | tests | test | 515 |
| `tests/unit/clones-rust.test.ts` | (root) | tests | test | 411 |
| `tests/unit/clones-settings.test.ts` | (root) | tests | test | 215 |
| `tests/unit/clones-units.test.ts` | (root) | tests | test | 237 |
| `tests/unit/compress-golden.test.ts` | (root) | tests | test | 134 |
| `tests/unit/compress.test.ts` | (root) | tests | test | 696 |
| `tests/unit/config.test.ts` | (root) | tests | test | 352 |
| `tests/unit/depgraph-analysis.test.ts` | (root) | tests | test | 187 |
| `tests/unit/depgraph-api-surface.test.ts` | (root) | tests | test | 142 |
| `tests/unit/depgraph-args.test.ts` | (root) | tests | test | 65 |
| `tests/unit/depgraph-census-refusal.test.ts` | (root) | tests | test | 187 |
| `tests/unit/depgraph-config-wiring.test.ts` | (root) | tests | test | 266 |
| `tests/unit/depgraph-duplicate-gate.test.ts` | (root) | tests | test | 246 |
| `tests/unit/depgraph-duplicates.test.ts` | (root) | tests | test | 293 |
| `tests/unit/depgraph-exit.test.ts` | (root) | tests | test | 91 |
| `tests/unit/depgraph-extensions.test.ts` | (root) | tests | test | 241 |
| `tests/unit/depgraph-f1.test.ts` | (root) | tests | test | 50 |
| `tests/unit/depgraph-f10.test.ts` | (root) | tests | test | 46 |
| `tests/unit/depgraph-f11.test.ts` | (root) | tests | test | 31 |
| `tests/unit/depgraph-f12.test.ts` | (root) | tests | test | 59 |
| `tests/unit/depgraph-f13.test.ts` | (root) | tests | test | 45 |
| `tests/unit/depgraph-f14.test.ts` | (root) | tests | test | 69 |
| `tests/unit/depgraph-f15.test.ts` | (root) | tests | test | 34 |
| `tests/unit/depgraph-f16.test.ts` | (root) | tests | test | 42 |
| `tests/unit/depgraph-f17.test.ts` | (root) | tests | test | 126 |
| `tests/unit/depgraph-f18.test.ts` | (root) | tests | test | 31 |
| `tests/unit/depgraph-f19.test.ts` | (root) | tests | test | 40 |
| `tests/unit/depgraph-f2.test.ts` | (root) | tests | test | 60 |
| `tests/unit/depgraph-f20.test.ts` | (root) | tests | test | 41 |
| `tests/unit/depgraph-f21.test.ts` | (root) | tests | test | 98 |
| `tests/unit/depgraph-f22.test.ts` | (root) | tests | test | 47 |
| `tests/unit/depgraph-f23.test.ts` | (root) | tests | test | 28 |
| `tests/unit/depgraph-f24.test.ts` | (root) | tests | test | 40 |
| `tests/unit/depgraph-f25.test.ts` | (root) | tests | test | 33 |
| `tests/unit/depgraph-f26.test.ts` | (root) | tests | test | 267 |
| `tests/unit/depgraph-f27.test.ts` | (root) | tests | test | 41 |
| `tests/unit/depgraph-f28.test.ts` | (root) | tests | test | 31 |
| `tests/unit/depgraph-f29.test.ts` | (root) | tests | test | 32 |
| `tests/unit/depgraph-f3.test.ts` | (root) | tests | test | 48 |
| `tests/unit/depgraph-f30.test.ts` | (root) | tests | test | 62 |
| `tests/unit/depgraph-f31.test.ts` | (root) | tests | test | 35 |
| `tests/unit/depgraph-f32.test.ts` | (root) | tests | test | 34 |
| `tests/unit/depgraph-f33.test.ts` | (root) | tests | test | 34 |
| `tests/unit/depgraph-f34.test.ts` | (root) | tests | test | 129 |
| `tests/unit/depgraph-f35.test.ts` | (root) | tests | test | 74 |
| `tests/unit/depgraph-f36.test.ts` | (root) | tests | test | 61 |
| `tests/unit/depgraph-f37.test.ts` | (root) | tests | test | 45 |
| `tests/unit/depgraph-f38.test.ts` | (root) | tests | test | 46 |
| `tests/unit/depgraph-f39.test.ts` | (root) | tests | test | 70 |
| `tests/unit/depgraph-f4.test.ts` | (root) | tests | test | 34 |
| `tests/unit/depgraph-f40.test.ts` | (root) | tests | test | 47 |
| `tests/unit/depgraph-f41.test.ts` | (root) | tests | test | 45 |
| `tests/unit/depgraph-f42.test.ts` | (root) | tests | test | 72 |
| `tests/unit/depgraph-f43.test.ts` | (root) | tests | test | 173 |
| `tests/unit/depgraph-f44.test.ts` | (root) | tests | test | 34 |
| `tests/unit/depgraph-f5.test.ts` | (root) | tests | test | 31 |
| `tests/unit/depgraph-f6.test.ts` | (root) | tests | test | 68 |
| `tests/unit/depgraph-f7.test.ts` | (root) | tests | test | 72 |
| `tests/unit/depgraph-f8.test.ts` | (root) | tests | test | 34 |
| `tests/unit/depgraph-f9.test.ts` | (root) | tests | test | 41 |
| `tests/unit/depgraph-inventory-coverage.test.ts` | (root) | tests | test | 115 |
| `tests/unit/depgraph-m1.test.ts` | (root) | tests | test | 126 |
| `tests/unit/depgraph-parse.test.ts` | (root) | tests | test | 64 |
| `tests/unit/depgraph-paths.test.ts` | (root) | tests | test | 27 |
| `tests/unit/depgraph-r1.test.ts` | (root) | tests | test | 51 |
| `tests/unit/depgraph-report.test.ts` | (root) | tests | test | 257 |
| `tests/unit/depgraph-scan.test.ts` | (root) | tests | test | 177 |
| `tests/unit/depgraph-tsx.test.ts` | (root) | tests | test | 52 |
| `tests/unit/design-refs.test.ts` | (root) | tests | test | 149 |
| `tests/unit/docs-cfamily.test.ts` | (root) | tests | test | 498 |
| `tests/unit/docs-command.test.ts` | (root) | tests | test | 584 |
| `tests/unit/docs-comments.test.ts` | (root) | tests | test | 92 |
| `tests/unit/docs-compare.test.ts` | (root) | tests | test | 423 |
| `tests/unit/docs-csharp.test.ts` | (root) | tests | test | 194 |
| `tests/unit/docs-discovery.test.ts` | (root) | tests | test | 260 |
| `tests/unit/docs-go.test.ts` | (root) | tests | test | 195 |
| `tests/unit/docs-golden.test.ts` | (root) | tests | test | 35 |
| `tests/unit/docs-helpers.ts` | (root) | tests | test | 90 |
| `tests/unit/docs-java.test.ts` | (root) | tests | test | 279 |
| `tests/unit/docs-kotlin.test.ts` | (root) | tests | test | 302 |
| `tests/unit/docs-languages.test.ts` | (root) | tests | test | 50 |
| `tests/unit/docs-php.test.ts` | (root) | tests | test | 175 |
| `tests/unit/docs-python.test.ts` | (root) | tests | test | 396 |
| `tests/unit/docs-report.test.ts` | (root) | tests | test | 162 |
| `tests/unit/docs-review.test.ts` | (root) | tests | test | 249 |
| `tests/unit/docs-ruby.test.ts` | (root) | tests | test | 299 |
| `tests/unit/docs-rust.test.ts` | (root) | tests | test | 210 |
| `tests/unit/docs-scope.test.ts` | (root) | tests | test | 684 |
| `tests/unit/docs-stub.test.ts` | (root) | tests | test | 281 |
| `tests/unit/docs-styles.test.ts` | (root) | tests | test | 328 |
| `tests/unit/docs-typescript.test.ts` | (root) | tests | test | 642 |
| `tests/unit/dynamic-imports.ts` | (root) | tests | test | 25 |
| `tests/unit/entry-roots-build-configs.test.ts` | (root) | tests | test | 129 |
| `tests/unit/entry-roots-noemit.test.ts` | (root) | tests | test | 84 |
| `tests/unit/fix-ledger-audit.test.ts` | (root) | tests | test | 444 |
| `tests/unit/git-env.ts` | (root) | tests | test | 39 |
| `tests/unit/golden-depgraph.test.ts` | (root) | tests | test | 20 |
| `tests/unit/io.test.ts` | (root) | tests | test | 32 |
| `tests/unit/lockcheck.test.ts` | (root) | tests | test | 123 |
| `tests/unit/map-adapter.test.ts` | (root) | tests | test | 179 |
| `tests/unit/map-ambient-declaration.test.ts` | (root) | tests | test | 42 |
| `tests/unit/map-artifacts-e2e.test.ts` | (root) | tests | test | 228 |
| `tests/unit/map-artifacts.test.ts` | (root) | tests | test | 844 |
| `tests/unit/map-command.test.ts` | (root) | tests | test | 274 |
| `tests/unit/map-coverage.test.ts` | (root) | tests | test | 298 |
| `tests/unit/map-cpp-census.test.ts` | (root) | tests | test | 152 |
| `tests/unit/map-cpp-e2e.test.ts` | (root) | tests | test | 334 |
| `tests/unit/map-cpp-includes.test.ts` | (root) | tests | test | 332 |
| `tests/unit/map-cpp-reader.test.ts` | (root) | tests | test | 348 |
| `tests/unit/map-discovery.test.ts` | (root) | tests | test | 375 |
| `tests/unit/map-golden.test.ts` | (root) | tests | test | 48 |
| `tests/unit/map-graph-e2e.test.ts` | (root) | tests | test | 243 |
| `tests/unit/map-graph.test.ts` | (root) | tests | test | 601 |
| `tests/unit/map-layers.test.ts` | (root) | tests | test | 142 |
| `tests/unit/map-markdown.test.ts` | (root) | tests | test | 152 |
| `tests/unit/map-open-items.test.ts` | (root) | tests | test | 139 |
| `tests/unit/map-overwrite-guard.test.ts` | (root) | tests | test | 139 |
| `tests/unit/map-parsing-py.test.ts` | (root) | tests | test | 160 |
| `tests/unit/map-parsing-regex.test.ts` | (root) | tests | test | 168 |
| `tests/unit/map-parsing-ts.test.ts` | (root) | tests | test | 274 |
| `tests/unit/map-parsing-tsx.test.ts` | (root) | tests | test | 182 |
| `tests/unit/map-project-name.test.ts` | (root) | tests | test | 73 |
| `tests/unit/map-query.test.ts` | (root) | tests | test | 310 |
| `tests/unit/map-reports-ste.test.ts` | (root) | tests | test | 104 |
| `tests/unit/map-reports.test.ts` | (root) | tests | test | 139 |
| `tests/unit/map-resolvers.test.ts` | (root) | tests | test | 187 |
| `tests/unit/map-surfaces.test.ts` | (root) | tests | test | 115 |
| `tests/unit/map-verification.test.ts` | (root) | tests | test | 164 |
| `tests/unit/mask.test.ts` | (root) | tests | test | 33 |
| `tests/unit/mutation-run.test.ts` | (root) | tests | test | 327 |
| `tests/unit/no-literal-bom.test.ts` | (root) | tests | test | 61 |
| `tests/unit/node-compat.test.ts` | (root) | tests | test | 95 |
| `tests/unit/notice.test.ts` | (root) | tests | test | 29 |
| `tests/unit/offline.test.ts` | (root) | tests | test | 71 |
| `tests/unit/offline.ts` | (root) | tests | test | 31 |
| `tests/unit/overview-truth.test.ts` | (root) | tests | test | 57 |
| `tests/unit/package-tarball.test.ts` | (root) | tests | test | 162 |
| `tests/unit/privacy-accepted.test.ts` | (root) | tests | test | 325 |
| `tests/unit/privacy-baseline.test.ts` | (root) | tests | test | 373 |
| `tests/unit/privacy-check.test.ts` | (root) | tests | test | 502 |
| `tests/unit/privacy-failopen.test.ts` | (root) | tests | test | 975 |
| `tests/unit/privacy-hooks.test.ts` | (root) | tests | test | 720 |
| `tests/unit/privacy-push-merge.test.ts` | (root) | tests | test | 205 |
| `tests/unit/privacy-rules.test.ts` | (root) | tests | test | 354 |
| `tests/unit/query-args.test.ts` | (root) | tests | test | 106 |
| `tests/unit/query-commands.test.ts` | (root) | tests | test | 208 |
| `tests/unit/query-config.test.ts` | (root) | tests | test | 64 |
| `tests/unit/query-emit.test.ts` | (root) | tests | test | 94 |
| `tests/unit/query-fixture.ts` | (root) | tests | test | 99 |
| `tests/unit/query-load.test.ts` | (root) | tests | test | 148 |
| `tests/unit/query-node-safety.test.ts` | (root) | tests | test | 145 |
| `tests/unit/query-order.test.ts` | (root) | tests | test | 405 |
| `tests/unit/query-port.test.ts` | (root) | tests | test | 139 |
| `tests/unit/query-safety.test.ts` | (root) | tests | test | 25 |
| `tests/unit/report-anchors.test.ts` | (root) | tests | test | 196 |
| `tests/unit/shared-helpers.test.ts` | (root) | tests | test | 71 |
| `tests/unit/site.test.ts` | (root) | tests | test | 45 |
| `tests/unit/slow-test.ts` | (root) | tests | test | 11 |
| `tests/unit/sort.test.ts` | (root) | tests | test | 34 |
| `tests/unit/ste-cli.test.ts` | (root) | tests | test | 166 |
| `tests/unit/ste-limits.test.ts` | (root) | tests | test | 185 |
| `tests/unit/ste-markdown.test.ts` | (root) | tests | test | 144 |
| `tests/unit/ste-options.test.ts` | (root) | tests | test | 321 |
| `tests/unit/ste-prose.test.ts` | (root) | tests | test | 132 |
| `tests/unit/ste-py.test.ts` | (root) | tests | test | 49 |
| `tests/unit/temp.test.ts` | (root) | tests | test | 73 |
| `tests/unit/temp.ts` | (root) | tests | test | 71 |
| `tests/unit/tree.ts` | (root) | tests | test | 79 |

## Skipped links

Links (symbolic links and junctions) that the census did not follow. A link can point to another repository, so no file behind a link is in this inventory or in the graph.

_None._

## Warnings

_None._
