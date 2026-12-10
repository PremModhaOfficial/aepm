#!/usr/bin/env bash
# Prove the asciicast v2 recorder writes a valid cast and preserves exit codes.
# Stdlib Python only; no asciinema package required.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

command -v python3 >/dev/null 2>&1 || {
  echo "::error::python3 not found — scripts/record-cast.py needs python3"
  exit 1
}

python3 -m py_compile scripts/record-cast.py

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

python3 scripts/record-cast.py -o "$tmp/ok.cast" --cols 80 --rows 24 -- \
  bash -lc 'printf "hello\n"' >/dev/null

python3 - "$tmp/ok.cast" <<'PY'
import json, sys
path = sys.argv[1]
with open(path, encoding="utf-8") as f:
    header = json.loads(f.readline())
    events = [json.loads(line) for line in f if line.strip()]
assert header["version"] == 2
assert header["width"] == 80
assert header["height"] == 24
assert isinstance(header.get("command"), str) and header["command"]
assert events, "cast has no events"
for event in events:
    assert isinstance(event, list) and len(event) == 3
    ts, kind, data = event
    assert isinstance(ts, (int, float)) and ts >= 0
    assert kind == "o"
    assert isinstance(data, str)
text = "".join(e[2] for e in events)
assert "hello" in text
PY

set +e
python3 scripts/record-cast.py -o "$tmp/fail.cast" -- bash -lc 'exit 7' >/dev/null
rc=$?
set -e
[[ $rc -eq 7 ]] || {
  echo "::error::record-cast.py exited $rc, want 7"
  exit 1
}

python3 - "$tmp/fail.cast" <<'PY'
import json, sys
header = json.loads(open(sys.argv[1], encoding="utf-8").readline())
assert header["version"] == 2
PY

echo "record-cast: ok"
