# 30-rules — the rule book, moved verbatim out of AGENTS.md

One job: hold the repo's long-form rules so the root `AGENTS.md` can route
instead of report. The hard safety rules stay in `AGENTS.md`, because a rule
behind a pointer fires only if a model chooses to read another file.

## Inputs
- Reference (every run): [`../../AGENTS.md`](../../AGENTS.md) — the routing file, and the hard safety rules that never move.
- Reference (every run): [`../../NEXT.md`](../../NEXT.md) — wins on order of work.
- Reference (every run): [`../.factory/README.md`](../../.factory/README.md) — read before changing anything under `.factory/`.

Do NOT load: the architecture or factory shelves. This shelf is rules, not design.

## This shelf holds

| File | What it is |
|---|---|
| [`RULES.md`](RULES.md) | Definition of done, non-interactive rules, claims, honesty rules, proof rules, the agent review surface, and the factory. Moved verbatim from `AGENTS.md`. |

## Process
1. Read `RULES.md` before planning or writing code, and before judging a PR.
2. A rule that must fire without a model choosing to open another file stays in
   `AGENTS.md`. Everything else lives here.

## Outputs
- Prose only. This shelf ships no artefact and writes nothing.

## Check
The rules that can be machine-checked are checked where they bite, from the
root: `./ci.sh`, `bash scripts/check-review-gate.sh`,
`bash scripts/gate-review-selfcheck.sh`. The prose rules are checked by a
reviewer reading the diff. That the text here equals the text that was in
`AGENTS.md` at base `9c42529` is one command, bounded to the moved section:

```
diff <(git show 9c42529:AGENTS.md \
       | sed -n '/^## Definition of done/,/^## Agent review surface/p' | head -n -1) \
     <(sed -n '/^## Definition of done/,/^## Agent review surface/p' \
       docs/30-rules/RULES.md | head -n -1)
```

It prints nothing when the move is verbatim and exits 0; changing one word
inside the range makes it exit 1 and name the line. The bound stops at the next
heading in both files, so `## Factory` and `## Layout` cannot be compared in.
