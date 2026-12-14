# Handover: Treasure Delve (Week 5 integrated release, P5)

Owner: `learner-01` (`p5-team-a`) · Final release: `p5-delve` at source commit `97fedc6` · Updated 2026-12-10

Treasure Delve is the P5 game, built on the supplied Week 5 integration. The browser only **requests**
moves. The .NET API decides every outcome with the unchanged C# rules library, stores it in SQLite, and
traces it. Everything below was run on 2026-12-10; the evidence for each claim is in
[evidence-index.md](evidence-index.md).

**Where things are:** `project/` is the working source. At the final release it was identical to
`release/source` (commit `97fedc6`; `diff -r` showed no differences apart from build output). Since then
`project/` has gained presentation-only changes that are **not in the released image**: the 3D view,
the Neon Heist theme and the radio (§1, §11). `release/configuration` is the GitOps configuration
repository. The run workspaces are in `delve-runs/`, and the console logs and screenshots are in
`evidence/delve/`. A diagram version of §2 is in [architecture.md](architecture.md).

> In copies of this folder made without the Git data (for example, a zip), `release/source` and
> `release/configuration` are empty. The recorded release evidence (`release/pipeline-*`, `deployments/`,
> `checks/`, `evidence/delve/R01–R12`) is still complete, but §9 cannot be re-run until those two
> repositories are restored from the original folder.

## 0. Setup (once per terminal)

Prerequisites: .NET SDK 10 (course pin 10.0.401; `global.json` rolls forward), Python 3 (standard
library), Node.js 22+, Git, and Podman 5+ with a running machine (`podman machine start`). Use Git Bash
on Windows.

```bash
# Run this from the folder that holds handover.md. Use forward slashes and no trailing slash.
export W5_PACKAGE="<path to the supplied package>/integrated-release"   # the folder that contains run.py and release.py
export W5_ATTEMPT="$(pwd)"                                               # this folder (or write its path out)
ls "$W5_PACKAGE/run.py" "$W5_ATTEMPT/project/Academy.slnx"     # both must exist before you go on
(cd "$W5_PACKAGE/browser" && npm ci && npx playwright install chromium)   # once; needed by every browser test
export W5_BROWSER_DIR="$W5_PACKAGE/browser"
```

If `python3` opens the Microsoft Store or prints nothing, use `python` (or the Windows launcher `py -3`)
in every command below. If the
`ls` line fails, stop and fix the path first: every later command depends on it.

## 1. Purpose and controls

**Goal:** collect **every gem**, then step into the **portal** (exit) before your lantern oil (moves) runs
out. Gems have values of 10, 20, 30 or 50 gold. **Par** is the shortest possible winning route, found by
the server's solver; it is never sent to the browser while you play.

| Mode (top buttons) | Board ID | What it is |
|---|---|---|
| **Daily challenge** | `daily-YYYY-MM-DD` | One 9×9 dungeon per UTC day (4 gems), the same for everyone. Ranked on the leaderboard. Daily #1 = 2026-12-01 |
| **Practice: Random cave** | `practice-N` | A seeded 7×7 cave (3 gems). Endless and unranked |
| **Classic: New game** | `reference` | The original 3×3 contract board: start (0,0), wall (1,1), gem `t1` (10) at (2,0), exit (2,2), 6 moves |

Generated boards are deterministic (the same ID gives the same board on any server), so only sessions and
scores are stored. Budget = par + max(4, ⌈25 % of par⌉).

