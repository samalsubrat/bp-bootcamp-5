# Handover: academy game (Week 5 release, P5)

Owner: `learner-01` (`p5-team-a`) · Release: `p5-candidate` at source commit `a595fd4` · 2026-11-29

**Where things are:** `project/` is the working source (the integrated Week 5 package plus the P5
changes). `release/source` is the same tree under Git (commit `a595fd4`); `diff -r` shows them identical.
`release/configuration` is the GitOps configuration repository. Evidence is in `evidence/`, and
[evidence-index.md](evidence-index.md) maps every acceptance item to its logs.

**Prerequisites:** .NET SDK 10 (pin 10.0.401), Python 3 (standard library only), Node.js (pin 22.23.2),
Git, and Podman 5+ with a running machine (`podman machine start`). For browser tests, run
`npm ci && npx playwright install chromium` once in `$W5_PACKAGE/browser`. On Windows use Git Bash. If
`python3` is the Store stub, run `python3() { python "$@"; }` once per terminal.

In every terminal, from the course repository root (`SENG-2026`):

```bash
export W5_PACKAGE="$PWD/w05-dotnet-application-development/assets/integrated-release"
export W5_ATTEMPT="F:/Codes/bp-bootcamp-p5"
```

## 1. Purpose and controls

A single-player treasure hunt on a 3×3 board: start (0,0), wall (1,1), treasure `t1` (10 points) at
(2,0), exit (2,2), six moves. You win by reaching the exit holding the treasure (East, East, South, South
gives score 10) and lose when the moves run out. The browser only **requests** actions. The .NET API
applies the C# rules and stores the outcome in SQLite.

| Control | What it does |
|---|---|
| **New game** | `POST /api/sessions`: a **new** session ID. Older sessions stay stored. |
| **Session ID + Load session** | `GET /api/sessions/{id}`: shows the stored state. An unknown ID shows `NOT_FOUND`, the request ID and "Choose New game". |
| **North / West / East / South** | `POST /api/sessions/{id}/actions`. Rejected moves show `CODE: message (request …)`, and the display keeps the last confirmed state. **P5:** disabled once the game is won or lost. |
| **Completed-game message** (P5) | "You won with score 10! …" or "Out of moves: you lost …", plus "choose New game to play again" (`role="status"`). |
| **Address bar `#session=<id>`** (P5) | Always shows the current session. Reloading the page, or opening the link elsewhere, resumes it from the server. A malformed or unknown link is cleared, with guidance. |
| **Hint** | `POST /api/sessions/{id}/hint`: advice only. It never moves the player. |
| **Fail next save** | Sends `X-Training-Failure: after-write` once (only when the API runs with `TRAINING_FAILURES=1`). Produces `500 SAVE_FAILED` with the state unchanged. |

## 2. Architecture

```
 Browser (Api/wwwroot: index.html, app.js, client.js)
   │  keeps ONLY the session ID (input box + #session=<id>); renders confirmed envelopes
   │  HTTP JSON, X-Request-Id
   ▼
 ASP.NET Core API (Api/)  ── lab headers / request ID ─ action telemetry ─ error mapping ─ request gate
   │   Routes.cs: parse body → load stored session → IGameRules → save → envelope or error
   ├──► C# rules (Rules/Rules.cs, unchanged Week 4 library; fixtures F01–F11)
   ├──► ISessionStore = SqliteStore (EF Core, one transaction per save)
   │       └──► SQLite GAME_DB  (serve: <workspace>/data/game.db · release: volume academy-w5-rel-4826daef-data at /data)
   │            schema only via explicit `Api.dll --migrate` (InitialSessions)
   ├──► HintClient ──HTTP──► hint server (hint-server/server.mjs, simulated model: success|validation|timeout)
   │       sends the STORED board+state only; client-supplied state is ignored
   └──► structured JSON logs (api.log) + game.action spans ──► collector.py ──► Loki ──► Grafana "Academy Loki"
```

## 3. API examples (from an actual run; [12-api-walkthrough.txt](evidence/console/12-api-walkthrough.txt))

Every response carries `X-Request-Id` (your safe incoming value, or a generated `req-…`), `X-Lab-Release`
and `X-Lab-Environment`. Errors are always `{ "code", "message", "requestId" }`.

