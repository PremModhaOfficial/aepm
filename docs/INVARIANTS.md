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

Counts: **18 invariants — 9 PROVEN, 6 COUNTEREXAMPLE, 3 UNKNOWN.**

Counterexamples, and they are the rows needing action: `INV-1`, `INV-2`, `INV-3`,
`INV-4`, `INV-5`, `INV-12b`. The three `UNKNOWN` rows (`INV-8`, `INV-13`,
`INV-17`) need a measurement or a type change before they can be called either.
Issue numbers are in [§Issues](#issues).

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

Reproduce (sim only). Save this block to a file and run `./sim/run.sh <file>`:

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

Reproduce. A `yay` that answers `-Qua` with exit 1 and `-Syuu` with a failure,
driven under a pty. Every variable is defined here; paste the block into a file
and run `./sim/run.sh <file>`:

```sh
mkdir -p /etc/aurto && printf 'maintainer\n' >/etc/aurto/trusted-users
mkdir -p /tmp/fakebin
cat > /tmp/fakebin/yay <<'YAY'
#!/bin/sh
case "$1" in
-Qua) exit 1 ;;
-Syuu)
    echo "error: failed retrieving file 'simapp-2.0.0-1-x86_64.pkg.tar.zst' : No space left on device" >&2
    echo "error: failed to commit transaction (unexpected error)" >&2
    exit 1
    ;;
*) exit 0 ;;
esac
YAY
chmod 755 /tmp/fakebin/yay

driver=$(mktemp)
screen=$(mktemp)
cat >"$driver" <<'DRIVER'
#!/bin/bash
PATH=/tmp/fakebin:$PATH script -qec 'stty rows 40 cols 120; aepm tui' /dev/null
DRIVER
chmod 755 "$driver"

( sleep 1; printf 'i'; sleep 1; printf ' '; sleep 1; printf '\r'; sleep 4; printf 'q' ) \
  | timeout 40 runuser -l installer -c "$driver" >"$screen" 2>&1

sed -e 's/\x1b\[[0-9;?]*[a-zA-Z]//g' -e 's/\x1b[()][A-Za-z0-9]//g' "$screen" | tr -d '\r'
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

Reproduce. One `.pacnew` reachable, one at depth 18, one in a mode-`000`
directory, then a successful install through the gate. Paste into a file and run
`./sim/run.sh <file>`; every variable is defined here:

```sh
mkdir -p /etc/aurto && printf 'maintainer\n' >/etc/aurto/trusted-users
mkdir -p /etc/reachable /etc/unreadable
: >/etc/reachable/counted.conf.pacnew
deep=/etc; for i in $(seq 1 18); do deep="$deep/d$i"; done
mkdir -p "$deep"; : >"$deep/beyond-the-cap.conf.pacnew"
: >/etc/unreadable/hidden.conf.pacnew
chmod 000 /etc/unreadable

echo "total .pacnew: $(find /etc -name '*.pacnew' 2>/dev/null | wc -l)"   # 3

mkdir -p /tmp/fakebin
cat > /tmp/fakebin/yay <<'YAY'
#!/bin/sh
case "$1" in
-Qua) exit 1 ;;
-Syuu) echo "fake yay: reported success"; exit 0 ;;
*) exit 0 ;;
esac
YAY
chmod 755 /tmp/fakebin/yay

driver=$(mktemp); screen=$(mktemp)
cat >"$driver" <<'DRIVER'
#!/bin/bash
PATH=/tmp/fakebin:$PATH script -qec 'stty rows 40 cols 120; aepm tui' /dev/null
DRIVER
chmod 755 "$driver"

( sleep 1; printf 'i'; sleep 1; printf ' '; sleep 1; printf '\r'; sleep 4; printf 'q' ) \
  | timeout 40 runuser -l installer -c "$driver" >"$screen" 2>&1

sed -e 's/\x1b\[[0-9;?]*[a-zA-Z]//g' -e 's/\x1b[()][A-Za-z0-9]//g' "$screen" | tr -d '\r' \
  | grep -oE "pacdiff   [^│]{0,80}"
