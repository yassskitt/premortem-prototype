# One command for "is this change good?". CI, the Claude Stop hook, and humans all run `make check`.
VENV := backend/.venv
BIN  := $(VENV)/bin
export DJANGO_DEBUG := 1

.PHONY: install lint typecheck migrations backend-test frontend-test test check check-once backlog dev demo dev-backend dev-frontend claude container-install \
	pr ci-review image deploy-staging promote rollback facilitator verify-deploy tunnel tunnel-stop

install:
	@python3 -c 'import sys; sys.exit(sys.version_info[:2] < (3, 13))' \
	  || { echo "Python 3.13 or later is required (CI uses 3.13). Found: $$(python3 --version)"; exit 1; }
	python3 -m venv $(VENV)
	$(BIN)/pip install -q -r backend/requirements-dev.txt
	npm --prefix frontend ci --no-audit --no-fund

lint:
	cd backend && .venv/bin/ruff check --config pyproject.toml . ../scripts \
	  && .venv/bin/ruff format --config pyproject.toml --check . ../scripts

typecheck:
	npm --prefix frontend run typecheck

migrations:
	cd backend && .venv/bin/python manage.py makemigrations --check --dry-run

# -n spreads the suite across CPU cores (pytest-xdist). A venv made before it was a dependency
# lacks it, and pytest would only say "unrecognized arguments: -n".
backend-test:
	@$(BIN)/python -c 'import xdist' 2>/dev/null \
	  || { echo "pytest-xdist is missing: run 'make install' first."; exit 1; }
	# exec, so a SIGTERM from make (scripts/check.sh sends one on Ctrl-C) reaches pytest itself.
	cd backend && exec .venv/bin/pytest -n auto

frontend-test:
	npm --prefix frontend test

test: migrations backend-test frontend-test

# The steps don't depend on each other, so they run side by side (see scripts/check.sh).
check:
	@./scripts/check.sh lint typecheck migrations backend-test frontend-test

# make check, unless these exact files (untracked included) already passed it.
check-once:
	./.claude/hooks/check_once.sh

# Approved specs on main, in the order they'd be built, and what blocks the rest. Fetches main
# first; without network or credentials it reads the origin/main you already have.
backlog:
	-@git fetch --quiet origin main
	@python3 scripts/backlog.py

# Both dev servers in one terminal, each reloading on save. Run on the host.
dev:
	python3 scripts/dev.py

# make dev plus six scripted contributors on a fresh demo database. TO=<phase> fast-forwards to it;
# STORY=1 plays the owner's whole story in one window at /demo/.
demo:
	python3 scripts/dev.py --demo $(TO) $(if $(STORY),--story)

dev-backend:
	cd backend && .venv/bin/python manage.py migrate && .venv/bin/python manage.py runserver

dev-frontend:
	npm --prefix frontend run dev

# Claude Code in a Podman container that can only see this folder. See docs/container.md.
claude:
	./scripts/run-claude.sh

# Install dependencies into the container's volumes (separate from your host's .venv and node_modules).
container-install:
	RUN_COMMAND="make install" ./scripts/run-claude.sh

# Push the branch to a draft pull request; once Claude has run /pr, mark it ready. Run on the host.
pr:
	./scripts/open-pr.sh

# Save the CI review of this branch's pull request for Claude to fix: on the host, or in a cloud session.
ci-review:
	python3 scripts/ci_review.py

# Local deploy pipeline, run on the host (Podman). See docs/specs/deploy-pipeline.md.
image:
	./scripts/deploy.sh image

deploy-staging:
	./scripts/deploy.sh staging

promote:
	./scripts/deploy.sh promote "$(VERSION)"

rollback:
	./scripts/deploy.sh rollback "$(ENV)"

# ENV=dev adds the account to the development database that `make dev` uses.
facilitator:
ifeq ($(ENV),dev)
	@[ -t 0 ] || { echo "facilitator: adding a facilitator asks for a password, so it needs a terminal" >&2; exit 1; }
	cd backend && .venv/bin/python manage.py migrate --noinput && .venv/bin/python manage.py createsuperuser
else
	./scripts/deploy.sh facilitator "$(ENV)"
endif

verify-deploy:
	./scripts/verify-deploy.sh

# Put an environment on a public https://...trycloudflare.com address, so phones can join.
tunnel:
	./scripts/deploy.sh tunnel "$(ENV)"

tunnel-stop:
	./scripts/deploy.sh tunnel-stop "$(ENV)"