| Control | Effect |
|---|---|
| Arrow keys / WASD, swipe, tap a neighbouring tile, on-screen d-pad | `POST /api/sessions/{id}/actions`. With no game running, the first arrow key starts today's dungeon |
| **H** or *Ask the oracle* | `POST /api/sessions/{id}/hint`: an arrow on the board and a glowing button. Advice only: it never moves you |
| Rejected move | The board shakes with a bump sound, and the line says *"Solid rock blocks the way south. No oil was spent; try another way. (request …)"*. The display keeps the confirmed state |
| Win / loss | Result card: 3★ = par, 2★ = within par+2, 1★ = cleared. The completed-game message appears, and the move buttons are disabled (the server would answer `409 GAME_COMPLETE` anyway) |
| *Post score* (won daily only) | `POST /api/sessions/{id}/score {name}`. The server reads moves and score from the **stored** session, so the body cannot forge them |
| *Reveal par route* | `GET /api/sessions/{id}/solution`. Allowed only after the game is complete (`409 GAME_IN_PROGRESS` before) |
| *Share* / *Try again* / *New cave* | Copies an emoji result / starts the same board again / starts a new practice seed |
| **V** or the *3D* button | Switches between the WebGL 3D view (default) and the flat 2D board. Presentation only. `scene3d.js` draws the board and each confirmed state with three.js (r187, MIT, served from `wwwroot/vendor/`, no CDN). It uses the original **Neon Heist** theme: walls become neon towers on a sunset island, gems sit in glass display cases, and the exit portal is a getaway car that starts up once every gem is taken. The player is a heister carrying a lantern whose light dims with the oil. Heat stars, police lights at low oil, a minimap and a win/loss title card are presentation only. Tapping a tile is ray-picked, and the move is still requested from the server. The DOM grid stays in the page (invisible in 3D) as the accessible board and the test surface. Quality steps down automatically on slow GPUs. Without WebGL the page stays in 2D and the button is disabled. The choice is remembered in `localStorage` (`delve:view`). No third-party game names, logos, characters or music are used. **Added after the final release `p5-delve-97fedc651c53`, so not in the released image** |
| **R** or 📻 | Opt-in radio (off by default) for the song “Blood In Your Eyes”. It plays, in order: (1) a local copy at `project/Api/wwwroot/audio/blood-in-your-eyes.mp3` (or `.m4a`/`.ogg`), which you supply; (2) YouTube's embedded player (`youtube-nocookie.com`), which depends on YouTube: it refused with error 150 on 2026-12-10 and played on 2026-12-14. The embedded player shows the song's official cover art, which carries a third-party game's branding, so keep it off slides; (3) the built-in synth station (`fx.js` → `radio`), whose card offers **Choose song file…** (plays a file from disk for the session) and a YouTube link. Audio files in that folder are git- and docker-ignored, so the song is never committed or shipped in the image. The radio never plays while game sound is off, and muting stops it. **Post-release, like the 3D view** |
| 🔊 | Sound effects on/off (`aria-pressed`). Remembered in `localStorage` |
| Address bar `#session=<id>` | Reloading or opening the link resumes that session from the server. A malformed or unknown link is cleared, with guidance |
| Footer: *Session ID + Load session*, *Fail next save* | Load any stored session. *Fail next save* sends `X-Training-Failure: after-write` once (only when the API has `TRAINING_FAILURES=1`; `run.py` sets it) |

## 2. Architecture

The same structure as a rendered diagram, with the request pipeline and the deployment options:
[architecture.md](architecture.md).

```
 Browser  (Api/wwwroot: index.html, app.js, client.js, fx.js, scene3d.js + vendor/three.*.js)
   │  keeps ONLY the session ID (#session=<id>); renders confirmed envelopes; fx.js = sound + particles, scene3d.js = WebGL dungeon (presentation only)
   │  HTTP JSON, X-Request-Id
   ▼
 ASP.NET Core API (Api/)  ── lab headers/request ID ─ action telemetry ─ error mapping ─ request gate
   │   Routes.cs: parse body → load STORED session → rules → save → envelope or {code,message,requestId}
   ├──► BoardCatalog (Boards.cs): reference | daily-YYYY-MM-DD | practice-N → Board + par route (BFS solver)
   ├──► C# rules (Rules/Rules.cs, unchanged Week 4 library; fixtures F01–F11)
   ├──► ISessionStore = SqliteStore (EF Core, one transaction per save) ─┐
   ├──► ILeaderboard  = SqliteLeaderboard (Scores table)                  ├──► SQLite GAME_DB (one database)
   │        Scores missing → 503 LEADERBOARD_UNAVAILABLE (gap 3)          ┘    serve: <workspace>/data/game.db
   │                                                                          release: volume academy-w5-rel-4826daef-data at /data
   │                                                                          schema ONLY via `Api.dll --migrate`
   ├──► HintClient ──HTTP──► hint server (hint-server/server.mjs; simulated model: success | validation | timeout)
   │        sends the STORED board + state only; any state in the request body is ignored
   └──► JSON logs (api.log) + game.action spans ──► collector ──► Loki ──► Grafana "Hint request evidence"
```

