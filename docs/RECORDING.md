# RECORDING.md: terminal recordings for CLI and TUI review

Status: tooling. A recording is evidence for review, not proof by itself. A
cast can show something right, wrong, needed, novel, unnecessary, or garbage;
name which before you act on it.

## Format

Recordings are [asciicast v2](https://docs.asciinema.org/manual/asciicast/v2/)
(`.cast`): one JSON header line, then `[seconds, "o", data]` event lines. The
files are plain text and diffable in structure, but timestamps and terminal
noise make them poor golden files. Treat them as review artifacts.

## Record

`scripts/record-cast.py` runs a command in a pty and writes a `.cast`. It uses
Python stdlib only; no `asciinema` package is required.

```sh
# CLI command
scripts/record-cast.py -o /tmp/check.cast -- aepm check --json

# One rendered TUI frame
scripts/record-cast.py -o /tmp/tui.cast --cols 120 --rows 40 -- \
  aepm tui --render-once

# Interactive TUI: pipe input, or pass --input to forward a real tty
printf 'q' | scripts/record-cast.py -o /tmp/tui.cast --cols 120 --rows 40 -- \
  aepm tui

# A sim scenario (captures host-side docker/script output)
scripts/record-cast.py -o /tmp/sim-31.cast -- \
  ./sim/run.sh sim/scenarios/31-tui-readonly.sh
```

Options:

| flag | meaning |
|---|---|
| `-o`, `--output` | output `.cast` path, required |
| `--cols`, `--rows` | pty size; set these for TUI recordings |
| `--title` | header title |
| `--command` | header command string; defaults to the joined argv |
| `--input` | forward stdin from a tty too; default forwards pipe/file stdin |

## Review

Play back with asciinema if installed:

```sh
asciinema play /tmp/tui.cast
```

Without asciinema, inspect the file directly. The header gives size and
command; events carry the terminal stream with timestamps:

```sh
head -1 /tmp/tui.cast | python3 -m json.tool
python3 -c 'import json,sys; [print(e[0], e[2][:120]) for e in map(json.loads, open(sys.argv[1])) if not e[0].__class__ is str and e[1]=="o"]' /tmp/tui.cast | head
```

When reviewing, classify what you see before changing code:

- **right** - behavior matches the spec/gate; keep it.
- **wrong** - behavior contradicts the spec or a gate; fix it and add proof.
- **needed** - missing behavior the spec requires; file or implement it.
- **novel** - useful behavior not in the spec; decide deliberately, then update
  the spec or drop it.
- **not needed/garbage** - noise, accidental output, or dead motion; remove it.

## Storage

Do not commit `.cast` files. Put recordings under `casts/` or another ignored
path, or keep them in scratch/tmp. `*.cast` and `/casts/` are gitignored.
