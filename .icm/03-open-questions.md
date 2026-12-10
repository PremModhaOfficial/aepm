# Open questions

Each row names what would settle it. Nothing here is a decision.

| Question | What would settle it |
|---|---|
| Which bridge (hardlink vs path override) | The benchmark in `02-mirror-pivot.md` |
| Whether the prefetch timer should check for idle before running | A measurement of whether an hourly fetch disturbs interactive work |
| Whether `PLAN.md`, `ITERATIONS.md` and `docs/RUN-*.md` are still linked from anywhere | A search for their names across the repo and outside consumers, then a move to an archive |
| Whether the factory PR (#168) can merge | Its required checks going green; the base branch has no protection rule, but the PR is blocked on checks |
| Whether PR #196's ICM restructure replaces this folder | It moves the docs into a numbered ICM tree; this folder can fold into it once it lands |

## Branch state, 2026-12-10

- `main` is ahead of where most work happened: 41 commits from
  `factory/bootstrap` are not on `main`.
- 8 open PRs target `main`; 5 target `factory/bootstrap`.
- Old branches that no open PR owns and whose content is not in any merged
  branch were kept, not deleted: the factory PR is unmerged, so "already in
  the factory branch" is not "already on main".