## 3. API examples (real responses; [D04](evidence/delve/D04-api-walkthrough.txt), [D06](evidence/delve/D06-delve-walkthrough.txt))

Every response carries `X-Request-Id` (your safe value, or a generated `req-…`), `X-Lab-Release` and
`X-Lab-Environment`. Every error is `{ "code", "message", "requestId" }`.

```bash
B=http://127.0.0.1:5055
curl -s $B/api/daily                      # today's board + info (par, budget, number); the route stays secret
# {"info":{"boardId":"daily-2026-12-10","kind":"daily","name":"Daily Delve #10","par":31,"initialMoves":39,"treasureCount":4,"totalValue":110,...},"board":{...}}

curl -si -H 'Content-Type: application/json' -d '{"boardId":"daily-2026-12-10"}' $B/api/sessions
# 201 Created · Location: /api/sessions/<id> · {"sessionId":"…","boardId":"daily-2026-12-10","state":{"position":{"x":8,"y":8},"movesRemaining":39,"score":0,"collected":[],"status":"playing"},…}

curl -si -H 'Content-Type: application/json' -H 'X-Request-Id: td-daily-04-blocked' -d '{"type":"move","direction":"east"}' $B/api/sessions/<id>/actions
# 409 · {"code":"ILLEGAL_ACTION","message":"Move rejected; confirmed state is unchanged.","requestId":"td-daily-04-blocked"}
curl -si -H 'Content-Type: application/json' -d '{' $B/api/sessions/<id>/actions            # 400 INVALID_REQUEST
curl -si -H 'Content-Type: application/json' -d '{"name":"Early"}' $B/api/sessions/<id>/score # 409 NOT_WON (while playing)
curl -si $B/api/sessions/<id>/solution                                                        # 409 GAME_IN_PROGRESS (while playing)
curl -s  $B/api/sessions/<id>                                                                 # 200: the unchanged envelope

# after winning (D06: 31 moves = par, score 110):
curl -si -H 'Content-Type: application/json' -d '{"type":"move","direction":"north"}' $B/api/sessions/<id>/actions   # 409 GAME_COMPLETE
curl -si -H 'Content-Type: application/json' -d '{"name":"Walkthrough","movesUsed":1,"score":99999}' $B/api/sessions/<id>/score
# 201 · {"entry":{"rank":1,"name":"Walkthrough","movesUsed":31,"score":110,…},"rank":1,"total":1,"par":31}   ← forged numbers ignored
curl -si -H 'Content-Type: application/json' -d '{"name":"Again"}' $B/api/sessions/<id>/score # 409 ALREADY_SUBMITTED
curl -s  "$B/api/leaderboard/daily-2026-12-10?top=10"                                         # ranked entries, fewest moves first

curl -si -H 'Content-Type: application/json' -d '{}' $B/api/sessions/<id>/hint
# 200 · {"hint":{"action":{"type":"move","direction":"north"},"explanation":"Simulated model: north moves you closer to the treasure."},"source":"model","requestId":"…"}
# hint process down → 503 HINT_UNAVAILABLE · Scores table missing → 503 LEADERBOARD_UNAVAILABLE · completed game → {"hint":null,…}
```

Replay all of it against any running server:
`node scripts/delve-walkthrough.mjs $B td-daily` (the daily board; exit 0 = every status was as
expected and every GET after a rejection was unchanged), and `bash scripts/api-walkthrough.sh $B p5-demo`
(the classic board). Add `--leaderboard-down` to the first script for a server without a Scores table.

## 4. Startup and tests (exact commands; every one exited 0 on 2026-12-10)

`test`, `rehearse` and `telemetry` refuse a non-empty workspace: **use a new path each time**. `serve`
reuses its workspace on purpose, so the database survives restarts.

