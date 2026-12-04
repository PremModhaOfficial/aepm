#!/usr/bin/env bash
# doctor: a root-owned 0640 snapper config is a blocked row, not a fatal error.
#
# The shipped snapper shape is `/etc/snapper/configs/root` mode 0640 root:root,
# which the user who runs the timer cannot read. Doctor used to return an
# execution error there: no summary, exit 2 instead of 1, and the disk and lock
# rows after it were never collected.
source /usr/local/lib/sim/lib.sh

echo "scenario: an unreadable snapper config blocks instead of aborting"

# snapper installed: no /etc/sim/snapper.exit, so `snapper --version` succeeds.
mkdir -p /etc/aurto /etc/snapper/configs
chown alpm:alpm /var/cache/pacman/pkg
chmod 0755 /var/cache/pacman/pkg
printf 'builder ALL=(root) NOPASSWD: /usr/bin/pacman -Syuw --noconfirm\n' >/etc/sudoers.d/aepm
chmod 0440 /etc/sudoers.d/aepm
printf 'maintainer\n' >/etc/aurto/trusted-users
printf 'Include = /etc/pacman.d/aurto\n' >>/etc/pacman.conf
printf '[Journal]\nStorage=persistent\nSystemMaxUse=500M\n' >/etc/systemd/journald.conf
# Both systemctl call sites read the same stub file: the user timer and snapper's.
printf 'Tue 2026-11-11 00:00:00 UTC  aepm.timer\nTue 2026-11-11 00:00:00 UTC  snapper-timeline.timer\nTue 2026-11-11 00:00:00 UTC  snapper-cleanup.timer\n' >/etc/sim/systemctl.out
# Traversable directory, valid ranges, then the reported shape: root-owned 0640.
printf 'SPACE_LIMIT = "0.1-0.5"\nFREE_LIMIT = "0.1-0.5"\n' >/etc/snapper/configs/root
chown root:root /etc/snapper/configs/root
chmod 0640 /etc/snapper/configs/root

before_usr=$(usr_state)
before_db=$(tree_state /var/lib/pacman/local)

# As root every read succeeds and this scenario would prove nothing.
log=$(mktemp)
runuser -l builder -c 'aepm doctor' >"$log" 2>&1
status=$?

assert_eq "$status" "1" "doctor exited 1, not 2"
assert_contains "$(cat "$log")" \
    "snapper: /etc/snapper/configs/root is not readable (permission denied)" \
    "the blocked row names the path and the reason"
assert_contains "$(cat "$log")" "doctor: disk /: " \
    "the root disk row still collected after the snapper row"
assert_contains "$(cat "$log")" "doctor: lock: " \
    "the lock row still collected after the snapper row"
assert_contains "$(cat "$log")" "doctor: action needed (1 problem(s))" \
    "the summary printed and the unreadable config was the only problem"

json=$(mktemp)
runuser -l builder -c 'aepm doctor --json' >"$json" 2>&1
json_status=$?

problems_field=$(grep -o '"problems":[0-9]*' "$json" | cut -d: -f2)
blocked_rows=$(grep -o '"verdict":"blocked"' "$json" | wc -l)

assert_eq "$json_status" "1" "doctor --json exited 1, not 2"
assert_eq "$problems_field" "1" "the JSON problems count is 1"
assert_eq "$blocked_rows" "1" "the JSON carries exactly one blocked check"
assert_contains "$(cat "$json")" '"verdict":"action_needed"' "the JSON verdict"
assert_contains "$(cat "$json")" '"error":null' "no error: the report says what it could not read"

assert_eq "$(tree_state /var/lib/pacman/local)" "$before_db" "doctor left the package DB unchanged"
assert_eq "$(usr_state)" "$before_usr" "doctor left /usr unchanged"

finish