```bash
curl -si -H 'Content-Type: application/json' -H 'X-Request-Id: p5-demo-01-create' -d '{"boardId":"reference"}' http://127.0.0.1:5055/api/sessions
# HTTP/1.1 201 Created · Location: /api/sessions/55e5e3dd7f744176938b25b55e33cf18
# {"sessionId":"55e5e3dd…","boardId":"reference","state":{"position":{"x":0,"y":0},"movesRemaining":6,"score":0,"collected":[],"status":"playing"},"id":"55e5e3dd…"}

curl -si -H 'Content-Type: application/json' -d '{"type":"move","direction":"east"}' http://127.0.0.1:5055/api/sessions/55e5e3dd7f744176938b25b55e33cf18/actions
# HTTP/1.1 200 OK · {"…","state":{"position":{"x":1,"y":0},"movesRemaining":5,"score":0,"collected":[],"status":"playing"}}

curl -si http://127.0.0.1:5055/api/sessions/55e5e3dd7f744176938b25b55e33cf18
# HTTP/1.1 200 OK · the same envelope (independent read of stored state)

curl -si -H 'Content-Type: application/json' -H 'X-Request-Id: p5-demo-04-wall' -d '{"type":"move","direction":"south"}' http://127.0.0.1:5055/api/sessions/55e5e3dd7f744176938b25b55e33cf18/actions
# HTTP/1.1 409 Conflict · {"code":"ILLEGAL_ACTION","message":"Move rejected; confirmed state is unchanged.","requestId":"p5-demo-04-wall"}

curl -si -H 'Content-Type: application/json' -d '{' http://127.0.0.1:5055/api/sessions/55e5e3dd7f744176938b25b55e33cf18/actions
# HTTP/1.1 400 Bad Request · {"code":"INVALID_REQUEST", …}

# after East, South, South (won, score 10):
curl -si -H 'Content-Type: application/json' -H 'X-Request-Id: p5-demo-11-after-win' -d '{"type":"move","direction":"west"}' http://127.0.0.1:5055/api/sessions/55e5e3dd7f744176938b25b55e33cf18/actions
# HTTP/1.1 409 Conflict · {"code":"GAME_COMPLETE","message":"Move rejected; confirmed state is unchanged.","requestId":"p5-demo-11-after-win"}

curl -si -H 'Content-Type: application/json' -d '{}' http://127.0.0.1:5055/api/sessions/<id at (1,0)>/hint
# HTTP/1.1 200 OK · {"hint":{"action":{"type":"move","direction":"east"},"explanation":"Simulated model: east moves you closer to the treasure."},"source":"model","requestId":"req-…"}
# hint process down → 503 {"code":"HINT_UNAVAILABLE","message":"The hint service is unavailable; game state is unchanged.", …}
```

To replay all of this against a running serve: `bash scripts/api-walkthrough.sh http://127.0.0.1:5055 p5-demo`
(exit 0 = every expected status was returned, and every GET after a rejection was unchanged).

## 4. Startup and tests (exact commands and exits)

`test`, `rehearse` and `telemetry` refuse a non-empty workspace: **use a new path each time** (for example
add a date suffix). `serve` reuses its workspace on purpose.

| Purpose | Command | Expected |
|---|---|---|
| HTTP integration tests (supplied + P5 block) | `python3 "$W5_PACKAGE/run.py" test --source "$W5_ATTEMPT/project" --workspace "$W5_ATTEMPT/<new>"` | `PASS run.py test`, exit 0 (about 1–2 min) |
| Full rehearsal (tests + hint + Chromium + API restart) | `python3 "$W5_PACKAGE/run.py" rehearse --source "$W5_ATTEMPT/project" --workspace "$W5_ATTEMPT/<new>" --hint-mode success` | `PASS rehearsal, hint mode success`, exit 0 |
| Play in a browser | `python3 "$W5_PACKAGE/run.py" serve --source "$W5_ATTEMPT/project" --workspace "$W5_ATTEMPT/project-retained" --hint-mode success` | `Serving.` Open `http://127.0.0.1:5055/`. Stop with Ctrl+C. Use `--port N` if 5055 is busy |
| P5 completed-game test (serve running; from `project/`) | `W5_BROWSER_DIR="$W5_PACKAGE/browser" node browser-tests/completed-game.mjs http://127.0.0.1:5055` | `PASS completed-game browser test`, exit 0 |
| P5 reload test | `W5_BROWSER_DIR="$W5_PACKAGE/browser" node browser-tests/reload-session.mjs http://127.0.0.1:5055` | `PASS reload-session browser test`, exit 0 |
| Resume one ID after a restart | `… reload-session.mjs http://127.0.0.1:5055 --resume <sessionId>` | `PASS reload-session resume check`, exit 0 |
| Fixture parity (rules only) | `dotnet test "$W5_ATTEMPT/project/Rules.Tests"` (writes `bin/`/`obj/` into the project; run it on a copy to keep the tree clean) | `Passed! - Failed: 0, Passed: 14`, exit 0 ([29-rules-fixture-parity.txt](evidence/console/29-rules-fixture-parity.txt)) |

