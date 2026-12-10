# ICM: aepm knowledge and decisions

Where am I: `.icm/`, the consolidated knowledge and decision index for the
aepm repo. It routes; it stores no content of its own beyond one line per
entry.

Every entry points at the file that owns the fact. When a fact has two homes,
the owning file wins and the other is a link.

## Where to go

| Task | Go to |
|---|---|
| What the tool does for a user | `../README.md`, `../spec.md` |
| The words this project uses | `../GLOSSARY.md` |
| What is left to do, in order | `../NEXT.md` |
| The locked decisions (D1 to D8) | `../NEXT.md` Phase 0, and `01-decisions.md` |
| What the release does not ship | `../PENDING.md` |
| Edge cases and implementation notes | `../context.md` |
| The TUI spec and its execution model | `../TUI.md`, `../PROGRESS.md`, `../docs/ANIMATION.md` |
| State machines | `../docs/STATE-MACHINES.md` |
| CI cost and architecture | `../docs/CI-ARCHITECTURE.md` |
| The factory contract | `../docs/FACTORY.md` |
| Review pipeline decisions and measurements | `../.github/PR-AGENT.md`, `../docs/research/reviewer-decision.md` |
| Rules for changing this repo | `../AGENTS.md` |

See `00-index.md` for the grouped map, `01-decisions.md` for the decision
log, `02-mirror-pivot.md` for the open backend question, and
`03-open-questions.md` for what is unresolved.

## Rules for this folder

- One home per fact. A summary here links, it does not restate.
- A decision that changes goes back into `NEXT.md`, then into
  `01-decisions.md`.
- Status is on disk: an entry exists or it does not.
