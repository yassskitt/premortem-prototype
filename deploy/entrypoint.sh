#!/bin/sh
# Bring the schema up to date, then serve. One gunicorn process with threads: SQLite handles
# writers from several processes poorly.
set -e
python manage.py migrate --noinput
exec gunicorn config.wsgi:application \
  --bind 0.0.0.0:8000 \
  --workers 1 \
  --threads 4 \
  --access-logfile - \
  --worker-tmp-dir /tmp