The browser tests print one `ok`/`FAIL` line per observable fact. Exit 2 means `W5_BROWSER_DIR` or the URL is missing.

## 5. Simulated hint modes and limitations

| Mode | Simulated model behaviour | Response `source` | Notes |
|---|---|---|---|
| `success` | Suggests a permitted direction towards the treasure, then the exit | `model` | Validated: shape, permitted direction, explanation of 1–160 characters |
| `validation` | Answers with the impossible direction `up` | `fallback` | Fallback = first permitted direction in N, E, S, W order, or `null` |
| `timeout` | Answers after the 400 ms deadline | `fallback` | Same fallback rule |
| (hint process stopped) | – | – | API returns `503 HINT_UNAVAILABLE`. This is not a timeout. |

There is no live model, provider or key. The API loads the **stored** session and forwards only that
board and state, so a forged state in the request body is ignored (proven in every rehearsal). Advice
never applies an action. A completed game returns `hint: null`. Limitations: the fallback ordering can
suggest a poor move (at (2,1) holding the treasure it advises north, not south to the exit). The
success-mode heuristic is greedy, not a planner.

## 6. Identities (final release)

| Identity | Value |
|---|---|
| Source commit (candidate) | `a595fd4745d47eee234448345c5adeb40c2061e8` (`release/source`) |
| Candidate image tag | `localhost/academy-w5-api:p5-candidate-a595fd4745d4` |
| Candidate image ID (pipeline = runtime) | `6c9409b06ea18790c2c9e3d22f559321b61805396dd194e7c6bde48cc348fe81` (OCI revision label = source commit) |
| Configuration commit (final) | `e46dfab29e229fccab74530e5fc4f975f712bd08` (`release/configuration`) |
| Known-good source / image / ID | `6d000829afe2…` / `localhost/academy-w5-api:known-good-6d000829afe2` / `62c2cabbf4f8abdb3264961e098138246400c47e7cd737884a80f57589343e8b` |
| Migration init image | `localhost/academy-w5-api:known-good-6d000829afe2` (pinned at the first selection; never changed) |
| Hint image | `localhost/academy-w5-hint:known-good` |
| Health / header | `GET /health` → `Healthy`, `X-Lab-Release: p5-candidate` |
| Records | `release/pipeline-<commit>/result.json`, `release/deployments/deployment-00N.json`, `release/checks/check-00N.json` |

## 7. Retained directory and reset semantics

| Where | Database | Survives |
|---|---|---|
| `run.py serve --workspace W` | `W/data/game.db` (+ `-wal`, `-shm`) | Ctrl+C and the **same** serve command again ("Reusing retained database") |
| `release.py sync` (local) | Podman volume `academy-w5-rel-4826daef-data` mounted at `/data` | Every sync, image change, restore and `release.py stop` |
| `run.py test/rehearse/telemetry` | `W/data/game.db` in a new workspace | Kept as evidence; never reused |

**Reset = New game.** That creates a new session and leaves every other session loadable. **Never delete
the database (or the volume) to reset**: that destroys every player's sessions, and old IDs become
`404 NOT_FOUND`. A different workspace path means a different, empty database. That is the usual reason
for "a fresh session after restart".

## 8. Migration assumptions

