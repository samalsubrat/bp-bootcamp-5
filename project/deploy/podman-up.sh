#!/usr/bin/env bash
# Treasure Delve: build and run the whole game in Podman (the same shape as release.py's local reconcile).
#
#   pod "treasure-delve"   one shared network namespace, host port -> 8080
#     init container       dotnet Api.dll --migrate  (applies the schema to the volume, then exits)
#     treasure-delve-hint  hint server on 5056 (simulated model, HINT_MODE=success)
#     treasure-delve-api   the .NET API + page on 8080, SQLite at /data/game.db
#   volume "treasure-delve-data"  retained: survives restarts, so the leaderboard is kept
#
# Usage:  bash project/deploy/podman-up.sh [port]        (default port 5055; HINT_MODE=... to override)
# Stop:   bash project/deploy/podman-down.sh [--reset]
set -euo pipefail

PORT="${1:-5055}"
HINT_MODE="${HINT_MODE:-success}"
NAME="treasure-delve"
VOLUME="$NAME-data"

# Git Bash on Windows rewrites arguments that look like Unix paths (it would turn "vol:/data" into a
# Windows path). Turn that off and use paths relative to the project folder instead.
export MSYS_NO_PATHCONV=1
cd "$(dirname "$0")/.."

step() { printf '\033[36m==> %s\033[0m\n' "$*"; }

# Image tag: the source commit, marked -dirty when there are uncommitted changes.
COMMIT="$(git rev-parse --short HEAD)"
if [ -n "$(git status --porcelain -- .)" ]; then COMMIT="$COMMIT-dirty"; fi
API_IMAGE="localhost/$NAME-api:$COMMIT"
HINT_IMAGE="localhost/$NAME-hint:$COMMIT"

step "podman is reachable"
podman info --format '{{.Host.Arch}}' > /dev/null

step "dotnet publish (Release)"
dotnet publish Api/Api.csproj -c Release -o publish --nologo -v quiet

step "build API image $API_IMAGE"
podman build -q -t "$API_IMAGE" --label "org.opencontainers.image.revision=$COMMIT" -f Containerfile . > /dev/null
step "build hint image $HINT_IMAGE"
podman build -q -t "$HINT_IMAGE" hint-server > /dev/null

# Recreate the pod (containers are disposable); the data volume is never removed here.
podman pod rm -f "$NAME" > /dev/null 2>&1 || true
if ! podman volume exists "$VOLUME"; then
  step "create volume $VOLUME"
  podman volume create "$VOLUME" > /dev/null
fi

step "create pod $NAME (127.0.0.1:$PORT -> 8080)"
podman pod create --name "$NAME" -p "$PORT:8080" > /dev/null

step "init container: apply migrations"
podman run --rm --pod "$NAME" -v "$VOLUME:/data" "$API_IMAGE" --migrate

step "start hint server"
podman run -d --pod "$NAME" --name "$NAME-hint" -e "HINT_MODE=$HINT_MODE" -e HINT_PORT=5056 "$HINT_IMAGE" > /dev/null

step "start API"
podman run -d --pod "$NAME" --name "$NAME-api" -v "$VOLUME:/data" \
  -e HINT_URL=http://127.0.0.1:5056 -e LAB_ENV=podman-demo "$API_IMAGE" > /dev/null

step "waiting for /healthz"
URL="http://127.0.0.1:$PORT"
for _ in $(seq 1 30); do
  if curl -fs "$URL/healthz" > /dev/null; then
    podman ps --pod --filter "pod=$NAME" --format 'table {{.Names}}\t{{.Status}}\t{{.Image}}'
    printf '\n\033[32mTreasure Delve is running at %s\033[0m\n' "$URL"
    echo "Logs: podman logs -f $NAME-api    Stop: bash project/deploy/podman-down.sh"
    exit 0
  fi
  sleep 1
done

podman logs --tail 30 "$NAME-api"
echo "API did not become healthy" >&2
exit 1
