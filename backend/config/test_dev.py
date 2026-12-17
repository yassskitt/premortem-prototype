"""Tests for scripts/dev.py, the supervisor behind `make dev`.

Short Python programs stand in for runserver and Vite. Each fake server listens on a port it
prints, so a test can tell it has stopped when the port refuses connections: a killed process
can linger as a zombie where nothing reaps it, but its sockets close.
"""

import fcntl
import importlib.util
import json
import os
import pty
import queue
import signal
import socket
import sqlite3
import subprocess
import sys
import termios
import textwrap
import threading
import time
from pathlib import Path

import pytest

DEV_PATH = Path(__file__).resolve().parent.parent.parent / "scripts" / "dev.py"

_spec = importlib.util.spec_from_file_location("dev", DEV_PATH)
dev = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(dev)

DEADLINE_SECONDS = 15

# Runs dev.run() with the commands, setup, required paths, ports and grace period given as JSON.
_DRIVER = textwrap.dedent(
    """
    import importlib.util, json, sys
    from pathlib import Path
    spec = importlib.util.spec_from_file_location("dev", sys.argv[1])
    dev = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(dev)
    config = json.loads(sys.argv[2])
    def command(name, code):
        return dev.Command(name, [sys.executable, "-u", "-c", code], Path.cwd())
    setup = config.get("setup")
    sys.exit(dev.run(
        [command(name, code) for name, code in config["servers"]],
        setup=command("setup", setup) if setup else None,
        required=tuple(Path(p) for p in config.get("required", [])),
        ports=tuple(config.get("ports", [])),
        grace=config.get("grace", 5),
    ))
    """
)

SERVE = textwrap.dedent(
    """
    import socket, time
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    s.listen()
    print("port", s.getsockname()[1], flush=True)
    time.sleep(60)
    """
)

# A server started by a parent that waits on it, as runserver's reloader does.
SERVE_IN_CHILD = textwrap.dedent(
    f"""
    import subprocess, sys
    subprocess.run([sys.executable, "-c", {SERVE!r}])
    """
)

IGNORE_SIGTERM_AND_SERVE = "import signal; signal.signal(signal.SIGTERM, signal.SIG_IGN)\n" + SERVE


class Supervisor:
    def __init__(self, tmp_path: Path, config: dict) -> None:
        self.lines: queue.Queue[str] = queue.Queue()
        self.seen: list[str] = []
        self.process = subprocess.Popen(  # noqa: S603
            [sys.executable, "-c", _DRIVER, str(DEV_PATH), json.dumps(config)],
            cwd=tmp_path,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
        )
        threading.Thread(target=self._read, daemon=True).start()

    def _read(self) -> None:
        for line in self.process.stdout:
            self.lines.put(line.rstrip("\n"))

    def wait_for(self, predicate) -> str:
        deadline = time.monotonic() + DEADLINE_SECONDS
        while time.monotonic() < deadline:
            try:
                line = self.lines.get(timeout=0.1)
            except queue.Empty:
                continue
            self.seen.append(line)
            if predicate(line):
                return line
        raise AssertionError(f"no matching line; saw {self.seen}")

    def ports(self, count: int) -> list[int]:
        lines = [self.wait_for(lambda line: " | port " in line) for _ in range(count)]
        return [int(line.split()[-1]) for line in lines]

    def finish(self) -> tuple[int, list[str]]:
        status = self.process.wait(timeout=DEADLINE_SECONDS)
        time.sleep(0.2)
        while not self.lines.empty():
            self.seen.append(self.lines.get())
        return status, self.seen


def closed(port: int) -> bool:
    deadline = time.monotonic() + DEADLINE_SECONDS
    while time.monotonic() < deadline:
        try:
            with socket.create_connection(("127.0.0.1", port), timeout=0.5):
                pass
        except ConnectionRefusedError:
            return True
        except OSError:
            # A timeout means the port is still open: fake servers never accept, so their
            # backlog fills and connections hang instead of being refused.
            pass
        time.sleep(0.1)
    return False


@pytest.fixture
def listening():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        s.listen()
        yield s.getsockname()[1]


def test_output_is_prefixed_and_passed_on_as_it_is_printed(tmp_path):
    code = "import time; print('one'); print('two'); time.sleep(60)"
    supervisor = Supervisor(tmp_path, {"servers": [["api", code]]})
    supervisor.wait_for(lambda line: line == "api | one")
    supervisor.wait_for(lambda line: line == "api | two")
    supervisor.process.send_signal(signal.SIGTERM)
    supervisor.finish()


def test_servers_get_a_stdin_that_is_not_a_terminal_and_stays_open(tmp_path):
    code = textwrap.dedent(
        """
        import select, sys, time
        readable, _, _ = select.select([sys.stdin], [], [], 0.5)
        print("tty", sys.stdin.isatty(), "ended", bool(readable), flush=True)
        time.sleep(60)
        """
    )
    supervisor = Supervisor(tmp_path, {"servers": [["web", code]]})
    supervisor.wait_for(lambda line: line == "web | tty False ended False")
    supervisor.process.send_signal(signal.SIGTERM)
    supervisor.finish()


