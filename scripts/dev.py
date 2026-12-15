#!/usr/bin/env python3
"""Run the app for development: Django's runserver and Vite's dev server, in one terminal.

Usage: make dev   (the Makefile sets DJANGO_DEBUG=1)
       make demo [TO=<phase>]   (adds the demo cast; see backend/pressday/demo.py)
       make demo STORY=1   (the owner's whole story at /demo/; see pressday/demo_story.py)

Applies pending migrations, then starts both servers. Each reloads on its own when a file
changes. Every output line is prefixed with the server it came from. Ctrl-C stops both, and
when either one exits, the other is stopped too.

Each server runs in its own process group, so stopping it also stops what it started:
runserver's reloader runs the server in a child process, and npm runs Vite through a shell.

`--demo [phase]` runs on a fresh demo database, backend/demo.sqlite3, with a short writing time,
and adds a third process: `manage.py demo`, the scripted cast, which waits for the API.

Standard library only: this runs on the host with the system python3, so it can say
`make install` is needed when the virtualenv is missing.
"""

from __future__ import annotations  # macOS ships Python 3.9, which needs this for `X | None`.

import argparse
import os
import signal
import socket
import subprocess
import sys
import threading
import time
from pathlib import Path
from typing import IO, NamedTuple

ROOT = Path(__file__).resolve().parent.parent
BACKEND = ROOT / "backend"
VENV_PYTHON = BACKEND / ".venv" / "bin" / "python"
VITE = ROOT / "frontend" / "node_modules" / ".bin" / "vite"
DEMO_DB = BACKEND / "demo.sqlite3"
DEMO_WRITING_SECONDS = "30"
API_PORT = 8000
WEB_PORT = 5173
GRACE_SECONDS = 5.0
POLL_SECONDS = 0.1


class Command(NamedTuple):
    name: str
    argv: list[str]
    cwd: Path
    env: dict[str, str] | None = None


def default_commands() -> tuple[Command, list[Command]]:
    """The migrate step, then the two servers."""
    return _commands({})


def demo_commands(to: str | None, story: bool = False) -> tuple[Command, list[Command]]:
    """As default_commands, on the demo database with a short writing time, plus the cast; with
    `story`, the cast plays the owner's whole story around press day."""
    setup, servers = _commands(
        {"DJANGO_DB_PATH": str(DEMO_DB), "DJANGO_WRITING_SECONDS": DEMO_WRITING_SECONDS}
    )
    cast = [
        str(VENV_PYTHON),
        "manage.py",
        "demo",
        *(["--to", to] if to else []),
        *(["--story"] if story else []),
    ]
    return setup, [*servers, Command("demo", cast, BACKEND, setup.env)]


def _commands(extra_env: dict[str, str]) -> tuple[Command, list[Command]]:
    python_env = {**os.environ, "PYTHONUNBUFFERED": "1", **extra_env}
    manage = [str(VENV_PYTHON), "manage.py"]
    migrate = Command("api", [*manage, "migrate"], BACKEND, python_env)
    servers = [
        Command("api", [*manage, "runserver", f"127.0.0.1:{API_PORT}"], BACKEND, python_env),
        Command("web", ["npm", "--prefix", "frontend", "run", "dev"], ROOT),
    ]
    return migrate, servers


def remove_demo_database() -> None:
    for path in (DEMO_DB, DEMO_DB.with_name(DEMO_DB.name + "-journal")):
        if path.exists():
            path.unlink()


def port_in_use(port: int) -> bool:
    """Whether anything answers on the port. Vite's "localhost" can mean ::1, so try both."""
    for host in ("127.0.0.1", "::1"):
        try:
            with socket.create_connection((host, port), timeout=0.5):
                return True
        except OSError:
            continue
    return False


class _Output:
    """Writes whole lines to stdout, one thread at a time."""

    def __init__(self, out: IO[str]) -> None:
        self._out = out
        self._lock = threading.Lock()

    def line(self, text: str) -> None:
        with self._lock:
            self._out.write(text + "\n")
            self._out.flush()

    def pump(self, name: str, stream: IO[bytes]) -> None:
        for raw in iter(stream.readline, b""):
            self.line(f"{name} | {raw.decode(errors='replace').rstrip()}")


