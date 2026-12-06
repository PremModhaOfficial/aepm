# AGENTS.md

Rules for anyone (human or agent) changing this repo. This file routes: it names
the job, then the file that holds the detail. Read the one that matches.

| If you are | Read |
|---|---|
| planning or writing code | [`NEXT.md`](NEXT.md) — the order of work; it wins over any summary or old plan |
| picking up mid-work | [`HANDOFF.md`](HANDOFF.md), [`docs/00-status.md`](docs/00-status.md) — where things stand |
| asking what "done" means here | [`docs/30-rules/RULES.md`](docs/30-rules/RULES.md) — definition of done, non-interactive rules, claims, honesty, proof |
| touching the review surface or the factory | [`docs/30-rules/RULES.md`](docs/30-rules/RULES.md), [`docs/20-factory/FACTORY.md`](docs/20-factory/FACTORY.md) |
| looking for a file | the `Layout` table below |

## Hard safety rules

1. Never run `pacman`, `yay`, `makepkg`, `aurto`, `paccache`, `pacdiff`, or
   `systemctl enable/start/restart` against the development host. The dev
   machine is not a test machine.
2. Exercise runtime behaviour only through `./sim/run.sh`: a disposable Arch
   container, `--network none`, local pacman repo, fake `yay`.
3. Never install a sudoers rule, timer, or service on the host while developing.
4. Do not commit key material, `.gpg/`, container images, or `target/`.
5. Invariants that must hold after every change:
   - `fetch` writes only to the pacman sync DB and the download cache. It never
     writes to `/usr`, `/etc`, or `/var/lib/pacman/local`.
   - `check` and `doctor` write nothing at all.
   - `install` never rebuilds a package that was already built.
   - Nothing runs `yay`/`makepkg` as root.

## Review, in one paragraph

`CI (Linux)`, `Arch simulation` and `Review Gate` are the three required checks,
measured from `gh api repos/PremModhaOfficial/aepm/branches/main/protection`.
A review is selected by its guide marker, and its head is read in one order: the
guide header's link, then the persistent review line naming the commit a run
judged, then a bare `commit/<sha>` in the body. A review with no typed block is
not a passing review: only its typed block clears the gate, and a block that
records `complete:true` for a different head fails it. While admins are enforced
there is no merge bypass; the only override is editing the `main` ruleset or
protection. Every trigger, command, bound and measurement is in
[`.github/PR-AGENT.md`](.github/PR-AGENT.md); the long form is
[`docs/30-rules/RULES.md`](docs/30-rules/RULES.md).

## Layout

| Path | Role |
|---|---|
| `spec.md` | User-facing, plain-language flow and failure modes |
| `NEXT.md` | Working plan: decisions, phases, acceptance criteria |
| `PROGRESS.md` / `TUI.md` | Prefetch-aware dependency tree; terminal UI spec |
| `GLOSSARY.md` / `context.md` | The words this project uses; implementation notes and edge cases |
| `docs/CONTEXT.md` | Router over the `docs/` shelves: which shelf answers which question |
| `docs/30-rules/RULES.md` | The repo's rule book: done, non-interactive, claims, honesty, proof, review, factory |
| `docs/10-architecture/` | The execution frontier (`ANIMATION.md`) and the nom capture study (`NOM.md`) |
| `docs/20-factory/` | The run contract (`FACTORY.md`) and past runs (`runs/`) |
| `docs/STATE-MACHINES.md`, `docs/CI-ARCHITECTURE.md` | Machines the code keeps implicit; what the checks cost |
| `src/` | The crate: `main.rs` is the CLI surface, `tui/` the terminal UI |
| `sim/` / `ci.sh` | Arch simulation harness; local mirror of the GitHub checks |
| `.github/PR-AGENT.md` | Review decisions and measurements |
| `.factory/` | The software factory: read `.factory/README.md` before changing it |
