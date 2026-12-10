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

## Layout

What each file outside `docs/` is for. This is the one place those roles
live: `AGENTS.md` points here instead of holding 28 rows in its 53-line
budget.

| Path | Role |
|---|---|
| [`spec.md`](../spec.md) | User-facing, plain-language flow and failure modes |
| [`PROGRESS.md`](../PROGRESS.md) | Prefetch-aware dependency tree: states, edges, replay |
| [`TUI.md`](../TUI.md) | Terminal UI spec: screens, keys, action safety |
| [`GLOSSARY.md`](../GLOSSARY.md) | The words this project uses. Test names and commits use these, not synonyms |
| [`docs/10-architecture/ANIMATION.md`](10-architecture/ANIMATION.md) | DAG execution frontier: readiness, parallel fronts, replay |
| [`docs/STATE-MACHINES.md`](STATE-MACHINES.md) | Every implicit machine named: states, transitions, who owns precedence |
| [`docs/20-factory/FACTORY.md`](20-factory/FACTORY.md) | The contract every agent run follows: slots, tasks, brakes, brief shape |
| [`docs/CI-ARCHITECTURE.md`](CI-ARCHITECTURE.md) | What the checks cost (measured), what good looks like (sourced), the ranked changes |
| [`NEXT.md`](../NEXT.md) | Working plan: decisions, phases, acceptance criteria |
| [`PENDING.md`](../PENDING.md) | What the release does not ship or prove, each row with the command that shows it |
| [`context.md`](../context.md) | Implementation notes and edge cases |
| [`src/main.rs`](../src/main.rs) | CLI surface (subcommands) |
| [`src/tui/`](../src/tui/) | Terminal UI (`src/tui/pipeline.md` is the module map): `mod.rs` shell (keys in `src/keymap.rs`), `tree.rs` forest, `live.rs` pure view rows, `fetch_session.rs` live fetch, `render.rs` frames, `guard.rs` terminal restore, `sanitize.rs` untrusted text |
| [`PKGBUILD`](../PKGBUILD) / [`packaging/`](../packaging/) | AUR package: binary to `/usr/bin`, user units to `/usr/lib/systemd/user` |
| [`ci.sh`](../ci.sh) | Local mirror of the GitHub checks |
| [`sim/`](../sim/) | Arch simulation harness (see `sim/README.md`) |
| [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) | Build, lint, test, audit |
| [`.github/workflows/sim.yml`](../.github/workflows/sim.yml) | Arch container scenarios |
| [`.github/workflows/pr-agent.yml`](../.github/workflows/pr-agent.yml) | Agentic PR review |
| [`.github/workflows/review-gate.yml`](../.github/workflows/review-gate.yml) | The review verdict, on the PR head |
| [`.pr_agent.toml`](../.pr_agent.toml) | Review policy |
| [`.github/PR-AGENT.md`](../.github/PR-AGENT.md) | Review decisions and measurements |
| [`scripts/review-state.sh`](../scripts/review-state.sh) | Agent-facing review state, and `--gate` |
| [`sim/scenario-map.tsv`](../sim/scenario-map.tsv) | `src/` path → the sim scenarios that exercise it |
| [`scripts/gate-scenarios.sh`](../scripts/gate-scenarios.sh) | The map check and the changed-scenario list (head-pinned) |
| [`scripts/check-gate-scenarios.sh`](../scripts/check-gate-scenarios.sh) | Pins that selection follows the PR's own head, not the base branch's drift |
| [`scripts/gate-coverage.sh`](../scripts/gate-coverage.sh) / [`coverage-floor.txt`](../coverage-floor.txt) | Line-coverage gate and the measured floor |
| [`scripts/gate-scheduled-audit.sh`](../scripts/gate-scheduled-audit.sh) | The weekly deny, audit and `--locked` checks |

## Outputs
- A path into one shelf. This file writes nothing.

## Check
A person who wants one fact reads this file and opens at most two links. Every
path in it resolves, and a dead one is printed by name:

```
cd "$(git rev-parse --show-toplevel)" \
  && sed -n '/^## Check/q;p' docs/CONTEXT.md \
  | grep -oE '\]\([^)#]+\)' \
  | sed 's/^](//; s/)$//' \
  | while read -r p; do case "$p" in http*|'') continue;; esac; test -e "docs/$p" || echo "dead: $p"; done
```

The `sed -n '/^## Check/q;p'` bound matters: this file is its own input, and
without it the command's own example lines are read as links. It prints nothing
on a correct tree and the name of any path that resolves to no file; checked by
adding one dead link above this section, which it named.