def test_a_server_exiting_stops_the_other_and_fails(tmp_path):
    supervisor = Supervisor(
        tmp_path,
        {"servers": [["web", SERVE], ["api", "import time; time.sleep(1); raise SystemExit(3)"]]},
    )
    [port] = supervisor.ports(1)
    status, lines = supervisor.finish()
    assert status == 1
    assert "dev: api exited with status 3; stopped the rest" in lines
    assert closed(port)


@pytest.mark.parametrize(("signum", "status"), [(signal.SIGINT, 130), (signal.SIGTERM, 143)])
def test_a_signal_stops_both_servers_and_what_they_started(tmp_path, signum, status):
    supervisor = Supervisor(tmp_path, {"servers": [["api", SERVE_IN_CHILD], ["web", SERVE]]})
    ports = supervisor.ports(2)
    supervisor.process.send_signal(signum)
    assert supervisor.finish()[0] == status
    assert all(closed(port) for port in ports)


def test_a_server_ignoring_sigterm_is_killed_after_the_grace_period(tmp_path):
    supervisor = Supervisor(
        tmp_path, {"servers": [["api", IGNORE_SIGTERM_AND_SERVE]], "grace": 0.5}
    )
    [port] = supervisor.ports(1)
    supervisor.process.send_signal(signal.SIGTERM)
    assert supervisor.finish()[0] == 143
    assert closed(port)


def test_setup_runs_to_completion_before_the_servers_start(tmp_path):
    setup = "import time, pathlib; time.sleep(0.5); pathlib.Path('migrated').touch()"
    server = "import pathlib; print('migrated first:', pathlib.Path('migrated').exists())"
    supervisor = Supervisor(tmp_path, {"setup": setup, "servers": [["api", server]]})
    status, lines = supervisor.finish()
    assert "api | migrated first: True" in lines
    assert status == 1


def test_a_failed_setup_starts_no_server(tmp_path):
    supervisor = Supervisor(
        tmp_path, {"setup": "raise SystemExit(2)", "servers": [["api", "print('started')"]]}
    )
    status, lines = supervisor.finish()
    assert status == 1
    assert "dev: setup exited with status 2; stopped the rest" in lines
    assert not any("started" in line for line in lines)


def test_a_port_in_use_starts_nothing_and_names_the_port(tmp_path, listening):
    supervisor = Supervisor(
        tmp_path,
        {
            "setup": "print('started')",
            "servers": [["api", "print('started')"]],
            "ports": [listening],
        },
    )
    status, lines = supervisor.finish()
    assert status == 1
    assert lines == [f"dev: port {listening} is already in use"]


def test_a_missing_install_starts_nothing_and_says_to_install(tmp_path):
    missing = tmp_path / "missing"
    supervisor = Supervisor(
        tmp_path, {"servers": [["api", "print('started')"]], "required": [str(missing)]}
    )
    status, lines = supervisor.finish()
    assert status == 1
    assert len(lines) == 1
    assert "is missing; run `make install` on the host" in lines[0]


def test_a_port_listening_only_on_ipv6_counts_as_in_use():
    try:
        s = socket.socket(socket.AF_INET6)
        s.bind(("::1", 0))
    except OSError:
        pytest.skip("no IPv6 loopback here")
    with s:
        s.listen()
        assert dev.port_in_use(s.getsockname()[1])


def test_a_free_port_is_not_in_use():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    assert not dev.port_in_use(port)


def test_the_real_commands_migrate_then_run_both_servers_unbuffered():
    setup, servers = dev.default_commands()
    assert setup.argv[1:] == ["manage.py", "migrate"]
    api, web = servers
    assert api.argv[1:] == ["manage.py", "runserver", "127.0.0.1:8000"]
    assert web.argv == ["npm", "--prefix", "frontend", "run", "dev"]
    assert setup.env["PYTHONUNBUFFERED"] == api.env["PYTHONUNBUFFERED"] == "1"


def test_make_dev_checks_the_install_and_both_ports_before_starting(monkeypatch):
    calls = []
    monkeypatch.setattr(dev, "run", lambda servers, **options: calls.append(options) or 0)
    assert dev.main([]) == 0
    [options] = calls
    assert options["ports"] == (8000, 5173)
    assert options["required"] == (dev.VENV_PYTHON, dev.VITE)
    assert options["setup"].argv[1:] == ["manage.py", "migrate"]


def test_make_demo_adds_the_cast_on_the_demo_database_with_a_short_writing_time():
    setup, servers = dev.demo_commands("07")
    api, web, cast = servers
    assert cast.argv[1:] == ["manage.py", "demo", "--to", "07"]
    assert cast.cwd == dev.BACKEND
    for command in (setup, api, cast):
        assert command.env["DJANGO_DB_PATH"] == str(dev.BACKEND / "demo.sqlite3")
        assert Path(command.env["DJANGO_DB_PATH"]).is_absolute()
        assert command.env["DJANGO_WRITING_SECONDS"] == "30"
    assert web.argv == ["npm", "--prefix", "frontend", "run", "dev"]
    assert dev.demo_commands(None)[1][2].argv[1:] == ["manage.py", "demo"]


