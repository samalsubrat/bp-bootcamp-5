#!/usr/bin/env bash
# Treasure Delve: build and run the whole game in Podman (the same shape as release.py's local reconcile).
#
#   pod "treasure-delve"   one shared network namespace, host port -> 8080
#     init container       dotnet Api.dll --migrate  (applies the schema to the volume, then exits)
#     treasure-delve-hint  hint server on 5056 (simulated model, HINT_MODE=success)
#     treasure-delve-api   the .NET API + page on 8080, SQLite at /data/game.db
#   volume "treasure-delve-data"  retained: survives restarts, so the leaderboard is kept
#
#   with --grafana, the same pod also runs the observability path:
#     API spans -> treasure-delve-collector (4319) -> treasure-delve-loki (3100) -> treasure-delve-grafana (3000)
#
# Usage:  bash project/deploy/podman-up.sh [port] [--grafana]
#           port          game port on this machine (default 5055)
#           --grafana     also run Loki + Grafana; dashboard on GRAFANA_PORT (default 3000)
#           HINT_MODE=... success | validation | timeout (default success)
# Stop:   bash project/deploy/podman-down.sh [--reset]
set -euo pipefail

PORT=5055
WITH_GRAFANA=0
for arg in "$@"; do
  case "$arg" in
    --grafana) WITH_GRAFANA=1 ;;
    ''|*[!0-9]*) echo "Unknown argument: $arg (expected a port number or --grafana)" >&2; exit 2 ;;
    *) PORT="$arg" ;;
  esac
done
GRAFANA_PORT="${GRAFANA_PORT:-3000}"
HINT_MODE="${HINT_MODE:-success}"
NAME="treasure-delve"
VOLUME="$NAME-data"

# Git Bash on Windows rewrites arguments that look like Unix paths (it would turn "vol:/data" into a
# Windows path). Turn that off and use paths relative to the project folder instead.
export MSYS_NO_PATHCONV=1
cd "$(dirname "$0")/.."

step() { printf '\033[36m==> %s\033[0m\n' "$*"; }

wait_for() { # url, what, seconds
  for _ in $(seq 1 "$3"); do
    if curl -fs "$1" > /dev/null 2>&1; then return 0; fi
    sleep 1
  done
  echo "$2 did not become ready ($1)" >&2
  return 1
}

# Image tag: the source commit, marked -dirty when there are uncommitted changes.
COMMIT="$(git rev-parse --short HEAD)"
if [ -n "$(git status --porcelain -- .)" ]; then COMMIT="$COMMIT-dirty"; fi
API_IMAGE="localhost/$NAME-api:$COMMIT"
HINT_IMAGE="localhost/$NAME-hint:$COMMIT"
COLLECTOR_IMAGE="localhost/$NAME-collector:$COMMIT"
GRAFANA_IMAGE="localhost/$NAME-grafana:$COMMIT"
LOKI_IMAGE="docker.io/grafana/loki:3.5.5"

step "podman is reachable"
podman info --format '{{.Host.Arch}}' > /dev/null

step "dotnet publish (Release)"
dotnet publish Api/Api.csproj -c Release -o publish --nologo -v quiet

step "build API image $API_IMAGE"
podman build -q -t "$API_IMAGE" --label "org.opencontainers.image.revision=$COMMIT" -f Containerfile . > /dev/null
step "build hint image $HINT_IMAGE"
podman build -q -t "$HINT_IMAGE" hint-server > /dev/null
if [ "$WITH_GRAFANA" = 1 ]; then
  step "build collector + Grafana images"
  podman build -q -t "$COLLECTOR_IMAGE" deploy/observability/collector > /dev/null
  podman build -q -t "$GRAFANA_IMAGE" deploy/observability/grafana > /dev/null
fi

# Recreate the pod (containers are disposable); the data volume is never removed here.
podman pod rm -f "$NAME" > /dev/null 2>&1 || true
if ! podman volume exists "$VOLUME"; then
  step "create volume $VOLUME"
  podman volume create "$VOLUME" > /dev/null
fi

PORTS=(-p "$PORT:8080")
if [ "$WITH_GRAFANA" = 1 ]; then PORTS+=(-p "$GRAFANA_PORT:3000"); fi
step "create pod $NAME (game 127.0.0.1:$PORT$([ "$WITH_GRAFANA" = 1 ] && echo ", Grafana 127.0.0.1:$GRAFANA_PORT"))"
podman pod create --name "$NAME" "${PORTS[@]}" > /dev/null

step "init container: apply migrations"
podman run --rm --pod "$NAME" -v "$VOLUME:/data" "$API_IMAGE" --migrate

API_ENV=(-e HINT_URL=http://127.0.0.1:5056 -e LAB_ENV=podman-demo)
if [ "$WITH_GRAFANA" = 1 ]; then
  step "start Loki, collector bridge and Grafana"
  podman run -d --pod "$NAME" --name "$NAME-loki" "$LOKI_IMAGE" -config.file=/etc/loki/local-config.yaml > /dev/null
  podman run -d --pod "$NAME" --name "$NAME-collector" "$COLLECTOR_IMAGE" > /dev/null
  podman run -d --pod "$NAME" --name "$NAME-grafana" "$GRAFANA_IMAGE" > /dev/null
  API_ENV+=(-e COLLECTOR_URL=http://127.0.0.1:4319/v1/action-spans -e LAB_SESSION="$NAME")
fi

step "start hint server"
podman run -d --pod "$NAME" --name "$NAME-hint" -e "HINT_MODE=$HINT_MODE" -e HINT_PORT=5056 "$HINT_IMAGE" > /dev/null

step "start API"
podman run -d --pod "$NAME" --name "$NAME-api" -v "$VOLUME:/data" "${API_ENV[@]}" "$API_IMAGE" > /dev/null

URL="http://127.0.0.1:$PORT"
step "waiting for the game"
if ! wait_for "$URL/healthz" "API" 30; then podman logs --tail 30 "$NAME-api"; exit 1; fi
if [ "$WITH_GRAFANA" = 1 ]; then
  # Grafana's own health check of the Loki data source: passes once Grafana is up and Loki is ready.
  step "waiting for Grafana and Loki (first start takes ~20s)"
  if ! wait_for "http://127.0.0.1:$GRAFANA_PORT/api/datasources/uid/td-loki/health" "Grafana/Loki" 120; then
    podman logs --tail 20 "$NAME-loki"; exit 1
  fi
fi

podman ps --pod --filter "pod=$NAME" --format 'table {{.Names}}\t{{.Status}}\t{{.Image}}'
printf '\n\033[32mTreasure Delve is running at %s\033[0m\n' "$URL"
if [ "$WITH_GRAFANA" = 1 ]; then
  printf '\033[32mGrafana dashboard: http://127.0.0.1:%s/d/treasure-delve\033[0m  (kiosk: add ?kiosk)\n' "$GRAFANA_PORT"
fi
echo "Logs: podman logs -f $NAME-api    Stop: bash project/deploy/podman-down.sh"
