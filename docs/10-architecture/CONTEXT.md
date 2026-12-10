# 10-architecture — the execution frontier and the capture study

One job: say how the prefetch view is modelled and what a real `nom` run taught
us about drawing it.

## Inputs
- Reference (every run): [`../../PROGRESS.md`](../../PROGRESS.md) — the tree's states, edges and replay.
- Reference (every run): [`../../TUI.md`](../../TUI.md) — screens, keys, action safety.
- Reference (every run): [`../../NEXT.md`](../../NEXT.md) — wins on order; this shelf never overrides it.
- Code the shelf describes: [`../../src/frontier.rs`](../../src/frontier.rs), [`../../src/tui/live.rs`](../../src/tui/live.rs), [`../../src/fetch_source.rs`](../../src/fetch_source.rs), [`../../src/tui/fetch_session.rs`](../../src/tui/fetch_session.rs).

Do NOT load: the factory shelves, prior run records, or `docs/research/`.

## This shelf holds

| File | What it is |
|---|---|
| [`ANIMATION.md`](ANIMATION.md) | The DAG execution frontier: readiness, parallel fronts, replay. Design note backed by the pure reducer in `src/frontier.rs`. |
| [`NOM.md`](NOM.md) | The nom capture study: what a real `nh home switch` run drew, measured, and the ordered T2 adoption plan it implies. |

## Process
1. Read `ANIMATION.md` for the model; it is the authority on states and readiness.
2. Read `NOM.md` only for the evidence and the visual grammar; it does not
   restate the model.
3. If either disagrees with `NEXT.md`, `NEXT.md` wins and the file is stale.

## Outputs
- Prose only. This shelf ships no artefact and writes nothing.

## Check
The model is checked where it lives: `cargo test --all-features frontier`
exercises the reducer `ANIMATION.md` describes, and `bash scripts/gate-state-machines.sh`
holds `docs/STATE-MACHINES.md` to the same enums. Neither file is checked for
prose, and none claims to be: `NOM.md` is a measurement record, so its evidence
is the frame numbers and timestamps it cites, not a passing command.