def test_make_demo_story_plays_the_whole_story_and_cant_fast_forward(monkeypatch, capsys):
    assert dev.demo_commands(None, story=True)[1][2].argv[1:] == ["manage.py", "demo", "--story"]
    monkeypatch.setattr(dev, "port_in_use", lambda port: False)
    removed = []
    monkeypatch.setattr(dev, "remove_demo_database", lambda: removed.append(True))
    calls = []
    monkeypatch.setattr(dev, "run", lambda servers, **options: calls.append(servers) or 0)
    assert dev.main(["--demo", "--story"]) == 0
    assert calls[0][2].argv[3:] == ["--story"]
    for argv in (["--demo", "07", "--story"], ["--story"]):
        with pytest.raises(SystemExit):
            dev.main(argv)
    assert "--story goes with --demo and no phase" in capsys.readouterr().err
    assert len(calls) == len(removed) == 1


def test_make_dev_keeps_the_development_database():
    setup, servers = dev.default_commands()
    assert setup.env.get("DJANGO_DB_PATH") == os.environ.get("DJANGO_DB_PATH")
    assert setup.env.get("DJANGO_WRITING_SECONDS") == os.environ.get("DJANGO_WRITING_SECONDS")
    assert len(servers) == 2


@pytest.mark.parametrize(("argv", "phase"), [(["--demo"], None), (["--demo", "06b"], "06b")])
def test_make_demo_starts_from_a_fresh_demo_database(monkeypatch, tmp_path, argv, phase):
    demo_db = tmp_path / "demo.sqlite3"
    demo_db.write_text("last run")
    (tmp_path / "demo.sqlite3-journal").write_text("last run")
    monkeypatch.setattr(dev, "DEMO_DB", demo_db)
    monkeypatch.setattr(dev, "port_in_use", lambda port: False)
    calls = []
    monkeypatch.setattr(dev, "run", lambda servers, **options: calls.append(servers) or 0)
    assert dev.main(argv) == 0
    assert not demo_db.exists()
    assert not (tmp_path / "demo.sqlite3-journal").exists()
    [servers] = calls
    assert servers[2].argv[3:] == (["--to", phase] if phase else [])


def test_make_demo_leaves_the_demo_database_while_a_port_is_taken(monkeypatch, tmp_path):
    demo_db = tmp_path / "demo.sqlite3"
    demo_db.write_text("in use")
    monkeypatch.setattr(dev, "DEMO_DB", demo_db)
    monkeypatch.setattr(dev, "port_in_use", lambda port: port == 8000)
    monkeypatch.setattr(dev, "run", lambda servers, **options: 1)
    assert dev.main(["--demo"]) == 1
    assert demo_db.exists()


def _make_facilitator(db_path: Path, **options) -> subprocess.Popen:
    return subprocess.Popen(  # noqa: S603
        ["make", "-s", "facilitator", "ENV=dev"],  # noqa: S607
        cwd=DEV_PATH.parent.parent,
        env={**os.environ, "DJANGO_DB_PATH": str(db_path)},
        **options,
    )


def test_a_dev_facilitator_needs_a_terminal(tmp_path):
    db_path = tmp_path / "db.sqlite3"
    process = _make_facilitator(
        db_path, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT
    )
    output = process.communicate(timeout=DEADLINE_SECONDS)[0].decode()
    assert process.returncode != 0
    assert "needs a terminal" in output
    assert not db_path.exists()


def test_a_dev_facilitator_is_added_to_the_development_database(tmp_path):
    db_path = tmp_path / "db.sqlite3"
    controller, terminal = pty.openpty()

    def take_the_terminal() -> None:
        os.setsid()
        fcntl.ioctl(0, termios.TIOCSCTTY, 0)

    process = _make_facilitator(
        db_path,
        stdin=terminal,
        stdout=terminal,
        stderr=terminal,
        preexec_fn=take_the_terminal,
    )
    os.close(terminal)
    answers = [
        ("Username", "dev-editor"),
        ("Email address", ""),
        ("Password:", "a long dev passphrase"),
        ("Password (again)", "a long dev passphrase"),
    ]
    seen = ""
    deadline = time.monotonic() + DEADLINE_SECONDS * 2
    while time.monotonic() < deadline and process.poll() is None:
        try:
            seen += os.read(controller, 1024).decode(errors="replace")
        except OSError:
            break
        if answers and answers[0][0] in seen.rsplit("\n", 1)[-1]:
            os.write(controller, (answers.pop(0)[1] + "\n").encode())
    process.wait(timeout=DEADLINE_SECONDS)
    os.close(controller)
    assert process.returncode == 0, seen
    with sqlite3.connect(db_path) as db:
        rows = db.execute("SELECT is_superuser FROM auth_user WHERE username = 'dev-editor'")
        assert rows.fetchall() == [(1,)]
