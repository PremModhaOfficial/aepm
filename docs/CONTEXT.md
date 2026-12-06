# docs/ — the shelves, and where a reader starts

One job: route a reader to the shelf that answers their question. This file
stores no content; the shelves do.

## Inputs
- Reference (every run): [`../NEXT.md`](../NEXT.md) — the authoritative order of work; a shelf never overrides it.
- Reference (every run): [`../AGENTS.md`](../AGENTS.md) — the rules that must fire before an agent acts.

Do NOT load: every shelf at once. Read the one row that matches the question.

## Shelves

| Question | Shelf | Contract |
|---|---|---|
| How does the execution frontier work, and what did the nom capture measure? | [`10-architecture/`](10-architecture/CONTEXT.md) | [`CONTEXT.md`](10-architecture/CONTEXT.md) |
| What contract does one factory run follow, and what did past runs find? | [`20-factory/`](20-factory/CONTEXT.md) | [`CONTEXT.md`](20-factory/CONTEXT.md) |
| What is the current state of the work? | [`00-status.md`](00-status.md) | prose, moved from `AGENTS.md` verbatim |
| What citation backs a reviewer or dependency decision? | [`research/`](research/CONTEXT.md) | [`CONTEXT.md`](research/CONTEXT.md) |
| What are the rules I must follow before I change anything? | [`30-rules/`](30-rules/CONTEXT.md) | [`CONTEXT.md`](30-rules/CONTEXT.md) |

## Pinned at this level, and why

Two files stay in `docs/` root and are not shelved, because a check hardcodes
their path. Moving either would mean editing its gate script in the same commit,
and a PR may touch at most one of {a gate script, the document that describes it}:

| File | Pinned by |
|---|---|
| [`STATE-MACHINES.md`](STATE-MACHINES.md) | `scripts/gate-state-machines.sh:18` |
| [`CI-ARCHITECTURE.md`](CI-ARCHITECTURE.md) | `scripts/check-ci-architecture.sh:12` |

## Process
1. Pick the row. If no row matches, the fact belongs in `../NEXT.md` or the
   shelf's own `CONTEXT.md`, not here.
2. Read that shelf's `CONTEXT.md` before its documents: it names the inputs and
   the check.

## Outputs
- A path into one shelf. This file writes nothing.

## Check
A person who wants one fact reads this file and opens at most two links. Every
path in it resolves: `for p in $(grep -oE '\]\([^)]+\)' docs/CONTEXT.md | tr -d '])' ); do test -e "docs/$p" || echo "dead: $p"; done`