def _start(command: Command, output: _Output) -> tuple[subprocess.Popen, threading.Thread]:
    # stdin is a pipe left open and never written to. A child in its own process group that
    # reads the terminal is stopped by SIGTTIN, and Vite quits when its stdin ends.
    process = subprocess.Popen(  # noqa: S603
        command.argv,
        cwd=command.cwd,
        env=command.env,
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        start_new_session=True,
    )
    pump = threading.Thread(target=output.pump, args=(command.name, process.stdout), daemon=True)
    pump.start()
    return process, pump


def _signal_group(process: subprocess.Popen, signum: int) -> None:
    try:
        os.killpg(process.pid, signum)
    except ProcessLookupError:
        pass


def _stop(processes: list[subprocess.Popen], grace: float) -> None:
    """SIGTERM every group, give the leaders `grace` seconds, then SIGKILL whatever is left."""
    for process in processes:
        _signal_group(process, signal.SIGTERM)
    deadline = time.monotonic() + grace
    for process in processes:
        try:
            process.wait(timeout=max(0.0, deadline - time.monotonic()))
        except subprocess.TimeoutExpired:
            pass
    for process in processes:
        _signal_group(process, signal.SIGKILL)
        process.wait()


def run(
    servers: list[Command],
    *,
    setup: Command | None = None,
    required: tuple[Path, ...] = (),
    ports: tuple[int, ...] = (),
    grace: float = GRACE_SECONDS,
    out: IO[str] = sys.stdout,
) -> int:
    """Run `setup` to completion, then the servers until one exits or a signal arrives.

    Returns 1 when something is missing, a port is taken, setup fails or a server exits;
    128 + the signal's number when stopped by SIGINT or SIGTERM.
    """
    output = _Output(out)
    for path in required:
        if not path.exists():
            missing = os.path.relpath(path, ROOT)
            output.line(f"dev: {missing} is missing; run `make install` on the host")
            return 1
    for port in ports:
        if port_in_use(port):
            output.line(f"dev: port {port} is already in use")
            return 1

    received: list[int] = []
    wake = threading.Event()

    def on_signal(signum: int, _frame: object) -> None:
        received.append(signum)
        wake.set()

    signal.signal(signal.SIGINT, on_signal)
    signal.signal(signal.SIGTERM, on_signal)

    running: list[tuple[Command, subprocess.Popen, threading.Thread]] = []

    def wait_for_exit_or_signal() -> tuple[Command, int] | None:
        while not received:
            for command, process, _pump in running:
                status = process.poll()
                if status is not None:
                    return command, status
            wake.wait(POLL_SECONDS)
        return None

    def stop() -> None:
        _stop([process for _command, process, _pump in running], grace)
        for _command, process, pump in running:
            pump.join(timeout=1)
            if process.stdin:
                process.stdin.close()

    def run_stage(stage: list[Command]) -> tuple[Command, int] | None:
        running[:] = [(command, *_start(command, output)) for command in stage]
        exited = wait_for_exit_or_signal()
        stop()
        return exited

    exited = run_stage([setup]) if setup else None
    if not received and (exited is None or exited[1] == 0):
        exited = run_stage(servers)
    if received:
        output.line("dev: stopped")
        return 128 + received[0]
    name, status = exited[0].name, exited[1]
    output.line(f"dev: {name} exited with status {status}; stopped the rest")
    return 1


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Run the app for development.")
    parser.add_argument(
        "--demo",
        nargs="?",
        const="",
        metavar="PHASE",
        help="add the demo cast on a fresh demo database; with a phase, fast-forward to it",
    )
    parser.add_argument(
        "--story",
        action="store_true",
        help="with --demo, play the owner's whole story in one demo window",
    )
    options = parser.parse_args(argv)
    if options.story and (options.demo is None or options.demo):
        parser.error("--story goes with --demo and no phase (STORY=1 without TO)")
    if options.demo is None:
        setup, servers = default_commands()
    else:
        setup, servers = demo_commands(options.demo or None, options.story)
    ports = (API_PORT, WEB_PORT)
    # Left alone while a port is taken: a demo already running may be using it.
    if options.demo is not None and not any(port_in_use(port) for port in ports):
        remove_demo_database()
    return run(servers, setup=setup, required=(VENV_PYTHON, VITE), ports=ports)


if __name__ == "__main__":
    sys.exit(main())
