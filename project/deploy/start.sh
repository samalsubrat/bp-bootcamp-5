#!/bin/sh
# Container entrypoint for the single-image cloud deployment (see project/Dockerfile).
set -e

# 1. Schema first, exactly like the init container in the Podman pod.
dotnet /app/Api.dll --migrate

# 2. Hint server in the background; the API reports HINT_UNAVAILABLE (503) if it ever stops,
#    and the game itself keeps working.
node /hint/server.mjs &

# 3. The API in the foreground, on the port the host assigns (PORT), so the platform sees it exit.
export ASPNETCORE_URLS="http://0.0.0.0:${PORT:-8080}"
exec dotnet /app/Api.dll