chmod 755 /etc/unreadable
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
observed on one frame that states both halves. Reproduce: in the sim image
`/usr/lib/modules` does not exist, which is the `Vec::new()` branch, so any
received install shows it. Paste into a file and run `./sim/run.sh <file>`:

```sh
mkdir -p /etc/aurto && printf 'maintainer\n' >/etc/aurto/trusted-users
mkdir -p /tmp/fakebin
cat > /tmp/fakebin/yay <<'YAY'
#!/bin/sh
case "$1" in
-Qua) exit 1 ;;
-Syuu) echo "fake yay: ok"; exit 0 ;;
*) exit 0 ;;
esac
YAY
chmod 755 /tmp/fakebin/yay

driver=$(mktemp); screen=$(mktemp)
cat >"$driver" <<'DRIVER'
#!/bin/bash
PATH=/tmp/fakebin:$PATH script -qec 'stty rows 40 cols 120; aepm tui' /dev/null
DRIVER
chmod 755 "$driver"
ls -A /usr/lib/modules 2>&1 | head -2   # absent: the Vec::new() branch

( sleep 1; printf 'i'; sleep 1; printf ' '; sleep 1; printf '\r'; sleep 4; printf 'q' ) \
  | timeout 40 runuser -l installer -c "$driver" >"$screen" 2>&1

sed -e 's/\x1b\[[0-9;?]*[a-zA-Z]//g' -e 's/\x1b[()][A-Za-z0-9]//g' "$screen" | tr -d '\r' \
  | grep -oE "(reboot|kernel)    [^│]{0,60}"
```

Observed, one frame, both lines
(`sim-logs/20261206T100752Z/probe-unknown-zero.log` and
`…T100826Z/probe-pacnew.log`):

```
–  kernel    running 7.3.6-zen1-2-zen · on disk unknown
–  reboot    not required
```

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
`∀ c. pacman writes an artifact into cache(c) → resolve_cache_dir(c) = cache(c)`.

**Relied on at.** `src/util.rs:45-57` takes the **first non-empty line** of
`pacman-conf --config <conf> CacheDir`; `src/commands/fetch.rs:155` gates on it and
`src/progress.rs:202` reads artifacts from it.