| Purpose | Command | Expected · exit |
|---|---|---|
| HTTP integration tests (supplied + P5 + daily/leaderboard blocks) | `python3 "$W5_PACKAGE/run.py" test --source "$W5_ATTEMPT/project" --workspace "$W5_ATTEMPT/delve-runs/<new>"` | `PASS run.py test` · 0 (≈2 min) |
| Full rehearsal (tests + hint + Chromium + API restart) | `python3 "$W5_PACKAGE/run.py" rehearse --source "$W5_ATTEMPT/project" --workspace "$W5_ATTEMPT/delve-runs/<new>" --hint-mode success` (also `validation`, `timeout`) | `PASS rehearsal, hint mode …` · 0 |
| **Play** | `python3 "$W5_PACKAGE/run.py" serve --source "$W5_ATTEMPT/project" --workspace "$W5_ATTEMPT/delve-runs/retained" --hint-mode success` | `Serving.`. Open `http://127.0.0.1:5055/`. Ctrl+C stops it. `--port N` if 5055 is busy |
| Showcase: the core loop, feedback and sound | `node project/browser-tests/delve-showcase.mjs http://127.0.0.1:5055 [--shots DIR]` | `PASS delve-showcase browser test` · 0 (43 checks) |
| Gap 1: completed game | `node project/browser-tests/completed-game.mjs http://127.0.0.1:5055` | `PASS completed-game browser test` · 0 |
| Gap 2: reload/resume link | `node project/browser-tests/reload-session.mjs http://127.0.0.1:5055` (`--resume <id>` after a restart) | `PASS reload-session …` · 0 |
| Gap 3: in-world failure messages | `node project/browser-tests/in-world-errors.mjs http://127.0.0.1:5055` | `PASS in-world-errors browser test` · 0 (28 checks; needs `TRAINING_FAILURES=1`, which `run.py` sets) |
| Real leaderboard outage (release runtime only) | `node project/browser-tests/leaderboard-outage.mjs <service URL>` | `PASS leaderboard-outage browser check` · 0 |
| Failure → Grafana trace | `node project/browser-tests/save-failure-trace.mjs <api URL> --grafana <grafana URL>` | prints `REQUEST_ID req-…`, `PASS` · 0 |
| Rules fixture parity | `dotnet test "$W5_ATTEMPT/project/Rules.Tests"` (writes `bin/`, `obj/`) | `Passed! - Failed: 0` · 0 |

The browser tests print one `ok`/`FAIL` line per observable fact, and exit 1 on any FAIL. Exit 2 means
`W5_BROWSER_DIR` or the URL is missing. Run them from `$W5_ATTEMPT` with `W5_BROWSER_DIR` exported (§0).

### Container deployment of the current build (no Week 5 package needed)

`project/Dockerfile` builds one image that runs the migration, the hint server and the API (see
`deploy/start.sh`). It builds from source, so it carries the current build (3D view, Neon Heist theme,
synth radio), unlike the released image in §6. It is **outside the P5 release boundary**: the recorded
release evidence (§6, §9) comes from `release.py`, not from this image. Use it to play and demonstrate
the current game.

```bash
cd "$W5_ATTEMPT/project"
docker build -f Dockerfile -t treasure-delve:current .                    # podman: keep -f Dockerfile (without it Podman picks Containerfile)
docker volume create treasure-delve-data                                  # once: sessions + leaderboard live here
docker run -d --name treasure-delve -p 5055:8080 -v treasure-delve-data:/data \
  -e TRAINING_FAILURES=1 -e HINT_MODE=success treasure-delve:current      # open http://127.0.0.1:5055/
docker logs treasure-delve | grep <request id>                            # the API log (same lines as api.log)
docker restart treasure-delve                                             # restart: the volume and every session stay
docker rm -f treasure-delve                                               # stop: the volume stays; never `docker volume rm` to reset
```

* **Podman on Windows (WSL):** the published port may listen on IPv6 only (`netstat -ano | grep :5055`
  shows `[::1]:5055`), so `127.0.0.1` is refused. Open `http://localhost:5055/` and use `B=http://localhost:5055`
  for `curl` and the browser tests, or publish IPv4 explicitly with `-p 127.0.0.1:5055:8080`.
