# One command for an auto-reloading local app

## Summary

- `make dev` on the host starts the whole app for development: the API and the React frontend together, in one terminal, at http://localhost:5173.
- Saving a Python file restarts the API on its own; saving a React component updates the open page, usually without a reload. No rebuild, no redeploy, no commit.
- Ctrl-C stops both. If either half crashes, the other stops too, so nothing is left half-running.
- Staging and production don't change: they still build only committed work. Phones and Claude's sandbox are not part of this loop; extra browser windows stand in for phones and the shared screen.

## Goal

A developer runs one command on the host and sees every saved change to the backend or frontend in their browser within a few seconds.

## Strategy (engineering choices)

- **Reuse the reloaders the stack already has.** Django's `runserver` restarts its server process when a Python file changes; Vite's dev server hot-swaps React modules (Fast Refresh). Both already run from `make dev-backend` and `make dev-frontend`. The gap is two terminals, and orphans when one dies.
- **A small supervisor, `scripts/dev.py`**, standard library only, linted by `make lint` like `scripts/smoke.py`. `make dev` runs it with `python3` (not the venv's Python, so a missing venv can be reported), inheriting `DJANGO_DEBUG=1` from the Makefile. It:
  - checks that `backend/.venv/bin/python` and `frontend/node_modules/.bin/vite` exist (files, not folders: the container's volume mounts can leave empty folders on the host);
  - checks ports 8000 and 5173 by connecting on both 127.0.0.1 and ::1;
  - runs `manage.py migrate` once, then `runserver` and `npm --prefix frontend run dev`, each in its own process group, with `PYTHONUNBUFFERED=1` for the Python children and stdin an open pipe that is never written to (a child in a background group that reads the terminal is stopped by SIGTTIN; Vite reads the terminal for its shortcuts and quits when stdin ends);
  - prefixes every output line with `api |` or `web |`;
  - on Ctrl-C, SIGTERM or a child exiting, sends SIGTERM to both process groups, then SIGKILL to any still alive after 5 seconds.
  Process groups, not just the two child PIDs, because `npm` runs Vite through a shell, Vite has helper processes, and a crashed `runserver` reloader would leave its server child behind.
- **Command, ports and the migrate step are parameters of `dev.py`'s main function**, with the real ones as defaults, so tests can run fakes on spare ports.
- **Vite gets `strictPort: true`**, so a busy 5173 is an error, not a silent move to 5174 that makes the printed address wrong.
- `dev-backend` and `dev-frontend` stay, for anyone who wants one half.
- Rejected: a Podman dev environment (slower reloads, no Fast Refresh, a second image to keep in step), and redeploying staging on each commit (minutes per change, and it would blur staging's "committed work only" rule).

## Acceptance criteria

- [ ] `make dev` applies pending migrations, then serves the API on 127.0.0.1:8000 and Vite on localhost:5173. *Order and wiring proven by `test_setup_runs_to_completion_before_the_servers_start` and `test_the_real_commands_migrate_then_run_both_servers_unbuffered`; the real servers coming up needs the manual run on the host.*
- [x] Every output line from either process appears prefixed `api |` or `web |`, as it is printed (not buffered until exit).
- [x] When either child exits on its own, the supervisor stops the other, names which one exited, and exits with status 1.
- [x] On SIGINT or SIGTERM it stops both process groups, including `runserver`'s server child and Vite's, and exits with 130 (SIGINT) or 143 (SIGTERM).
- [x] A process group that ignores SIGTERM is killed with SIGKILL after 5 seconds.
- [x] If 8000 or 5173 is in use, it starts nothing and exits 1 with a message naming the port.
- [x] If `backend/.venv/bin/python` or `frontend/node_modules/.bin/vite` is missing, it starts nothing and exits 1 saying to run `make install` on the host.
- [ ] Editing a Python file under `backend/` restarts the API without restarting `make dev`. *Manual, on the host.*
- [ ] Editing a component-only `.tsx` file (e.g. `Phone.tsx`) updates the open page without a full reload. *Manual, on the host.*
- [x] README's quick start names `make dev` and how to add a facilitator in development (`make facilitator ENV=dev`).
- [x] `make facilitator ENV=dev` applies pending migrations, then adds a facilitator to the development database, asking for a username and password; without a terminal it refuses and adds nothing.

## Edge cases

- **Port taken** (an old `runserver`, another project): refuse before starting either half. Staging (8081) and production (8080) don't collide.
- **Installed only in the container**: the volumes' empty mount folders on the host fail the file checks, so the person gets the `make install` message.
- **A migration added mid-session**: `runserver` reloads and warns about unapplied migrations; restart `make dev` to apply them. Not applied automatically, because a half-written migration would be applied on save.
- **Syntax error in a Python file**: in apps, models, views and URLs, `runserver` keeps waiting for the next save. In `config/settings.py` (or anything it imports), `runserver` exits, so `make dev` stops both halves; fix the file and start it again.
- **Files that aren't component-only** (`Correction.tsx`, `Masthead.tsx`, `main.tsx`): Vite does a full page reload instead of a hot swap. Expected.
- **While the API restarts**, Vite's proxy answers 502, polling screens retry, and Vite logs a proxy error under `web |`. Expected noise, not filtered.
- **Edits made by Claude in its container** land in the same host folder. Django polls file times, so it sees them; Vite relies on file events, which is checked by hand (below).
- **Permissions and CSRF**: unchanged. Same origin through Vite's `/api` proxy; no `csrf_exempt`; nothing published beyond localhost.

## Out of scope

- **Phones on the dev app through a tunnel**: decided against; laptop browser windows (separate profiles for separate sessions) cover the phone and shared-screen views.
- **Running `make dev` inside Claude's container**: decided against; the sandbox keeps publishing no ports.
- **Auto-reloading staging or production**: they keep building only committed work; that rule is part of the deploy pipeline's guarantees.
- **Automatic migrations on change**: see edge cases.
- **Browser refresh on backend changes**: the console's press-day page, the phone and the shared screen already poll the API, so their next poll reaches the restarted server. The sign-in page and the press-day list don't poll; reload them by hand.
- **Colour in the prefixed output**: both tools drop colour when piped. Cosmetic.

## Test plan

- **Backend tests** (`backend/config/test_dev.py`). Pure functions are loaded the way `test_deploy.py` loads `smoke.py`. Supervisor behaviour runs `dev.py` in a subprocess with short Python commands standing in for `runserver` and Vite, on ports the test picks:
  - output prefixing, line by line;
  - one child exiting stops the other, and the supervisor exits 1;
  - SIGTERM to the supervisor stops a fake child and that child's own child, and the supervisor exits 143. Death is detected by EOF on a pipe the grandchild holds open, polled with a deadline, because killed processes in the container stay as zombies (its PID 1 doesn't reap them);
  - a child ignoring SIGTERM is killed after the grace period (shortened by a parameter in the test);
  - a listening port stops startup with the port named;
  - a missing venv or Vite binary gives the `make install` message.
- **Frontend tests**: none; the only frontend change is Vite's `strictPort` setting.
- **Outside `make check`, by the person on the host**: run `make dev`; open http://localhost:5173, sign in, open a press day; edit a string a press-day API response returns and see it after the next poll; edit visible text in `Phone.tsx` with `/join/` open and see it change without a reload; have Claude edit a `.tsx` from its container and see the same; press Ctrl-C and confirm `lsof -i :8000 -i :5173` shows nothing.

## Deviations

- The spec put the commands, ports and migrate step as parameters of `dev.py`'s main function. They are parameters of `run()`, and `main()` passes the real ones; tests call `run()` with fakes.
- The README's Commands table also gets a `make dev` row, beside the quick-start line the spec asked for, because that table is the list of host commands.
- A migrate that fails stops `make dev` before either server starts, with the same "exited with status" message. The spec didn't say; starting servers on a half-migrated database would show errors that hide the real one.
- Added after approval, at the person's request: `make facilitator ENV=dev`, so the development database gets a facilitator the same way staging and production do. It migrates first, because a fresh checkout has no tables, and refuses without a terminal, as the deployed version does, because `createsuperuser` would otherwise add nothing and still succeed. The README points to it instead of the raw `createsuperuser` command.
- Added after approval, at the person's request, because signing in through `make dev` failed Django's CSRF origin check: Vite's proxy now keeps the browser's `Host` (`changeOrigin: false`). A plain string target rewrote it to `localhost:8000`, so the browser's `Origin` of `http://localhost:5173` never matched. The person asked for the dev port to be added to Django's trusted origins; keeping the `Host` fixes the same failure without a settings change and keeps development same-origin, as the Vite config already said it was.