* The schema is the single migration `20261010222958_InitialSessions` (table `Sessions`: `SessionId` key, `BoardId`, `StateJson`). P5 changed **no** schema.
* The schema is applied **only** by the explicit step `dotnet Api.dll --migrate` (`STORE=sqlite GAME_DB=…`). `run.py` runs it before every start, and the release runs it as the init container. The API itself never calls `EnsureCreated`.
* A first run prints `Applied migrations: …`; later runs print `No pending migrations. Applied: …`.
* Without the schema, `/health` returns `503 Unhealthy: Sessions table unavailable (apply --migrate)`.
* **An image restore does not roll back data or schema.** The volume is kept, and the migration image is pinned to known-good. A future schema change would need a backward-compatible migration before its image could be restored safely.

## 9. Restore commands

```bash
export W5_GOOD='localhost/academy-w5-api:known-good-6d000829afe2'
python3 "$W5_PACKAGE/release.py" select --workspace "$W5_ATTEMPT/release" --image "$W5_GOOD"   # config commit selecting known-good
python3 "$W5_PACKAGE/release.py" sync   --workspace "$W5_ATTEMPT/release"                     # Recreate; same volume; runs check
python3 "$W5_PACKAGE/release.py" check  --workspace "$W5_ATTEMPT/release"                     # retained session + new session + hint
```

`select` accepts only an image with a passing `result.json` in this workspace. Copy the exact value and
never hand-write a success record. To return to the candidate, select
`localhost/academy-w5-api:p5-candidate-a595fd4745d4` and sync. `release.py stop` stops the local runtime
and keeps the volume. To start the final release again: `release.py sync --workspace "$W5_ATTEMPT/release"`
(the configuration already selects the candidate).

## 10. Request-ID diagnosis (browser error → api.log → Grafana)

1. **Browser:** the error box ends with `(request req-…)`. Copy that ID. API clients get it in the
   `X-Request-Id` header and in the body's `requestId`.
2. **Response and state:** `GET /api/sessions/<id>`. It should equal the last confirmed state, which
   proves the failed request changed nothing.
3. **.NET log:** `grep req-… <workspace>/api.log`. Expect `Game action req-… completed <status> <outcome> <traceId>`.
   For `SAVE_FAILED` there is also an `Academy.Api.Errors` warning; for a hint outage, a `HintClient` warning.
4. **Spans:** `grep req-… <workspace>/action-spans.jsonl` (telemetry runs only): status, outcome, traceId, duration.
5. **Grafana:** `run.py telemetry` prints the dashboard URL
   `…/d/academy-w5-hints?var-request_id=<id>&from=now-15m&to=now` ("Hint request evidence", data source
   "Academy Loki", query `{job="academy-w5-actions"} |= "<id>"`). If it is empty, check the ID, the 15-minute
   range and `collector.log`.

Worked example: `req-35ff5c642368` (browser *Fail next save*) and `req-a76dcc0d4440` (scripted). Both are
`500 SAVE_FAILED`, state unchanged at (1,0). See [evidence-index.md §5](evidence-index.md#5-failed-action-correlation-net-log-and-grafana).

## 11. Limitations and follow-up owners

| Limitation | Follow-up | Owner |
|---|---|---|
| Deployed by labelled LOCAL RECONCILE (Podman), not classroom Argo CD | Repeat `select`/`sync`/`check` with `W5_GITOPS_REMOTE`, `W5_ARGOCD_APP`, `W5_SERVICE_URL` once provided | learner-01 + facilitator |
| Review was simulated (no second learner) | A real peer review of `evidence/owned-change.patch` | learner-01 + peer from another team |
| Handover not yet replayed by a peer | Peer follows §4, §7 and §9 cold; record where they got stuck and fix this file | learner-01 |
| Reference game only; no alternative-game adapter | Own P4 game stays a separate artefact | facilitator (adapter availability) |
| `#session=` link works as a bearer link (no authentication; out of scope) | Do not share links outside the classroom | learner-01 |
| Fallback hint ordering can be unhelpful | Possible later improvement in the hint server (supplied code) | facilitator |
| Tool versions newer than the course pins (Node 26, Podman 6, SDK 10.0.404) | Re-run `run.py rehearse` on the pinned versions | learner-01 |

Excluded on purpose: credentials, kubeconfig, private environment records. None are used or needed.