* `HINT_MODE=validation` or `timeout` (on a new `docker run` with the **same** volume) shows the hint fallback.
* `TRAINING_FAILURES=1` enables the footer's *Fail next save*. Leave it unset on a public host.
* Image rollback: `docker rm -f treasure-delve`, then `docker run` the same command with the previous
  image tag. The volume is not touched, so the sessions survive (the same idea as §9).
* The leaderboard is **live** here, because `start.sh` runs this image's own `--migrate` (both migrations).
* Telemetry is off unless `LOKI_URL` (Grafana Cloud) is set. For local Loki + Grafana, use
  `bash project/deploy/podman-up.sh 5055 --grafana` (this script reads `git rev-parse` for the image tag,
  so it needs a Git working copy).
* The radio song file in `wwwroot/audio/` is excluded by `.dockerignore`, so the image plays the
  synth station unless you pick a file with *Choose song file…*.

## 5. Hint modes and limits

| Mode | Simulated model | `source` | Notes |
|---|---|---|---|
| `success` | The first permitted direction that reduces the straight-line (Manhattan) distance to the *first uncollected gem in the board's list*, then to the exit | `model` | Validated: shape, permitted from the stored state, explanation of 1–160 characters |
| `validation` | Answers the impossible direction `up` | `fallback` | Fallback = first permitted direction in N, E, S, W order, or `null` |
| `timeout` | Answers after the 400 ms deadline | `fallback` | Same fallback |
| (hint process stopped) | – | – | `503 HINT_UNAVAILABLE`. The page says *"The oracle is silent right now … keep playing without it."* Not a timeout |

There is no live model, provider or key. The API loads the **stored** session and forwards only that
board and state, so forged state in the body is ignored. Advice never applies an action. A completed
game returns `hint: null`. Limits: the success heuristic is greedy and ignores walls (it is not the par
solver), and it chases gems in list order rather than the nearest one, so on a 9×9 daily board it can lead
into a dead end or away from the par route. The fallback ordering can also advise a poor move. The release runtime runs `HINT_MODE=timeout` (supplied
configuration), so released hints are always `fallback`.

## 6. Identities (final release)

| Identity | Value |
|---|---|
| Source commit (final) | `97fedc651c53b353f4125a4bc6848656be27a2bf` (`release/source`): gap 3 on top of `1acd54c` (Treasure Delve) |
| Image tag | `localhost/academy-w5-api:p5-delve-97fedc651c53` |
| Image ID (pipeline = runtime) | `6b13883cec31f3affbc6970f8187e0925e88f8265f92cd87448795bad687e7cd`. OCI revision label = source commit |
| Configuration commit (final) | `ddac87da3f2669c7afdfc8960ef719b060cb075b` (`release/configuration`) |
| Known-good for this cycle | `localhost/academy-w5-api:p5-candidate-a595fd4745d4` (ID `6c9409b06ea1…`, source `a595fd4`: the previous final release) |
| Original known-good | `localhost/academy-w5-api:known-good-6d000829afe2` (ID `62c2cabbf4f8…`) |
| Migration init image | `localhost/academy-w5-api:known-good-6d000829afe2`: **pinned by the supplied adapter at the first selection and never changed** (see §8) |
| Hint image | `localhost/academy-w5-hint:known-good` (`HINT_MODE=timeout`) |
| Health / header | `GET /health` → `Healthy`, `X-Lab-Release: p5-delve` |
| Records | `release/pipeline-<commit>/result.json`, `release/deployments/deployment-00N.json`, `release/checks/check-0NN.json` |
| Mode | **LOCAL RECONCILE (not Argo CD)**: Podman on this machine. No classroom variables were provided |

## 7. Storage, reset and retained restart

| Where | Database | Survives |
|---|---|---|
| `run.py serve --workspace W` | `W/data/game.db` (+ `-wal`, `-shm`) | Ctrl+C, and even a hard kill: the **same** serve command prints "Reusing retained database" |
| `release.py sync` | Podman volume `academy-w5-rel-4826daef-data` at `/data` | Every sync, image change, restore and `release.py stop` |
| `run.py test/rehearse/telemetry` | `W/data/game.db` in a new workspace | Kept as evidence and never reused |

