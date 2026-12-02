#!/usr/bin/env bash
# Stops and removes the Treasure Delve pod. The data volume (sessions + leaderboard) is kept unless --reset.
#   bash project/deploy/podman-down.sh [--reset]
set -euo pipefail

NAME="treasure-delve"
podman pod rm -f "$NAME" > /dev/null 2>&1 || true
echo "Pod $NAME removed."

if [ "${1:-}" = "--reset" ]; then
  podman volume rm -f "$NAME-data" > /dev/null
  echo "Volume $NAME-data deleted: sessions and leaderboard are gone."
else
  echo "Volume $NAME-data kept (sessions and leaderboard survive). Use --reset to delete it."
fi
