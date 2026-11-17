#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [ ! -f .env ]; then
  umask 077
  password=$(node -e "console.log(require('crypto').randomBytes(24).toString('hex'))")
  printf 'DATABASE_URL=postgresql://omni:%s@localhost:5432/omni\nAPP_ORIGIN=http://localhost:5173\nNODE_ENV=development\n' "$password" > .env
fi
set -a
source .env
set +a
if ! docker container inspect omni-control-db >/dev/null 2>&1; then
  password=$(node -e 'console.log(new URL(process.env.DATABASE_URL).password)')
  export POSTGRES_PASSWORD="$password"
  docker run -d --name omni-control-db -p 127.0.0.1:5432:5432 -e POSTGRES_USER=omni -e POSTGRES_DB=omni -e POSTGRES_PASSWORD -v omni-control-data:/var/lib/postgresql/data postgres:17-alpine >/dev/null
else
  docker start omni-control-db >/dev/null
fi
for attempt in {1..30}; do
 if docker exec omni-control-db pg_isready -U omni -d omni >/dev/null; then exit 0; fi
 sleep 1
done
exit 1