**Reset = start a new game** (daily, practice or classic, or *Try again*). That is `POST /api/sessions`:
a new row, with every other session and leaderboard entry still loadable. **Never delete the database or
the volume to reset**: that destroys every player's sessions and scores, and old links return
`404 NOT_FOUND`. A different workspace path means a different, empty database, which is the usual reason
for "my session is gone after restart".

## 8. Migrations (and the release constraint)

* Two migrations: `20261010222958_InitialSessions` (supplied: `Sessions`) and `20261202090000_AddDailyScores`
  (P5, **additive**: a new `Scores` table plus an index; `Sessions` is untouched). Same SQLite database, not a new one.
* The schema is applied **only** by `dotnet Api.dll --migrate`. `run.py` runs it before every start
  (first start: `Applied migrations: …`; later: `No pending migrations`). The API itself never migrates.
* **Release constraint:** the supplied `release.py` pins the migration init image **once**, at the first
  selection, to `known-good-6d000829afe2`, and never changes it ("the schema, migration init step and
  retained volume are never changed"). That image knows only `InitialSessions`, so **in the release
  runtime the `Scores` table does not exist**. Candidate 1 (`1acd54c`) answered `500 INTERNAL_ERROR` to
  every leaderboard call ([R05](evidence/delve/R05-candidate1-service-actions.txt), [R06](evidence/delve/R06-candidate1-diagnosis.txt)).
  Gap 3 makes that a clear `503 LEADERBOARD_UNAVAILABLE`, and the page says the leaderboard is closed;
  play, storage and restore are unaffected. Applying `AddDailyScores` in the release needs a facilitator
  decision to move the migration image (outside P5's boundary), so **the leaderboard is fully live only
  under `run.py serve/test/rehearse`**.
* An image restore never rolls back data or schema. Because the migration is additive, older images
  *should* run unchanged on a database that has `Scores` (their EF model never maps that table). This was
  **not exercised** here, because the release volume never received `Scores`.

## 9. Release and restore commands

```bash
# known-good for the next cycle = the current final; copy image values exactly from a passing result.json
export W5_GOOD='localhost/academy-w5-api:p5-candidate-a595fd4745d4'
export W5_FINAL='localhost/academy-w5-api:p5-delve-97fedc651c53'
python3 "$W5_PACKAGE/release.py" pipeline --workspace "$W5_ATTEMPT/release"                       # after committing release/source
python3 "$W5_PACKAGE/release.py" select   --workspace "$W5_ATTEMPT/release" --image "$W5_FINAL"   # config commit
python3 "$W5_PACKAGE/release.py" sync     --workspace "$W5_ATTEMPT/release"                       # Recreate, same volume, runs check
# restore known-good (image recovery ONLY; the volume and every session stay):
python3 "$W5_PACKAGE/release.py" select   --workspace "$W5_ATTEMPT/release" --image "$W5_GOOD"
python3 "$W5_PACKAGE/release.py" sync     --workspace "$W5_ATTEMPT/release"
python3 "$W5_PACKAGE/release.py" check    --workspace "$W5_ATTEMPT/release"
python3 "$W5_PACKAGE/release.py" stop     --workspace "$W5_ATTEMPT/release"                       # stops the runtime, keeps the volume
```

**Image recovery vs database recovery.** `select` plus `sync` changes **which code runs** (one
configuration commit, a new runtime image ID). It never touches the volume: the sessions recorded before
the restore were byte-identical after it ([R07](evidence/delve/R07-restore-known-good.txt)). Recovering
*data* would be a separate, deliberate step (a backup copy of `game.db`, restored while the runtime is
stopped). It is not part of an image rollback and is never a reset. The local runtime URL is printed by
`sync` (here `http://127.0.0.1:64570`).

## 10. Request-ID diagnosis (browser error → response → api.log → span → Grafana → stored state)

1. **Browser:** every error line ends with `(request req-…)`. Copy the ID. API clients get it in the
   `X-Request-Id` header and in the body's `requestId`.
2. **State:** `GET /api/sessions/<id>` must equal the last confirmed state. That proves the failed request changed nothing.
3. **.NET log:** `grep req-… <workspace>/api.log` (release: `podman logs academy-w5-rel-4826daef-api | grep req-…`).
   Expect `Game action req-… completed <status> <outcome> <traceId>`, plus a warning for `SAVE_FAILED`
   (`Academy.Api.Errors`), a hint outage (`HintClient`) or a leaderboard outage (`Academy.Api.Leaderboard`),
   or an `Unhandled error for req-…` line carrying the exception for any `500 INTERNAL_ERROR`.
4. **Spans:** `grep req-… <workspace>/action-spans.jsonl` (telemetry runs): status, outcome, traceId, boardKind, direction.
5. **Grafana:** `run.py telemetry` prints `…/d/academy-w5-hints?var-request_id=<id>&from=now-15m&to=now`
   (data source "Academy Loki", query `{job="academy-w5-actions"} |= "<id>"`). If it is empty, check the ID,
   the 15-minute range and `collector.log`.

Worked examples: `req-a09f8146c128` (browser *Fail next save* on the daily board: all five hops,
[D22](evidence/delve/D22-telemetry-browser-trace.txt)), and `rel-c1-52-score` (release candidate 1:
`500` → `no such table: Scores` in the container log, [R06](evidence/delve/R06-candidate1-diagnosis.txt)).

## 11. Limitations and follow-up owners

| Limitation | Follow-up | Owner |
|---|---|---|
| Leaderboard is closed in the release runtime (migration init image pinned before `AddDailyScores`) | Ask whether the migration image may move to a candidate that contains `AddDailyScores` | learner-01 + facilitator |
| Deployed by labelled LOCAL RECONCILE (Podman), not classroom Argo CD | Repeat `select`/`sync`/`check` with `W5_GITOPS_REMOTE`, `W5_ARGOCD_APP`, `W5_SERVICE_URL` | learner-01 + facilitator |
| Reviews were simulated (no second learner) | A real peer review of `evidence/delve/candidate1.patch` and `candidate2-gap3.patch` | learner-01 + a peer |
| Handover not yet replayed by a peer | [peer-replay.md](peer-replay.md) | learner-01 + peer (Decoded) |
| Streak and "my entries" live in `localStorage` (cosmetic; per browser) | None needed; the server stays authoritative for scores | – |
| `#session=` link is a bearer link (no authentication, out of scope) | Do not share links outside the classroom | learner-01 |
| Leaderboard names are free text, 1–16 safe characters (rendered with `textContent`), with no moderation | Moderation is out of P5 scope | facilitator |
| Released image (`p5-delve-97fedc651c53`) has effects only, no music. The current build adds an opt-in synthesised radio station; the real song is never shipped (operator-supplied local file only), and playback of a real song file was not verified | Verify with a licensed local copy, or keep the synth station | learner-01 |
| The current build (3D view, Neon Heist theme, radio) is **not released**: it passed `run.py test` and rehearsals in all three hint modes (`delve-runs/webgl-*`, `heist-*`, `3d-*`), but no release cycle was run for it | Run `pipeline` → `select` → `sync` → `check` (§9) to release it | learner-01 |
| `release/source` and `release/configuration` are empty in copies made without Git data | Restore them from the original folder before re-running §9 | learner-01 |
| `project/Dockerfile`, `deploy/` (single-container image, Podman pod script, Grafana Cloud bridge) are **outside the P5 release boundary**, not release evidence. They are used to run and demonstrate the current build (§4) | Keep release evidence on `release.py`. They need no credentials in the repo (environment variables only) | learner-01 |
| Tool versions are newer than the course pins (SDK 11.0.100 installed, Node 26, Podman 6) | Re-run `run.py rehearse` on the pinned versions | learner-01 |

Excluded on purpose: credentials, kubeconfig and private environment records. None are used or stored
([D24 credential scan](evidence/delve/D24-credential-scan.txt)).
