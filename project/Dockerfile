# Treasure Delve: single-container image for cloud hosts (Railway, Render, Fly.io, Azure, any Docker host).
# Builds from source, so the host only needs this repo: set the service's root directory to `project/`.
#
# One container runs everything the local Podman pod runs as three:
#   1. migrations   dotnet Api.dll --migrate   (schema on the /data volume)
#   2. hint server  node server.mjs on 127.0.0.1:5056 (background)
#   3. API + page   on $PORT (the host's assigned port; 8080 when unset)
#   +  loki-bridge  only when LOKI_URL is set: game telemetry -> Grafana Cloud Loki
# Mount a persistent volume at /data so sessions and the leaderboard survive deploys.
# (Containerfile next to this file is the course's two-container release image; it is unchanged.)

FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY global.json ./
COPY Rules/Rules.csproj Rules/
COPY Api/Api.csproj Api/
RUN dotnet restore Api/Api.csproj
COPY Rules/ Rules/
COPY Api/ Api/
RUN dotnet publish Api/Api.csproj -c Release -o /out --no-restore

# Node binary for the hint server (glibc build, runs on the Ubuntu-based ASP.NET image).
FROM docker.io/library/node:22-bookworm-slim AS node

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=build /out ./
COPY hint-server/server.mjs hint-server/treasure-rules.mjs /hint/
COPY deploy/loki-bridge.mjs /bridge/
COPY deploy/start.sh /start.sh

ENV STORE=sqlite \
    GAME_DB=/data/game.db \
    HINT_URL=http://127.0.0.1:5056 \
    HINT_PORT=5056 \
    HINT_MODE=success \
    LAB_ENV=cloud

USER root
RUN chmod +x /start.sh && mkdir -p /data && chown $APP_UID:$APP_UID /data
USER $APP_UID
EXPOSE 8080
ENTRYPOINT ["/start.sh"]
