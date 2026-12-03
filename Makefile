# One command for "is this change good?". CI, the Claude Stop hook, and humans all run `make check`.
VENV := backend/.venv
BIN  := $(VENV)/bin
export DJANGO_DEBUG := 1

.PHONY: install lint typecheck test check dev-backend dev-frontend

install:
	python3 -m venv $(VENV)
	$(BIN)/pip install -q -r backend/requirements-dev.txt
	npm --prefix frontend ci --no-audit --no-fund

lint:
	cd backend && .venv/bin/ruff check . && .venv/bin/ruff format --check .

typecheck:
	npm --prefix frontend run typecheck

test:
	cd backend && .venv/bin/python manage.py makemigrations --check --dry-run
	cd backend && .venv/bin/pytest
	npm --prefix frontend test

check: lint typecheck test

dev-backend:
	cd backend && .venv/bin/python manage.py migrate && .venv/bin/python manage.py runserver

dev-frontend:
	npm --prefix frontend run dev
