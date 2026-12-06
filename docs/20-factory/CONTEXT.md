# 20-factory — the run contract and what past runs found

One job: hold the contract every agent run follows, and the records of runs that
found something worth keeping.

## Inputs
- Reference (every run): [`../../AGENTS.md`](../../AGENTS.md) — the rules that must fire before an agent acts.
- Reference (every run): [`../../.factory/README.md`](../../.factory/README.md) — how the factory itself is wired, read before changing anything under `.factory/`.
- Reference (every run): [`../../.factory/config.yml`](../../.factory/config.yml) — the switched caps and roles the contract names.
- Reference (every run): [`../../.github/PR-AGENT.md`](../../.github/PR-AGENT.md) — review decisions and measurements.

Do NOT load: the architecture shelf, `docs/research/`, or `docs/STATE-MACHINES.md`.

## This shelf holds

| File | What it is |
|---|---|
| [`FACTORY.md`](FACTORY.md) | The contract a run's brief must satisfy: slots, tasks, brakes, brief shape. If a brief disagrees with it, this file wins. |
| [`runs/`](runs/CONTEXT.md) | One record per run that produced a finding worth keeping. Read a record for what a run owned, what it changed and what it found. |

## Process
1. Read `FACTORY.md` before writing or judging a brief.
2. Read a `runs/` record only for the run it names. A record is history: it
   describes the tree it was written against, so a path in it may have moved.
3. The contract wins over a record. Where they disagree, `FACTORY.md` is right
   and the record is stale.

## Outputs
- Prose only. This shelf ships no artefact and writes nothing.

## Check
The contract is checked where it bites: the pinned gate
(`.factory/gates/gate.sh all --sha <head> --ticket-file <ticket>`) enforces
`FACTORY.md`'s scope and caps on every run, and `bash scripts/gate-review-selfcheck.sh`
holds the review surface `docs/30-rules/RULES.md` describes. `FACTORY.md` itself is not
checked for prose; its claims are enforced through the gate rather than compared
to a document.
