# Decisions

One row per locked decision. The detailed text lives in the named home; this
file records where each one stands.

| # | Decision | Standing | Home |
|---|---|---|---|
| D1 | Trust gate on `install`, not `fetch` | live | `../NEXT.md` Phase 0 D1 |
| D2 | Privilege model: prefetch unprivileged, sudo only for the real update | rewritten 2026-12-10 | `../NEXT.md` Phase 0 D2 |
| D3 | Install interactivity: no `--noconfirm` to `yay`, stream the terminal | live | `../NEXT.md` Phase 0 D3 |
| D4 | State file under `$XDG_STATE_HOME/aepm`, never written by `check`/`doctor` | live | `../NEXT.md` Phase 0 D4 |
| D5 | Clean: dry-run default, installed set participates in cache policy | amended 2026-12-10 | `../NEXT.md` Phase 0 D5 |
| D6 | Exit codes 0/1/2, 130 only for an interrupted TUI | live | `../NEXT.md` Phase 0 D6 |
| D7 | TUI defaults (news gate, no mouse, no theme detect) | live | `../NEXT.md` Phase 0 D7 |
| D8 | Mirror backend: unprivileged local mirror, bridge not yet chosen | open | `../NEXT.md` Phase 0 D8, `02-mirror-pivot.md` |

The review pipeline has its own decision log (D29 to D41 and the not-done
ledger) in `../.github/PR-AGENT.md`. It is not repeated here.

Two decision logs with the same `D` numbering are a collision worth knowing
about: this one is product behaviour, that one is the review pipeline.
