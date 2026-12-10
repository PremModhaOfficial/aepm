# The mirror pivot

What changed and what is still open. The decision text is in `../NEXT.md`
Phase 0 D8; the issue is #210.

## What changed

- The download backend moves from background `pacman -Syuw` (which writes
  `/var/lib/pacman/sync/`) to an unprivileged local mirror on `127.0.0.1`.
- No background sudo, no sudoers rule. Sudo is asked for once, when the user
  updates the system.
- Cadence: hourly plus network-up (the user's choice, 2026-12-10).
- Clean policy now prunes against the installed set.

## What is open

- The bridge from the user cache to pacman at update time: hardlink/copy into
  the pacman cache, or a per-operation `--config`/`--dbpath` override. The
  user asked for both to be benchmarked in the sim on wall time, disk cost
  and failure modes before one is chosen.
- Where the mirror's package cache lives, and how it is bounded.

## What would settle it

A sim scenario that runs both bridges against the same local repo with no
network, measuring wall time and bytes, and forcing a failure in each.
