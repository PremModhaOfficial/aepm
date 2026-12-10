# 20-factory/runs — one record per run

One job: keep what a run owned, what it changed, and what it found, so a later
run does not rediscover it.

## Inputs
- Reference (every run): [`../FACTORY.md`](../FACTORY.md) — the contract a run follows; it wins over any record here.
- Working (the run being recorded): the run's own branch, commits and PR.

Do NOT load: every record. Open the one whose slug matches the work.

## This shelf holds

| Record | Run |
|---|---|
| [`RUN-09.md`](RUN-09.md) | Phase 6 packaging and `--json`. |
| [`RUN-30.md`](RUN-30.md) | The two Must-fix audit bugs (#30, #31). |
| [`RUN-H.md`](RUN-H.md) | The rest of the whole-repo audit, plus the #35 host traps. |

These are history. Each was written against the tree of its own branch, so a
path or line number in a record may have moved since. The record is not updated
when a file moves; the shelf router and `FACTORY.md` are the live pointers.

## Process
1. Add a record only for a run that produced a finding worth keeping. Name the
   run in the title, and the branch it worked on.
2. Do not rewrite an old record to match the current tree: its value is that it
   says what was true then.

## Outputs
- `RUN-<slug>.md` in this folder.

## Check
A person reads the record and confirms it names the branch it worked on and one
sentence of goal. There is no automated check on these files; they are records,
not claims about the current tree.
