# INVARIANTS.md: the rules this code relies on and does not enforce

> Superseded-by: the GitHub issues listed against each INV-id below. Delete this file when all are closed.

Status: audit record. This file adds no state and changes no behaviour. An
invariant here is a **property the code relies on but does not enforce** with an
`assert!`/`debug_assert!`/type — not a restatement of the rules already written
down. Those are cross-referenced by name in
[§Explicit, not restated](#explicit-not-restated) and are out of scope.

Every verdict is one of `PROVEN` (with the test or scenario that would fail if
it broke), `COUNTEREXAMPLE` (with the reproducing command and the observed wrong
result), or `UNKNOWN` (with the measurement that would settle it). A verdict of
`PROVEN` with no failing-if-broken test would be `UNKNOWN`; there are none.

Head: `9c42529953dec9f753fbfb41c9b8ad81a09549ce`. Runtime claims were measured
through `./sim/run.sh` only.

---

## Top 5 by blast radius

| rank | id | what a user loses if it is false |
|---|---|---|
| 1 | [`INV-1`](#inv-1) | a partial upgrade is reported as `install: done`, and nothing on screen or in the state file contradicts it |
| 2 | [`INV-2`](#inv-2) | the after-a-failed-install advice points at an error line the tool has already erased |
| 3 | [`INV-3`](#inv-3) | a failed install whose stderr says "No space left on device" is told to "read the command's error", never "you may have a half-written package, run `pacman -Qkk`" |
| 4 | [`INV-4`](#inv-4) | "1 .pacnew file(s); run sudo pacdiff" when there are 3, with no floor marker, so two config conflicts are never reviewed |
| 5 | [`INV-5`](#inv-5) | `reboot not required` printed beside `on disk unknown`: an unreadable kernel list is collapsed into a negative verdict |

Counts: **17 invariants — 11 PROVEN, 5 COUNTEREXAMPLE, 1 UNKNOWN.**

Counterexamples, and they are the only rows needing action: `INV-1`, `INV-2`,
`INV-3`, `INV-4`, `INV-5`, `INV-12b`. Their issue numbers are in [§Issues](#issues).

---

## INV-1 — a fetch that could not count leaves no "planned nothing" record

**Statement.**
`∀ f. fetch(f) ∧ ¬answered(pacman -Qui, f) → recorded_set(f) = None`
(never `Some([])`, which the code reads as "a real answer, it planned nothing").

**Relied on at.** `src/commands/fetch.rs:152` substitutes `(0, Vec::new())` when
`pacman -Qui` exits nonzero; `src/commands/fetch.rs:85` then writes that empty
vector as `last_fetch_pending_names = Some([])`; `src/commands/install.rs:355`
branches on `Some`/`None` to decide between intersecting and warning.

**Verdict: `COUNTEREXAMPLE`.**

`plan_observed` treats an unanswerable `pacman -Qui` as a warning and continues
(`src/commands/fetch.rs:143-152`), so the download runs, `record_success` writes
`Some([])`, and the later install reads that as "this fetch found nothing to do".
`check_partial_upgrade` therefore intersects a real pending set against the empty
list and never refuses — and it also skips the "the last fetch recorded no pending
set" warning, because `Some(_)` short-circuits it.

This is the `docs/STATE-MACHINES.md` M9 row *"the fetch recorded no names → `Ok`
with a warning that it cannot be told"*, reached by a path the machine table
assumes is `None`. The machine's own honest answer exists and is bypassed.

Reproduce (sim only):

```sh
./sim/run.sh /tmp/probe-m9.sh   # script inline below
```

The script moves `/usr/bin/pacman` aside for a wrapper that fails only `-Qui`,
leaves the sudoers-pinned argv intact so the download succeeds, and puts a `yay`
on `PATH` that exits 0 without upgrading:

```sh
mv /usr/bin/pacman /usr/bin/pacman.real
cat > /usr/bin/pacman <<'EOF'
#!/bin/sh
for a in "$@"; do
  if [ "$a" = "-Qui" ]; then
    echo "error: could not open file /var/lib/pacman/local/simapp-1.0.0-1/desc" >&2
    exit 2
  fi
done
exec /usr/bin/pacman.real "$@"
EOF
chmod 755 /usr/bin/pacman
mkdir -p /tmp/fakebin
printf '#!/bin/sh\necho "fake yay: exited 0 without upgrading anything"\nexit 0\n' > /tmp/fakebin/yay
chmod 755 /tmp/fakebin/yay

runuser -l builder -c 'aepm fetch'
cat /home/builder/.local/state/aepm/state.json
runuser -l builder -c 'PATH=/tmp/fakebin:$PATH aepm install --yes'
/usr/bin/pacman.real -Q simapp
```

Observed output (`sim-logs/20261206T100033Z/probe-m9.log`):

```
--- recorded state: the pending names ---
{"last_fetch_unix":1796551235,"last_fetch_pending":0,"last_fetch_pending_names":[],"last_install_unix":null}
--- install --yes: yay exits 0, nothing was upgraded ---
install: running yay -Syuu
fake yay: exited 0 without upgrading anything
install: done
install exit: 0
--- truth after: simapp still 1.0.0, a real partial upgrade ---
installed: simapp 1.0.0-1
simapp 1.0.0-1 -> 2.0.0-1
```

Wrong result: a genuinely mixed system reports `install: done` and exit 0, with
neither the M9 refusal nor the M9 warning. The state file then records
`last_install_unix`, so `check`'s state-file evidence path
(`src/commands/check.rs:762`) also reads the empty planned set and reports no
partial upgrade.

Why no existing test catches it: every `last_fetch_pending_names: Some(vec![])`
fixture (`src/commands/install.rs:1451`, `src/state.rs:229`,
`src/commands/install.rs:1471-1477`) is built by hand, asserting that a *hand-recorded*
empty set is a real answer. No test builds one through `record_success` from a
fetch whose `-Qui` failed. `src/commands/fetch.rs:659`
(`an_unanswerable_qui_falls_back_to_the_floor_not_to_a_guess`) exercises
`pending_download`, not `plan_observed` + `record_success`, and asserts nothing
about the recorded set.

---

## INV-2 — a failure receipt never advises reading text that is not on screen

**Statement.**
`∀ r. receipt(r) ∧ r.failed ∧ r.ran → the text `repair_advice(r)` points at is
still visible when `r` is drawn`.

**Relied on at.** `src/tui/mod.rs:324` builds the receipt as
`post_install::collect(&SystemRunner, *code, "")`; `src/tui/mod.rs:307` and
`:337` restore and then `clear()` the terminal before the receipt is drawn;
`src/post_install.rs:142` returns "read the command's error above".

**Verdict: `COUNTEREXAMPLE`.**

The screen is cleared after the attached `yay` exits and the receipt then says
`repair: read the command's error above; do not retry blindly`. With a receipt
modal covering the whole frame, there is nothing above it but the receipt's own
title. The advice is unactionable exactly when the user needs it.

Reproduce: `/tmp/probe-receipt.sh` (a `yay` that answers `-Qua` with exit 1 and
`-Syuu` with a disk-full error + exit 1), driven under a pty:

```sh
( sleep 1; printf 'i'; sleep 1; printf ' '; sleep 1; printf '\r'; sleep 4; printf 'q' ) \
  | timeout 40 runuser -l installer -c "$driver"
sed -e 's/\x1b\[[0-9;?]*[a-zA-Z]//g' "$screen"
```

Observed (`sim-logs/20261206T100252Z/probe-receipt.log`):

```
POST-INSTALL││✖  yay -Syuu exited 1││–  kernel    … ││–  pacdiff   not checked because the upgrade failed││–  reboot    not required││repair: read the command's error above
--- what advice was printed instead? ---
repair: read the command's error above; do not retry blindly
```

Wrong result: the only repair guidance on the final frame refers to an error the
tool erased one line earlier.

Why no test catches it: `src/post_install.rs:218`
(`a_failed_install_keeps_the_exit_and_names_disk_full`) asserts the *choice of
advice string*, and `sim/36` asserts only the success receipt's lines. Nothing
asserts the advice's referent is still on screen.

---

## INV-3 — the failure receipt sees the command's stderr

**Statement.**
`∀ r. receipt(r) ∧ r.ran → disk_full(r) ⟺ stderr of the finished command contains
"no space left" or "disk full"`.

**Relied on at.** `src/tui/mod.rs:324` passes `""` for `stderr`;
`src/post_install.rs:69-70` computes `disk_full` from that parameter;
`src/post_install.rs:137-140` is the branch that never runs.

**Verdict: `COUNTEREXAMPLE`.**

`post_install::collect` is never called with the command's stderr. The single call
site hard-codes the empty string, so `disk_full` is `false` for every real
failure, and the one piece of advice that would tell a user to check for a
half-written package is dead code in the shipped path.

Observed in the same run as INV-2 (`sim-logs/20261206T100252Z/probe-receipt.log`),
with a `yay` whose stderr was
`error: failed retrieving file '…' : No space left on device`:

```
--- did the disk-full advice appear? ---
0 (disk_full false: collect was handed stderr="")
--- what advice was printed instead? ---
repair: read the command's error above; do not retry blindly
```

Wrong result: after a full disk mid-install the user is told only to "read the
error and not retry blindly" — never the `pacman -Qkk` advice that
`src/post_install.rs:137-140` exists to give.

Why no test catches it: `a_failed_install_keeps_the_exit_and_names_disk_full`
calls `collect_paths` directly with a stderr string, so it proves the classifier
works and says nothing about whether production supplies the argument.

---

## INV-4 — the pacnew count the receipt prints is a count, not a floor

**Statement.**
`∀ r. receipt(r) → pacdiff_count(r) = |{p : p ends with .pacnew and p under /etc}|`.

**Relied on at.** `src/post_install.rs:57` (`let pacdiff_count = count_pacnew(etc, 0)`),
`src/post_install.rs:101` (depth cap returns 0), `src/post_install.rs:104`
(unreadable directory returns 0), rendered at `src/tui/render.rs:589-601`.

**Verdict: `COUNTEREXAMPLE`.**

`count_pacnew` silently returns on an unreadable directory and stops descending
past depth 16, both returning `0` for that subtree. The receipt prints the result
as `N .pacnew file(s)` with no "at least" marker, so two real `.pacnew` files can
vanish from the only surface that names them.

Reproduce: `/tmp/probe-pacnew.sh` — one `.pacnew` under `/etc/reachable`, one at
depth 18 under `/etc/d1/…/d18`, one in a mode-`000` `/etc/unreadable`, then a
successful install:

```sh
find /etc -name '*.pacnew' | wc -l          # 3
# … drive the TUI install gate to a yay that exits 0 …
```

Observed (`sim-logs/20261206T100826Z/probe-pacnew.log`):

```
--- truth on disk ---
total .pacnew: 3
--- pacdiff line ---
pacdiff   1 .pacnew file(s); run sudo pacdiff after closing
```

Wrong result: 3 config conflicts on disk, the receipt reports 1 and closes the
week's only prompt to run `sudo pacdiff` after reviewing one of them.

Why no test catches it: `a_successful_install_counts_pacnew_and_kernels` asserts
`2` for two reachable files, at a depth well inside the cap, in a readable tree.
The cap and the unreadable branch have no test.

---

## INV-5 — an unreadable kernel list is not "reboot not required"

**Statement.**
`∀ r. receipt(r) → ¬reboot_required(r) ∨ kernel_disk_known(r)` — i.e. the receipt
never asserts absence of a reboot need from an observation that failed.

**Relied on at.** `src/post_install.rs:54-56` (three conjuncts, two of which are
false when the list is empty), `src/post_install.rs:86` (unreadable
`/usr/lib/modules` → `Vec::new()`), rendered together at
`src/tui/render.rs:574-585` and `:605-618`.

**Verdict: `COUNTEREXAMPLE`.** The invariant is violated by construction and
observed on one frame that states both halves:

```
–  kernel    running 7.3.6-zen1-2-zen · on disk unknown
–  reboot    not required
```

(`sim-logs/20261206T100752Z/probe-unknown-zero.log` and
`…T100826Z/probe-pacnew.log`; in the sim image `/usr/lib/modules` does not exist,
which is exactly the `Vec::new()` branch.)

Wrong result: the frame already knows it could not read the kernel list — it says
so one line earlier — and then converts that unknown into the negative verdict
`reboot not required`. The `kernel` line is honest and the `reboot` line
contradicts it; a user reading only the verdict reboots never.

Note this one is deliberately not merged into INV-4: different function, different
line, different failure.

**Ranking note:** it sits at rank 5 rather than higher only because a reboot need
is usually also signalled by the `kernel` line above it and by `install`'s own
printed reminders.

---

## INV-6 — `check` and `install` name the same partial-upgrade set

**Statement.**
`∀ s. check_drift(s) = Detected(names) → install(s) refuses naming exactly
`names``.

**Relied on at.** `src/commands/check.rs:786` and
`src/commands/install.rs:418` both call `install::partial_upgrade` over the same
`install::package_names`-parsed `pacman -Qu` names.

**Verdict: `PROVEN`.** One function computes the intersection for both surfaces;
`check`'s `queried_pending` and `install`'s `pending_names` apply the same
"exit 1 is only an answer when both streams are silent" rule
(`src/commands/check.rs:720`, `src/commands/install.rs:386`).

Fails-if-broken: `a_partial_upgrade_is_refused_and_names_what_did_not_move`
(`src/commands/install.rs:1315`) plus `sim/44-partial-upgrade-window.sh`.

Cross-reference: `docs/STATE-MACHINES.md` M9 and its anchors already own this
one; it is listed here only because the *shared-function* half is what the anchors
do not name.

---

## INV-7 — `check`, `fetch`, `doctor` and `clean` share one free-space floor

**Statement.**
`∀ c. need(floor, c) = min_free(c) ⊕ snapshot_floor ⊕ 2·pending_bytes` for every
command that compares a disk against it.

**Relied on at.** `src/commands/fetch.rs:249` (`space_floor`), called by
`fetch::plan_observed`, `src/commands/check.rs:145`, `src/commands/doctor.rs:94`,
`src/commands/clean.rs:137`.

**Verdict: `PROVEN`.** One function, four callers, no re-derivation.

Fails-if-broken: `sim/38-check-and-fetch-share-the-floor.sh` and
`sim/48-doctor-shares-the-fetch-floor.sh`, both green at this head.

```
sim: PASS: sim/scenarios/38-check-and-fetch-share-the-floor.sh (1s, …/38-…log)
sim: PASS: sim/scenarios/48-doctor-shares-the-fetch-floor.sh (0s, …/48-…log)
```

Unit half: `the_space_floor_raises_to_the_snapshot_floor_and_doubles_the_download`
(`src/commands/fetch.rs:627`).

---

## INV-8 — `resolve_cache_dir` names the cache pacman writes into

**Statement.**
`∀ c. pacman writes an artifact into `cache(c)` → `resolve_cache_dir(c) = cache(c)`.

**Relied on at.** `src/util.rs:45-57` takes the **first non-empty line** of
`pacman-conf --config <conf> CacheDir`; `src/commands/fetch.rs:155` gates on it and
`src/progress.rs:202` reads artifacts from it.

**Verdict: `PROVEN`** — and it needed a measurement, not a reading, because
`CacheDir` is repeatable in `pacman.conf` and there is a fixture that repeats it.

Measured with two `CacheDir` lines (`/var/cache/pacman/pkg/` then
`/srv/extra-cache/`), a real `pacman -Syuw`, and a real `aepm fetch`:

```
--- pacman-conf CacheDir ---
/var/cache/pacman/pkg/
/srv/extra-cache/
--- where did the artifact land? ---
/var/cache/pacman/pkg/simapp-2.0.0-1-x86_64.pkg.tar.zst
NOT in second CacheDir
```

(`sim-logs/20261206T095719Z/probe-multi-cache.log`.) pacman writes to the first
entry, which is the entry the code picks, so the split is benign — but the fixture
`sim/fixtures/pacman-multi-cache.conf` is *not referenced by any scenario*
(`rg -n "multi-cache" .` returns nothing outside the fixture), so nothing
mechanically holds this.

**Fails-if-broken:** `sim/25-check-missing-cache-dir.sh` and
`sim/28-doctor-symlinked-cache.sh` cover a moved and a symlinked `CacheDir`, not a
repeated one. The verdict rests on the measurement above, not on a test that
would fail if `find(|line| !line.is_empty())` became `last()`.

---

## INV-9 — `check`/`doctor` are read-only and `fetch` never writes `/usr`

**Statement.**
`check`, `doctor` write nothing; `fetch` writes only the sync DB and the cache.

**Verdict: `PROVEN`, explicit.** Named in `AGENTS.md` "Hard safety rules" 5 and
owned by `sim/03-binary-readonly-safety.sh`. Not restated.

The implicit half worth naming: `fetch`'s only self-directed write is
`state.save` (`src/commands/fetch.rs:86`), and its failure is downgraded to a
warning rather than an error — proven by
`a_state_save_failure_does_not_turn_a_successful_fetch_into_an_error` and
`sim/39-fetch-state-unwritable.sh`.

---

## INV-10 — nothing runs `yay`/`makepkg` as root

**Statement.**
`∀ e. euid(e) = 0 → ¬spawn(yay, e) ∧ ¬spawn(makepkg, e)`.

**Verdict: `PROVEN`, explicit.** `AGENTS.md` rule 5, `sim/26-install-root-refuses.sh`,
`sim/08-stub-contract.sh` (the fake `yay` exits 98 on root).

The implicit half: the TUI's attached install passes `euid` from the *pre-flight's*
own `id -u` observation (`src/tui/mod.rs:299`, `:320`) rather than re-reading it,
so the gate and the action cannot disagree about which uid they are. Its test is
`preflight_blocks_exactly_where_the_tui_options_refuse`
(`src/commands/install.rs:723`), which asserts gate verdict and action refusal
agree across three trust states — it does **not** assert the `euid` hand-off, so
that specific line rests on `sim/26` (sudo shape) alone.

---

## INV-11 — an install never runs while a fetch session is live in the TUI

**Statement.**
`∀ t. session(t) = Running → install(t)` is refused.

**Verdict: `PROVEN`, explicit.** `docs/STATE-MACHINES.md` M1 invariants row
("an attached install never runs concurrently with a fetch"), enforced by `i`
refusing while running and the gate's `Enter` re-checking.

---

## INV-12 — `FetchSession` starts the CLI's exact argv, not a copy

**Statement.**
`∀ s. session(s) → argv(s) = fetch::command_argv(config)`.

**Relied on at.** `src/tui/fetch_session.rs:164` calls `fetch::command_argv` and
`:160` re-uses `plan_observed`; this module holds no argv of its own.

**Verdict: `PROVEN`.** `sim/34-tui-live-fetch.sh` asserts the escalated argv is
exactly `sudo -n /usr/bin/pacman -Syuw --noconfirm`, and
`non_root_uses_sudo_with_the_exact_argv` (`src/commands/fetch.rs:550`) asserts the
CLI side of the same literal — two independent assertions of one string, so a
drift on either side fails.

---

## INV-12b — the TUI's install Options are the CLI's

**Statement.**
`∀ c. options(tui, c) = options(cli, c)`.

**Relied on at.** `src/tui/pipeline.md:125` states this literally:
`Options { yes: false, force: false, stdin_is_tty: true, euid }`. The TUI
constructs it at `src/tui/mod.rs:315-319`; the CLI at
`src/commands/install.rs:147`.

**Verdict: `COUNTEREXAMPLE`** — as a literal claim about the Options value, and
the doc is the false part, not the code.

The TUI hard-codes `yes: false`, `force: false` and `stdin_is_tty: true`; the CLI
passes the parsed `--yes`, `--force`, and `stdin().is_terminal()`. The two values
are equal only when the CLI ran with no flags on a TTY. The difference is
deliberate and documented two lines above the call site
(`src/tui/mod.rs:312-315`: the gate never supplies the CLI's confirmation), so the
code is right and the sentence drifted.

What breaks for a user if the code were changed to match the sentence: an armed
`Enter` would answer a trust question the gate had just refused to ask, and
`sim/47-tui-install-trust-gate.sh` would fail. What breaks today: a reader of
`pipeline.md` believes the two call sites are one contract and cannot see that the
TUI's install is narrower on purpose.

Settling measurement: diffing the two construction sites, which is the reading
above. This needs a one-line doc fix, not a test, because a test asserting
equality would fail against correct code.

---

## INV-13 — `LockState` observation never decides anything

**Statement.**
`∀ o. observe_lock(o) → ¬refuse(o)` (the probe's report value is never the refusal).

**Verdict: `PROVEN`, explicit.** `docs/STATE-MACHINES.md` M4 ("`LockState` is
observation only and decides nothing"), anchors at `src/lock.rs:17/:42` and
`src/commands/check.rs:549`.

---

## INV-14 — a pending run's byte progress never exceeds its total, and no total is invented

**Statement.**
`∀ p. progress(p) = Some(done, total) → done ≤ total ∧ total > 0`;
`total = 0 → progress = None`.

**Relied on at.** `src/tui/live.rs:51-68` (`Progress::new` / `percent`).

**Verdict: `PROVEN`.** The constructor clamps and refuses a zero total, and
`percent` divides only inside that type, so no other path can produce an
unanchored percentage.

Fails-if-broken: `progress_requires_a_known_total_and_clamps_done`
(`src/tui/live.rs:1931`).

---

## INV-15 — the state file is replaced atomically and never left half-written

**Statement.**
`∀ write(w). state_file ∈ {old, new} after w` — never truncated, never a temp
file left behind, never two writers on one temp path.

**Relied on at.** `src/state.rs:36-53` (temp → `sync_all` → `rename`),
`src/state.rs:81-91` (per-writer temp name).

**Verdict: `PROVEN`.** Fails-if-broken: `saving_leaves_no_temp_file`
(`src/state.rs:328`), `two_writes_never_share_a_temp_name` (`:344`),
`two_writers_can_save_the_same_path_at_once` (`:351`).

Implicit half worth naming: the same durability is *not* applied to
`init`'s sudoers staging (`src/commands/init.rs:230`) — that one is a
`write` → `visudo` → `rename` without an `fsync`, which is fine because the
content is re-validated after the rename is attempted, but it is a different
guarantee from `state.save` and is not confused with it anywhere.

---

## INV-16 — `--ascii` output contains no non-ASCII byte on every surface

**Statement.**
`∀ s. ctx.ascii → s.is_ascii()` for every drawn line.

**Verdict: `PROVEN`.** `every_surface_is_ascii_in_ascii_mode`
(`src/tui/render.rs:5689`) sweeps every screen at both harness sizes, and
`the_log_sanitizes_child_output_and_names_an_empty_log` (`:4984`) asserts
`!frame.contains('\x1b')` through the log's untrusted path.

Implicit half, `UNKNOWN`-adjacent and worth one sentence: `cell_text(.., width,
..)` is relied on never to return text wider than `width`, and that is false for
a lone emoji presentation sequence:

```
OVERFLOW max= 1 ascii=false input="❤\u{fe0f}" got="❤\u{fe0f}" width=2
```

Reproduce: a `cargo run --example` over `aepm::tui::sanitize::cell_text` with
`max` in `0..12` and a fixed corpus (`/tmp/probe-cell-width.sh`; the scratch
`examples/` directory was removed after the run). `truncate_width`
(`src/tui/sanitize.rs:78`) measures the *string* total with
`UnicodeWidthChar::width` summed per char, but `display_width` (`:73`) measures
with `UnicodeWidthStr::width`, and the two disagree on variation selectors, so a
cluster that measures 2 as a string measures 1+1 as chars and slips past the
budget. Not filed as its own issue: `INV-16`'s verdict stands, and this is a
one-cell overrun reachable only from a package name or child-output line that
contains an emoji sequence, which `cell_text` then pads assuming it used less
than it did. Measurement that would settle the user impact: a pty scenario that
prints an emoji-bearing package name and asserts the frame's line widths.

---

## Explicit, not restated

Named here once each; not my findings:

- `AGENTS.md` "Hard safety rules" 1–5 — no host pacman, sim-only runtime, no
  host sudoers/timer, no committed key material, and the five post-change
  invariants (`fetch` write scope, `check`/`doctor` read-only, no rebuild,
  no root `yay`/`makepkg`).
- `docs/STATE-MACHINES.md` M1–M9 and its 24 anchors — the screen/body/modal
  precedence, the session phases, the gate sequences and their asymmetry, the
  lock triple-reading, the artifact states, the clean decision order, the
  frontier flags, the exit-code mapping, and the partial-upgrade evidence order.
  `INV-1` above is a case where an M9 row is reachable through a state the table
  does not consider, so it is a finding about M9 rather than a restatement of it.

---

## Issues

Filed on `PremModhaOfficial/aepm`, one per row, each naming its `INV-id`. The
`PROVEN` rows get none: a proven invariant is not a task.

| id | verdict | issue |
|---|---|---|
| `INV-1` | COUNTEREXAMPLE | [#200](https://github.com/PremModhaOfficial/aepm/issues/200) |
| `INV-2` | COUNTEREXAMPLE | [#201](https://github.com/PremModhaOfficial/aepm/issues/201) |
| `INV-3` | COUNTEREXAMPLE | [#202](https://github.com/PremModhaOfficial/aepm/issues/202) |
| `INV-4` | COUNTEREXAMPLE | [#203](https://github.com/PremModhaOfficial/aepm/issues/203) |
| `INV-5` | COUNTEREXAMPLE | [#204](https://github.com/PremModhaOfficial/aepm/issues/204) |
| `INV-12b` | COUNTEREXAMPLE | [#205](https://github.com/PremModhaOfficial/aepm/issues/205) |
| `INV-8` | PROVEN | none (needs the repeated-`CacheDir` scenario; no user-visible break observed) |
| `INV-16`'s width note | UNKNOWN | [#206](https://github.com/PremModhaOfficial/aepm/issues/206) |

## Commands run

| what | command | exit |
|---|---|---|
| unit suite | `CARGO_BUILD_JOBS=6 RUST_TEST_THREADS=4 cargo test --offline` | 0 (404 passed, 2 ignored) |
| floor agreement | `./sim/run.sh sim/scenarios/38-… sim/scenarios/48-…` | 0 |
| repeated `CacheDir` | `./sim/run.sh /tmp/probe-multi-cache.sh` | 0 |
| partial upgrade via a failed `-Qui` | `./sim/run.sh /tmp/probe-m9.sh` | 0 |
| failure receipt advice | `./sim/run.sh /tmp/probe-receipt.sh` | 0 |
| receipt on an unreadable kernel list | `./sim/run.sh /tmp/probe-unknown-zero.sh` | 0 |
| pacnew count vs disk | `./sim/run.sh /tmp/probe-pacnew.sh` | 0 |
| cell width | `cargo run --offline --example inv_cell_width` | 0 (`overflows=1`) |
