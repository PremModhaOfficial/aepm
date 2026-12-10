#!/usr/bin/env python3
"""Record a terminal session as an asciicast v2 (.cast) file.

Writes asciicast v2: one JSON header line, then [seconds, "o", data] event
lines. The child runs in a pty so CLI and TUI programs see a terminal. Stdlib
only; no asciinema package required.

Examples:
  scripts/record-cast.py -o run.cast -- aepm check
  scripts/record-cast.py -o tui.cast --cols 120 --rows 40 -- aepm tui --render-once
  printf 'q' | scripts/record-cast.py -o tui.cast --cols 120 --rows 40 -- aepm tui
  scripts/record-cast.py -o sim.cast -- ./sim/run.sh sim/scenarios/31-tui-readonly.sh
"""
from __future__ import annotations

import argparse
import codecs
import fcntl
import json
import os
import pty
import select
import signal
import struct
import subprocess
import sys
import termios
import time
from typing import TextIO


def set_winsize(fd: int, rows: int, cols: int) -> None:
    fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))


def write_event(out: TextIO, start: float, kind: str, data: str) -> None:
    if not data:
        return
    event = [round(time.monotonic() - start, 6), kind, data]
    out.write(json.dumps(event, ensure_ascii=False, separators=(",", ":")) + "\n")
    out.flush()


def record(args: argparse.Namespace) -> int:
    cmd = args.cmd
    if not cmd:
        print("record-cast: missing command after --", file=sys.stderr)
        return 2

    output_path = os.path.abspath(args.output)
    os.makedirs(os.path.dirname(output_path), exist_ok=True)

    master, slave = pty.openpty()
    set_winsize(slave, args.rows, args.cols)

    env = os.environ.copy()
    env.setdefault("TERM", "xterm-256color")

    header = {
        "version": 2,
        "width": args.cols,
        "height": args.rows,
        "timestamp": int(time.time()),
        "env": {
            "TERM": env.get("TERM", "xterm-256color"),
            "SHELL": env.get("SHELL", "/bin/sh"),
        },
    }
    if args.title:
        header["title"] = args.title
    header["command"] = args.command if args.command else " ".join(cmd)

    start = time.monotonic()
    proc = subprocess.Popen(
        cmd,
        stdin=slave,
        stdout=slave,
        stderr=slave,
        env=env,
        close_fds=True,
        start_new_session=True,
    )
    os.close(slave)

    decoder = codecs.getincrementaldecoder("utf-8")("replace")
    stdin_fd = sys.stdin.fileno()
    forward_stdin = (not sys.stdin.isatty()) or args.input

    with open(output_path, "w", encoding="utf-8") as out:
        out.write(json.dumps(header, ensure_ascii=False, separators=(",", ":")) + "\n")
        out.flush()

        def emit(chunk: bytes) -> None:
            text = decoder.decode(chunk)
            if text:
                write_event(out, start, "o", text)

        try:
            while True:
                read_fds = [master]
                if forward_stdin:
                    read_fds.append(stdin_fd)
                try:
                    ready, _, _ = select.select(read_fds, [], [], 0.05)
                except InterruptedError:
                    continue

                if master in ready:
                    try:
                        chunk = os.read(master, 65536)
                    except OSError:
                        chunk = b""
                    if chunk:
                        emit(chunk)
                    else:
                        break

                if forward_stdin and stdin_fd in ready:
                    try:
                        data = os.read(stdin_fd, 65536)
                    except OSError:
                        data = b""
                    if data:
                        os.write(master, data)
                    else:
                        forward_stdin = False

                if proc.poll() is not None:
                    while True:
                        try:
                            r, _, _ = select.select([master], [], [], 0)
                        except InterruptedError:
                            continue
                        if not r:
                            break
                        try:
                            chunk = os.read(master, 65536)
                        except OSError:
                            chunk = b""
                        if not chunk:
                            break
                        emit(chunk)
                    break
        except KeyboardInterrupt:
            try:
                os.killpg(proc.pid, signal.SIGTERM)
            except ProcessLookupError:
                pass
        finally:
            tail = decoder.decode(b"", final=True)
            if tail:
                write_event(out, start, "o", tail)
            try:
                os.close(master)
            except OSError:
                pass

    try:
        proc.wait(timeout=5)
    except subprocess.TimeoutExpired:
        try:
            os.killpg(proc.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
        proc.wait(timeout=5)

    return proc.returncode if proc.returncode is not None else 1


def parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Record a terminal session as asciicast v2 (.cast).",
    )
    parser.add_argument("-o", "--output", required=True, help="Output .cast path")
    parser.add_argument("--cols", type=int, default=int(os.environ.get("COLUMNS", "120")))
    parser.add_argument("--rows", type=int, default=int(os.environ.get("LINES", "40")))
    parser.add_argument("--title", help="Cast header title")
    parser.add_argument("--command", help="Cast header command (default: joined argv)")
    parser.add_argument(
        "--input",
        action="store_true",
        help="Forward tty stdin to the child (default: only pipe/file stdin)",
    )
    parser.add_argument("cmd", nargs=argparse.REMAINDER, help="Command after --")
    args = parser.parse_args(argv)
    if args.cmd and args.cmd[0] == "--":
        args.cmd = args.cmd[1:]
    if not args.command and args.cmd:
        args.command = " ".join(args.cmd)
    return args


def main(argv: list[str]) -> int:
    args = parse_args(argv)
    return record(args)


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
