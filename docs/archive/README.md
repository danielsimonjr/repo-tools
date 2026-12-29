# Archive

A plan document moves here when its work has shipped and no live check, script or test
reads it any more. A file keeps its name, and its first line carries a note that names
the evidence.

No document is archived as of 2026-12-28. Each candidate was evaluated and stays in
place:

| Candidate | Why it stays |
|---|---|
| `../fix-ledger-2.0.0.md` | The migration is complete, but `bun run audit:ledger` reads this file at run time, and `tests/unit/fix-ledger-audit.test.ts` names its path. |
| `../fix-ledger-audit.md` | Generated. The regenerate command writes this exact path. |
| `../parity-*.md` | Dated measurement records. The root `README.md` links each one as current evidence. |
| `../design.md` | The live specification. |
| `../../todo.md` | The live task list. It holds open items. |
