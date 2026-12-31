<!-- repo-map:no-verification -->
<!-- GENERATED FILE -- do not edit by hand.
     Regenerate with `repo-tools map`. -->

# Duplicate Symbols

A name is listed here when two or more distinct files across the monorepo define it. A file that only re-exports the name does not count. Each name carries one tag (see `DupEntryTag`), so the actionable subset is clear:

- `TRUE_DUPLICATE`: a real merge target.
- `DISPATCH_VARIANT`: two or more `mathTyped(...)` registrations of the same public name. The registrations are distinct dispatch surfaces, not copy-paste bodies.
- `ALIAS_DELEGATION`: a `const X = importedY` forward. The entry is excluded once fewer than two real bodies remain.
- `ALLOWLISTED`: the name matches `duplicate-allowlist.json`. Examples are hot-path `is*` guards, mirrors in another language and per-package `VERSION` strings.

> **Note:** This report groups names by OWN definition, not by call graph, then classifies each flagged name (see DupEntryTag): TRUE_DUPLICATE (the actionable merge targets), DISPATCH_VARIANT (>=2 mathTyped(...) registrations of the same public name — distinct dispatch surfaces, not copy-paste bodies), ALIAS_DELEGATION (a const-alias forward to an imported symbol, not an independent body — excluded once fewer than 2 real bodies remain), and ALLOWLISTED (matches duplicate-allowlist.json: for example hot-path is* guards, mirrors in another language, per-package VERSION strings). NOT detected: same-file typed-dispatch overload polymorphism for different argument shapes within one registration — a human still triages TRUE_DUPLICATE entries using the defining files + public flags before merging anything.

## Summary — runtime (function/constant/class)

| Category | Count |
| --- | --: |
| **TRUE_DUPLICATE** (actionable) | 14 |
| DISPATCH_VARIANT | 0 |
| ALIAS_DELEGATION | 0 |
| ALLOWLISTED | 0 |
| _Total flagged names_ | 14 |

## Summary — types (interface/type/enum)

| Category | Count |
| --- | --: |
| **TRUE_DUPLICATE** (actionable) | 4 |
| DISPATCH_VARIANT | 0 |
| ALIAS_DELEGATION | 0 |
| ALLOWLISTED | 0 |
| _Total flagged names_ | 4 |

## Runtime duplicates

### TRUE_DUPLICATE — actionable merge targets

| Name | Category | Defining files (package, public?, sub-tag) | Canonical hint |
| --- | --- | --- | --- |
| `run` | function | `src/api/index.ts` (unknown, internal, PLAIN)<br>`src/check/index.ts` (unknown, internal, PLAIN)<br>`src/chunk/index.ts` (unknown, internal, PLAIN)<br>`src/clones/index.ts` (unknown, internal, PLAIN)<br>`src/compress/index.ts` (unknown, internal, PLAIN)<br>`src/docs/index.ts` (unknown, internal, PLAIN)<br>`src/privacy/index.ts` (unknown, internal, PLAIN)<br>`src/query/index.ts` (unknown, internal, PLAIN)<br>`src/ste/index.ts` (unknown, internal, PLAIN) | `internal-only` |
| `ConfigError` | class | `src/docs/discovery.ts` (unknown, internal, PLAIN)<br>`src/privacy/config.ts` (unknown, internal, PLAIN) | `internal-only` |
| `LANGUAGES` | constant | `src/clones/languages.ts` (unknown, internal, PLAIN)<br>`src/docs/languages.ts` (unknown, internal, PLAIN) | `internal-only` |
| `SKIP_DIRS` | constant | `src/docs/discovery.ts` (unknown, internal, PLAIN)<br>`src/map/discovery.ts` (unknown, internal, PLAIN) | `internal-only` |
| `categoryOf` | function | `src/api/extract.ts` (unknown, internal, PLAIN)<br>`src/privacy/rules.ts` (unknown, internal, PLAIN) | `internal-only` |
| `cycles` | function | `src/map/query.ts` (unknown, internal, PLAIN)<br>`src/query/commands.ts` (unknown, internal, PLAIN) | `internal-only` |
| `dependents` | function | `src/map/query.ts` (unknown, internal, PLAIN)<br>`src/query/commands.ts` (unknown, internal, PLAIN) | `internal-only` |
| `discover` | function | `src/docs/discovery.ts` (unknown, internal, PLAIN)<br>`src/map/discovery.ts` (unknown, internal, PLAIN) | `internal-only` |
| `isTestFile` | function | `src/docs/rules.ts` (unknown, internal, PLAIN)<br>`src/map/coverage.ts` (unknown, internal, PLAIN) | `internal-only` |
| `isTestPath` | function | `src/clones/cpp.ts` (unknown, internal, PLAIN)<br>`src/clones/rust.ts` (unknown, internal, PLAIN) | `internal-only` |
| `languageNames` | function | `src/clones/languages.ts` (unknown, internal, PLAIN)<br>`src/docs/languages.ts` (unknown, internal, PLAIN) | `internal-only` |
| `reachableFrom` | function | `src/map/graph.ts` (unknown, internal, PLAIN)<br>`src/query/safety.ts` (unknown, internal, PLAIN) | `internal-only` |
| `toJson` | function | `src/io.ts` (unknown, internal, PLAIN)<br>`src/map/schema.ts` (unknown, internal, PLAIN) | `internal-only` |
| `unitsOf` | function | `src/clones/units.ts` (unknown, internal, PLAIN)<br>`src/map/units.ts` (unknown, internal, PLAIN) | `internal-only` |

### DISPATCH_VARIANT — distinct public typed-dispatch surfaces

_None._

### ALIAS_DELEGATION — const-alias forwards (not independent bodies)

_None._

### ALLOWLISTED — accepted layering (see duplicate-allowlist.json)

_None._

## Type duplicates (lower priority)

### TRUE_DUPLICATE

| Name | Category | Defining files (package, public?, sub-tag) | Canonical hint |
| --- | --- | --- | --- |
| `Category` | interface+type | `src/api/markdown.ts` (unknown, internal, PLAIN)<br>`src/privacy/rules.ts` (unknown, internal, PLAIN) | `internal-only` |
| `Dependency` | interface | `src/depgraph/types.ts` (unknown, internal, PLAIN)<br>`src/map/schema.ts` (unknown, internal, PLAIN) | `internal-only` |
| `Finding` | interface | `src/privacy/rules.ts` (unknown, internal, PLAIN)<br>`src/ste/markdown.ts` (unknown, internal, PLAIN) | `internal-only` |
| `RuleOptions` | interface | `src/docs/rules.ts` (unknown, internal, PLAIN)<br>`src/privacy/rules.ts` (unknown, internal, PLAIN) | `internal-only` |

### DISPATCH_VARIANT

_None._

### ALIAS_DELEGATION

_None._

### ALLOWLISTED

_None._
