# Treasure Delve: architecture

![Treasure Delve architecture](architecture.svg)

Image: [architecture.svg](architecture.svg) (insert the SVG straight into slides, or export a PNG from a browser). Source: `project/`. This is the same structure as the ASCII diagram in [handover.md §2](handover.md#2-architecture), drawn out. Diagrams below are Mermaid (render on GitHub/ADO, or in VS Code with a Mermaid preview extension).

## 1. System context and runtime

```mermaid
flowchart LR
    player(["Player (browser)"])

    subgraph api["Api (.NET 10, ASP.NET Core minimal API) :8080"]
        page["Static page<br/>wwwroot: index.html, app.js,<br/>client.js, fx.js, scene3d.js, styles.css<br/>vendor/three.*.js (3D view, presentation only)"]
        routes["Routes.cs<br/>/api/sessions, /actions, /hint,<br/>/api/daily, /score, /leaderboard"]
        rules["Rules library<br/>(Academy.Rules, pure move evaluation)"]
        boards["BoardCatalog<br/>reference / daily / practice,<br/>generator + solver"]
        store["ISessionStore<br/>memory | traced | sqlite"]
        lb["ILeaderboard<br/>memory | sqlite"]
        tel["Telemetry<br/>OpenTelemetry ActivitySource<br/>+ CollectorExporter (JSON, not OTLP)"]
    end

    hint["Hint server (Node)<br/>server.mjs :5056<br/>simulated model, HINT_MODE<br/>success | validation | timeout"]
    db[("SQLite<br/>/data/game.db<br/>Sessions, Scores")]
    collector["Collector bridge<br/>local: collector.py :4319<br/>cloud: loki-bridge.mjs"]
    loki[("Loki<br/>local :3100 or Grafana Cloud")]
    grafana["Grafana :3000<br/>treasure-delve dashboard"]

    player -- "GET / (page)" --> page
    player -- "fetch JSON" --> routes
    routes --> rules
    routes --> boards
    routes --> store
    routes --> lb
    store --> db
    lb --> db
    routes -- "POST /api/hint<br/>(stored board + state only)" --> hint
    tel -- "POST /v1/action-spans<br/>(if COLLECTOR_URL set)" --> collector
    collector -- "push" --> loki
    grafana -- "query" --> loki
```

Key rules the diagram encodes:

- The API is the only authority. The browser sends intents (`move east`, a display name). Moves, scores and leaderboard rows come from the stored session, which only `Rules` can have written.
- The hint server gets the stored board and state from the API, never from the browser. It cannot change state. If it is down, the API returns `503 HINT_UNAVAILABLE` and the game keeps working.
- If the `Scores` table is missing (the release runtime, handover §8), the leaderboard answers `503 LEADERBOARD_UNAVAILABLE` and play is unaffected.
- `scene3d.js` only draws confirmed states. A tapped tile is ray-picked and still sent to the API as a move request.
- `STORE` picks the storage implementation at startup ([Registrations.cs](project/Api/Registrations.cs)). Routes depend only on the interfaces.
- Telemetry is optional. With `COLLECTOR_URL` unset, nothing is exported.

## 2. Request pipeline inside the API

```mermaid
flowchart TB
    req["HTTP request"] --> hdr["UseLabHeaders<br/>X-Lab-Release, environment"]
    hdr --> act{"POST .../actions?"}
    act -- yes --> span["game.action span + timer<br/>tags: status, outcome, traceId, durationMs<br/>structured JSON log"]
    act -- no --> err
    span --> err["UseErrorMapping<br/>SaveFailure -> 500 SAVE_FAILED"]
    err --> gate["UseRequestGate<br/>serialises requests (single host)"]
    gate --> static["UseDefaultFiles / UseStaticFiles<br/>wwwroot"]
    static --> health["/health, /healthz<br/>(sqlite mode queries Sessions)"]
    static --> handler["Route handler (Routes.cs)"]
    handler --> parse["RequestParser<br/>bad JSON -> 400 INVALID_REQUEST"]
    parse --> load["ISessionStore.LoadAsync"]
    load --> apply["IGameRules.Apply<br/>rejected -> 409 + reason"]
    apply --> save["ISessionStore.SaveAsync"]
    save --> resp["JSON envelope<br/>errors: code, message, requestId"]
```

`dotnet Api.dll --migrate` runs the same host build, applies EF Core migrations (`InitialSessions`, `AddDailyScores`) and exits. It never serves requests.

## 3. Deployment options

```mermaid
flowchart TB
    subgraph pod["Local: Podman pod 'treasure-delve' (deploy/podman-up.sh)"]
        direction TB
        init["init container<br/>Api.dll --migrate (exits)"]
        papi["treasure-delve-api :8080"]
        phint["treasure-delve-hint :5056"]
        subgraph obs["only with --grafana"]
            pcol["treasure-delve-collector :4319"]
            ploki["treasure-delve-loki :3100"]
            pgraf["treasure-delve-grafana :3000"]
        end
        init --> papi
        papi --> phint
        papi --> pcol --> ploki
        pgraf --> ploki
    end
    vol[("volume treasure-delve-data<br/>mounted at /data, retained")]
    init --- vol
    papi --- vol
    host1(["localhost:5055"]) --> papi
    host2(["localhost:3000"]) --> pgraf

    subgraph cloud["Cloud: single container (project/Dockerfile, deploy/start.sh)"]
        direction TB
        s1["1. Api.dll --migrate"]
        s2["2. node hint/server.mjs &amp; (127.0.0.1:5056)"]
        s3["3. node loki-bridge.mjs &amp;<br/>(only if LOKI_URL set)"]
        s4["4. exec Api.dll on $PORT (foreground)"]
        s1 --> s2 --> s3 --> s4
    end
    cvol[("persistent volume at /data")]
    s4 --- cvol
    gc[("Grafana Cloud Loki<br/>HTTPS + basic auth")]
    s3 --> gc
```

| | Local Podman pod | Cloud single container |
|---|---|---|
| Build | `dotnet publish` on host, then `Containerfile` | Multi-stage `Dockerfile` (SDK build, Node copied in) |
| Process model | One container per process, shared pod network | One container, `start.sh` runs all processes |
| Migrations | Init container | First step of `start.sh` |
| Telemetry | `collector.py` to local Loki + Grafana | `loki-bridge.mjs` to Grafana Cloud |
| Data | Named volume, kept by `podman-down.sh` unless `--reset` | Host's persistent volume at `/data` |

## 4. Code layout

| Project | Role |
|---|---|
| `Rules/` | Pure game rules (`Rules.EvaluateMove`) and models. No I/O |
| `Api/` | ASP.NET Core host: routes, DI, stores, leaderboard, board catalog, telemetry, static page |
| `Rules.Tests/` | Fixture parity tests (`fixtures/F01`–`F11`) for the rules |
| `Tests/` | HTTP integration tests against a real Kestrel process (run by `run.py`) |
| `browser-tests/` | Playwright acceptance tests (completed game, reload recovery, in-world errors, showcase, leaderboard outage, save-failure trace); Playwright comes from `W5_BROWSER_DIR` |
| `hint-server/` | Node hint service with its own copy of the rules (`treasure-rules.mjs`) to list permitted moves |
| `deploy/` | Podman scripts, cloud entrypoint, observability images and dashboard |
