#!/usr/bin/env bash
# Runs the whole site on this laptop: the API on :8000, the model service on :8001 and the web app on :5173.
# Every line of output starts with the name of the service it came from. Ctrl+C stops all three. If one of them stops
# on its own, dev.sh says which and the others keep running: the site is meant to work without the model service.
#
# Before starting, it gets the database ready and installs the web app's packages if they're missing (uv installs the
# Python ones by itself). RECOGNIZER=stub ./dev.sh runs the model service's stand-in instead of the real model.

set -uo pipefail
cd "$(dirname "$0")"
set -m # each service runs as its own job, in its own process group, so stopping it stops everything it started

for tool in uv npm; do
  command -v "$tool" >/dev/null || { echo "dev.sh: $tool isn't installed" >&2; exit 1; }
done

for port in 8000 8001 5173; do
  if (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null; then
    echo "dev.sh: port $port is already in use. Stop whatever runs there first." >&2
    exit 1
  fi
done

echo "Getting the database ready..."
(cd backend && uv run python manage.py migrate --no-input >/dev/null && uv run python manage.py seed_catalog) || exit 1
[[ -d web/node_modules ]] || (cd web && npm install) || exit 1

# The real model needs torch, which the model service installs as an optional extra.
recognizer=${RECOGNIZER:-$(sed -n 's/^RECOGNIZER=//p' model_service/.env 2>/dev/null)}
model_extra=()
[[ $recognizer == bilstm ]] && model_extra=(--extra model)

started=()
declare -A name_of
start() { # name, folder, command...
  local name=$1 dir=$2
  shift 2
  (cd "$dir" && "$@" 2>&1 | sed -u "s/^/[$name] /") &
  started+=($!)
  name_of[$!]=$name
}

stopping=0
stop() {
  [[ $stopping == 1 ]] && return
  stopping=1
  echo "Stopping..."
  for job in "${started[@]}"; do kill -TERM -- "-$job" 2>/dev/null; done
  wait 2>/dev/null
}
trap 'stop; exit 130' INT
trap 'stop; exit 143' TERM
trap stop EXIT

start api backend uv run python manage.py runserver 8000
start model model_service uv run "${model_extra[@]}" uvicorn app.main:app --port 8001 --reload
start web web npm run dev -- --port 5173 --strictPort

echo "Ishaara is starting: open http://localhost:5173 (Ctrl+C stops everything)"
while true; do
  wait -n -p finished # returns each time one of them stops, with its job in $finished
  code=$?
  [[ -z ${finished:-} ]] && break # nothing left running
  echo "dev.sh: the ${name_of[$finished]} service stopped (exit $code). The rest keep running; Ctrl+C stops them." >&2
  unset finished
done