**Verdict: `UNKNOWN`.** Issue
[#208](https://github.com/PremModhaOfficial/aepm/issues/208).

The property holds as measured, and no test holds it. `CacheDir` is repeatable in
`pacman.conf`, `sysupgrade` is new, and the code picks the first line — but
`sim/fixtures/pacman-multi-cache.conf` is referenced by no scenario
(`rg -n "multi-cache" .` matches the fixture only), so changing
`find(|line| !line.is_empty())` to `last()` would fail nothing. A verdict that no
test defends is `UNKNOWN` by this document's own rule, so it is not `PROVEN`.

The measurement that was taken. Save this block to a file and run
`./sim/run.sh <file>`; it repeats `CacheDir` in a copy of the fixture, writes the
artifact with a real pacman, and asks `aepm fetch` which directory it picked:

```sh
conf=/usr/local/lib/sim/fixtures/pacman-multi-cache.conf
echo "--- pacman-conf CacheDir ---"
pacman-conf --config "$conf" CacheDir

mkdir -p /srv/extra-cache
cp "$conf" /etc/pacman-multi.conf
printf '\n[sim]\nSigLevel = Never\nServer = file:///srv/simrepo\n' >> /etc/pacman-multi.conf

rm -f /var/cache/pacman/pkg/simapp-2.0.0* /srv/extra-cache/simapp-2.0.0*
echo "--- real -Syuw against the multi-cache conf ---"
pacman -Syuw --noconfirm --config /etc/pacman-multi.conf 2>&1 | tail -6

echo "--- where did the artifact land? ---"
ls -1 /var/cache/pacman/pkg/simapp-2.0.0* 2>/dev/null || echo "NOT in first CacheDir"
ls -1 /srv/extra-cache/simapp-2.0.0* 2>/dev/null || echo "NOT in second CacheDir"

echo "--- which dir does aepm's gate name? ---"
AEPM_PACMAN_CONF=/etc/pacman-multi.conf runuser -l builder -c \
  'AEPM_PACMAN_CONF=/etc/pacman-multi.conf aepm fetch' 2>&1 | head -6
```

Observed (`sim-logs/20261206T095719Z/probe-multi-cache.log`):

```
--- pacman-conf CacheDir ---
/var/cache/pacman/pkg/
/srv/extra-cache/
--- where did the artifact land? ---
/var/cache/pacman/pkg/simapp-2.0.0-1-x86_64.pkg.tar.zst
NOT in second CacheDir
```

pacman writes to the first entry, which is the entry the code picks, so the split
is benign today.

**Measurement that would settle it:** a scenario under `sim/scenarios/` that
installs the multi-`CacheDir` conf, runs `fetch`, and asserts the artifact exists
in the directory `resolve_cache_dir` named — plus the same scenario failing after
`find` is swapped for `last()`. That is exactly what #208 asks for.

**Nearest existing coverage:** `sim/25-check-missing-cache-dir.sh` and
`sim/28-doctor-symlinked-cache.sh` cover a moved and a symlinked `CacheDir`, not a
repeated one.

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

**Relied on at.** `src/tui/mod.rs` arms `Enter` only when
`!open.preflight.blocked()`; during a live session the gate reports blocked, so
the armed path is unreachable and `install::run_with_status` is never called.

**Verdict: `PROVEN`.** Fails-if-broken: `sim/scenarios/34-tui-live-fetch.sh:77-83`
drives a real fetch under a pty and asserts the attest key is **absent** from the
frame (`assert_false "the install gate is refused during a fetch"`) and that the
refused install names its reason (`assert_contains "$clean" "blocked"`). If a live
session stopped blocking the install gate, `space attest` would appear in that
frame and the assertion would fail.

Cross-reference: `docs/STATE-MACHINES.md` M1 invariants row owns the rule; the sim
assertion above is the test the anchors do not name.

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

## INV-13 — a `LockState` observation never decides anything

**Statement.**
`∀ o. observe_lock(o) → ¬refuse(o)` — the report value is never the refusal.

**Relied on at.** `src/commands/check.rs:549` (`collect_lock`) builds the
`LockState` the report renders; the refusal is `lock::check` (`src/lock.rs:17`),
which runs `pgrep` and re-derives the answer itself.

**Verdict: `UNKNOWN`.** No test fails if a consumer starts branching on
`LockState`. `a_held_lock_exits_one_and_is_not_deleted` and
`check_blocks_exactly_where_fetch_blocks` both assert the *gate* refuses; neither
asserts that the report path could not have decided, because "no consumer branches
on this value" is a property of the absence of code, and absence is what no test
can pin.

The structure is currently right: `LockState` is data, `lock::check` is the gate,
and `doctor`'s `report_lock` gives its own verdict. That is why this is `UNKNOWN`
rather than `COUNTEREXAMPLE` — the property holds by inspection, not by test.

**Measurement that would settle it:** a type split, not a test. Make
`LockState` non-`Clone`-into-the-gate by construction — for example, have
`lock::check` take a `&LockRefusal` that only it can build — so a consumer
*can* not branch on the report. Then the compiler enforces it and the verdict
becomes `PROVEN` with no test needed. Cross-reference:
`docs/STATE-MACHINES.md` M4 states the rule; this row records that nothing
enforces it.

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

---

## INV-17 — `cell_text` never exceeds the width budget it is given

**Statement.**
`∀ s, max. display_width(cell_text(s, max, ascii)) ≤ max`.

**Relied on at.** `src/tui/sanitize.rs:78` (`truncate_width`) budgets by summing
`UnicodeWidthChar::width` per char, while `src/tui/sanitize.rs:73`
(`display_width`) measures the result with `UnicodeWidthStr::width`. The two
disagree on an emoji presentation sequence, so a cluster that measures 2 as a
string measures 1+1 per char and slips past the budget. `cell_text` is the single
gate every drawn span goes through (`src/tui/render.rs`, 46 call sites).

**Verdict: `UNKNOWN`.** Issue
[#206](https://github.com/PremModhaOfficial/aepm/issues/206). The overrun was
measured; its user impact was not, which is why this is `UNKNOWN` and not a
`COUNTEREXAMPLE`.

Measured over `max` in `0..12` and a fixed corpus:

```
OVERFLOW max= 1 ascii=false input="\u{2764}\u{fe0f}" got="\u{2764}\u{fe0f}" width=2
overflows=1
```

Reproduce:

```sh
mkdir -p examples
cat > examples/inv_cell_width.rs <<'EOF'
fn main() {
    let inputs = ["\u{202e}abc", "a\u{0}b", "\u{1b}[31mred", "界界界", "caf\u{e9}",
                  "ab\u{301}", "\u{1F1FA}\u{1F1F8}", "\u{2764}\u{fe0f}", "a\tb"];
    let mut over = 0usize;
    for max in 0usize..12 {
        for input in inputs {
            for ascii in [false, true] {
                let got = aepm::tui::sanitize::cell_text(input, max, ascii);
                let w = aepm::tui::sanitize::display_width(&got);
                if w > max { over += 1; println!("OVERFLOW max={max} ascii={ascii} {input:?} -> {got:?} width={w}"); }
            }
        }
    }
    println!("overflows={over}");
}
EOF
CARGO_BUILD_JOBS=6 cargo run --offline --quiet --example inv_cell_width
rm -f examples/inv_cell_width.rs
rmdir examples 2>/dev/null || true
```

`rmdir` only removes `examples/` if this block left it empty, so a checkout that
already had an `examples/` directory keeps every file in it.

**Measurement that would settle it:** a pty scenario that renders a package name
or a captured child-output line containing an emoji presentation sequence, then
asserts every line's `display_width` is within the frame width. If `fit`/`fit_right`
(`src/tui/render.rs:2358-2368`) absorb the extra cell because they pad with
`width.saturating_sub(used)` and `used` is also `display_width`, nothing overflows
visibly and this is a latent inconsistency; if a raw `cell_text` result is placed
without a pad, one cell is stolen from the neighbouring column.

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
| `INV-8` | UNKNOWN | [#208](https://github.com/PremModhaOfficial/aepm/issues/208) |
| `INV-13` | UNKNOWN | none: the fix is a type, recorded in §INV-13 |
| `INV-17` | UNKNOWN | [#206](https://github.com/PremModhaOfficial/aepm/issues/206) |

## Commands run

Every row is re-runnable from the repository at this head. A row whose script is
"inline in §INV-n" is the block printed in that section; save it and pass the path
to `./sim/run.sh`. The three that were first run as `/tmp/*.sh` are inlined in
their own sections for exactly that reason.

| what | command | exit | script |
|---|---|---|---|
| unit suite | `CARGO_BUILD_JOBS=6 RUST_TEST_THREADS=4 cargo test --offline` | 0 (404 passed, 2 ignored) | — |
| floor agreement | `./sim/run.sh sim/scenarios/38-… sim/scenarios/48-…` | 0 | in-repo |
| repeated `CacheDir` | `./sim/run.sh <multi-cache probe>` | 0 | inline in §INV-8 |
| partial upgrade via a failed `-Qui` | `./sim/run.sh <m9 probe>` | 0 | inline in §INV-1 |
| failure receipt advice | `./sim/run.sh <receipt probe>` | 0 | inline in §INV-2 |
| receipt on an unreadable kernel list | `./sim/run.sh <kernel probe>` | 0 | inline in §INV-5 |
| pacnew count vs disk | `./sim/run.sh <pacnew probe>` | 0 | inline in §INV-4 |
| cell width | `cargo run --offline --example inv_cell_width` | 0 (`overflows=1`) | inline in §INV-17 |
