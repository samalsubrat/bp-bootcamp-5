# P5 evidence index

Team `p5-team-a` · learner `learner-01` · runs on 2026-11-29 (IST) · Windows 11, Git Bash.
Every row below comes from an actual run on this machine. Paths are relative to this folder
(`F:\Codes\bp-bootcamp-p5`, used as `$W5_ATTEMPT`). Each console log starts with the exact command
and ends with `exit N`. Label rule: no supplied or offline trace is used as evidence here. The two
items that could not be run here (peer replay, live demonstration) are marked **pending**.

Setup used in every terminal (from the course repository root `SENG-2026`):

```bash
export W5_PACKAGE="$PWD/w05-dotnet-application-development/assets/integrated-release"
export W5_ATTEMPT="F:/Codes/bp-bootcamp-p5"
```

| # | Acceptance criterion | Exact command(s) | Exit | Sample response / key lines | Evidence path | Limitations |
|---|---|---|---|---|---|---|
| 1 | Playable browser flow: East/East/South/South wins, score 10; UI and GET agree | `run.py rehearse … --hint-mode success\|validation\|timeout`; `node browser-tests/completed-game.mjs URL` | 0 / 0 / 0; 0 | `ok browser: East, South, South: won with score 10 at (2,2)`; `ok browser: subsequent GET agrees: won, score 10`; `ok completed-game: independent GET agrees with the display` | [§1](#1-playable-browser-flow) | Reference game only |
| 2 | Malformed, wall and after-completion actions rejected; status/code/requestId; unchanged GET; own test | `bash scripts/api-walkthrough.sh http://127.0.0.1:5055 p5-demo`; `run.py test` (owned block) | 0; 0 | `409 ILLEGAL_ACTION p5-demo-04-wall`, `400 INVALID_REQUEST p5-demo-06-malformed`, `409 GAME_COMPLETE p5-demo-11-after-win`; each followed by `GET unchanged` | [§2](#2-rejected-actions-and-unchanged-state) | The owned HTTP block also passes before the change (supplied rules); the failing-before tests are the browser tests |
| 3 | Stop/restart with retained database; original ID; every field; explicit migration; New game vs deleting storage | `run.py serve … --workspace "$W5_ATTEMPT/project-retained"` twice; `curl …/api/sessions/1b6927fc…`; `reload-session.mjs URL --resume ID` | 0 / 0; 0 | `migrate: No pending migrations`, `Reusing retained database`; 8/8 fields `same`; `PASS reload-session resume check` | [§3](#3-retained-restart-migration-and-reset-semantics) | Ctrl+C was delivered as Ctrl+Break by an automation wrapper; `run.py` treats both the same |
| 4 | Hint success + validation + timeout fallback; authoritative state; no mutation; three human judgements | `run.py rehearse --hint-mode success\|validation\|timeout` (new workspaces) | 0 / 0 / 0 | source `model` / `fallback` / `fallback`, all `east` from stored (1,0); forged (2,1) ignored; `hint did not change stored state`; hint stopped → `503 HINT_UNAVAILABLE` | [§4](#4-hint-modes-authority-and-usefulness) | Simulated model only; judgements drafted with AI help |
| 5 | Failed action requestId through .NET log and Grafana data source; response and stored state | `run.py telemetry --source "$W5_ATTEMPT/project" --workspace "$W5_ATTEMPT/project-telemetry"` | 0 | `req-a76dcc0d4440`: `500 SAVE_FAILED`, `api.log` warning + action log, span `status 500 outcome rejected`, Grafana data source (`mode: grafana-datasource`), GET still F02 | [§5](#5-failed-action-correlation-net-log-and-grafana) | Real Loki/Grafana in Podman (not the mock) |
| 6 | Review, source commit, pipeline/image identity, configuration revision, ready Service action; restore known-good | `release.py init / pipeline / select / sync / check / stop` | all 0 | source `a595fd4`, image `p5-candidate-a595fd4745d4` id `6c9409b0…`, config `f790c65` → restore `27efd31` (known-good, `62c2cabb…`) → final `e46dfab` | [§6](#6-review-release-and-known-good-restore) | **LOCAL RECONCILE (not Argo CD)**: no classroom variables. Review is **simulated** |
| 7 | This index, limitations and revisit plan | – | – | – | [§7](#7-limitations-independence-and-revisit-plan) | Peer replay and live demonstration pending |

Final release choice after recovery (image and configuration revision): **`localhost/academy-w5-api:p5-candidate-a595fd4745d4`**
(imageId `6c9409b06ea18790c2c9e3d22f559321b61805396dd194e7c6bde48cc348fe81`, source commit
`a595fd4745d47eee234448345c5adeb40c2061e8`) at **configuration revision `e46dfab29e229fccab74530e5fc4f975f712bd08`**.
The known-good restore path stays available: `localhost/academy-w5-api:known-good-6d000829afe2`.

Individual revisit plan: see [§7](#7-limitations-independence-and-revisit-plan).

---

## 1. Playable browser flow

```bash
python3 "$W5_PACKAGE/run.py" rehearse --source "$W5_ATTEMPT/project" --workspace "$W5_ATTEMPT/final-rehearse-success" --hint-mode success   # exit 0
# with serve running on 5055 (see §3), from $W5_ATTEMPT/project:
W5_BROWSER_DIR="$W5_PACKAGE/browser" node browser-tests/completed-game.mjs http://127.0.0.1:5055                                         # exit 0
```

Key lines from the supplied Chromium checker, run inside each rehearsal against the **changed** project ([09-final-rehearse-success.txt](evidence/console/09-final-rehearse-success.txt)):

```
  ok   browser: East renders (1,0), five moves, score 0
  ok   browser: East, South, South: won with score 10 at (2,2)
  ok   browser: subsequent GET agrees: won, score 10
  ok   browser: Load session shows the same confirmed state
PASS browser checks
PASS rehearsal, hint mode success; summary F:\Codes\bp-bootcamp-p5\final-rehearse-success/rehearsal.json
```

Owned test, run against the changed page ([11-after-correction-completed-game.txt](evidence/console/11-after-correction-completed-game.txt)) and against the deployed candidate Service ([25-candidate-service-actions.txt](evidence/console/25-candidate-service-actions.txt)):

```
  ok   completed-game: East/East/South/South renders won, score 10, (2,2), 2 moves, t1 (...)
  ok   completed-game: independent GET agrees with the display
  ok   completed-game: completed-game message says "You won" with score 10 (You won with score 10! The game is complete: choose New game to play again.)
  ok   completed-game: all four move buttons disabled after the win ([true,true,true,true])
PASS completed-game browser test
```

Screenshot: [03-won-completed-message-moves-disabled.png](evidence/screenshots/03-won-completed-message-moves-disabled.png).
Gap 1 failing-before run: [04-before-completed-game.txt](evidence/console/04-before-completed-game.txt) (7 FAIL, exit 1).

## 2. Rejected actions and unchanged state

```bash
bash scripts/api-walkthrough.sh http://127.0.0.1:5055 p5-demo     # exit 0 (serve on project-retained, first start)
```

From [12-api-walkthrough.txt](evidence/console/12-api-walkthrough.txt), session `55e5e3dd7f744176938b25b55e33cf18`:

| Request | Status | Body (`code`, `requestId`) | Subsequent independent GET |
|---|---|---|---|
| South into the wall from (1,0) | `409 Conflict` | `ILLEGAL_ACTION`, `p5-demo-04-wall` (same in `X-Request-Id`) | `{"position":{"x":1,"y":0},"movesRemaining":5,"score":0,"collected":[],"status":"playing"}`, unchanged |
| Malformed body `{` | `400 Bad Request` | `INVALID_REQUEST`, `p5-demo-06-malformed` | unchanged (same envelope) |
| West after the win (2,2) | `409 Conflict` | `GAME_COMPLETE`, `p5-demo-11-after-win` | `{"position":{"x":2,"y":2},"movesRemaining":2,"score":10,"collected":["t1"],"status":"won"}`, unchanged |

The same request IDs in the .NET structured log (`project-retained/api.log`):

```
{"...","Message":"Game action p5-demo-04-wall completed 409 rejected 497ccbbc2185d45aeba56aa550c4dabe", ...}
{"...","Message":"Game action p5-demo-11-after-win completed 409 rejected bfc450cfac15565dfec09caa2591123f", ...}
```

**Test I authored:** the P5 block in `project/Tests/Program.cs` (marked `>>> P5 owned`), run by `run.py test`:

```bash
python3 "$W5_PACKAGE/run.py" test --source "$W5_ATTEMPT/project" --workspace "$W5_ATTEMPT/project-http-integrated"   # exit 0
```

```
  ok   East/East/South/South: won at (2,2), score 10, two moves, t1 (F06)
  ok   move after the win returns 409
  ok   move after the win: code GAME_COMPLETE
  ok   move after the win: body requestId is the sent X-Request-Id
  ok   move after the win: X-Request-Id header matches the body
  ok   GET after the rejected move equals the won envelope (every field)
  ok   malformed JSON on a completed session returns 400
  ok   move after the loss returns 409
  ok   GET after the rejected move equals the lost envelope
  ok   GET of an unknown session returns 404
PASS run.py test (workspace F:\Codes\bp-bootcamp-p5\project-http-integrated)
```

Honest note: this block also passes on the unchanged API ([05-owned-http-before.txt](evidence/console/05-owned-http-before.txt)),
because `GAME_COMPLETE` is a supplied rule. It guards criterion 2; the failing-before tests for the gaps are the two browser tests.
The release pipeline ran it again for the candidate commit (`release/pipeline-a595fd47…/t/tests.log`).

## 3. Retained restart, migration and reset semantics

```bash
python3 "$W5_PACKAGE/run.py" serve --source "$W5_ATTEMPT/project" --workspace "$W5_ATTEMPT/project-retained" --hint-mode success   # first start
# create + East (session 1b6927fce04a4bc59ddd2f9f66586e7d), record GET; Ctrl+C
python3 "$W5_PACKAGE/run.py" serve --source "$W5_ATTEMPT/project" --workspace "$W5_ATTEMPT/project-retained" --hint-mode success   # SAME command
curl -s http://127.0.0.1:5055/api/sessions/1b6927fce04a4bc59ddd2f9f66586e7d
W5_BROWSER_DIR="$W5_PACKAGE/browser" node project/browser-tests/reload-session.mjs http://127.0.0.1:5055 --resume 1b6927fce04a4bc59ddd2f9f66586e7d   # exit 0
```

Explicit migration (`project-retained/migrate.log`; the API never migrates by itself):

```
first start:   Applied migrations: 20261010222958_InitialSessions
second start:  No pending migrations. Applied: 20261010222958_InitialSessions
               Reusing retained database F:\Codes\bp-bootcamp-p5\project-retained\data\game.db
```

Every field before the stop and after the restart ([15-retained-after-restart.txt](evidence/console/15-retained-after-restart.txt); files `evidence/retained-before-*.json` and `evidence/retained-after-*.json` are byte-identical):

| Field | Before stop | After restart |
|---|---|---|
| sessionId / id | `1b6927fce04a4bc59ddd2f9f66586e7d` | same |
| boardId | `reference` | same |
| state.position | `{"x":1,"y":0}` | same |
| state.movesRemaining | `5` | same |
| state.score | `0` | same |
| state.collected | `[]` | same |
| state.status | `playing` | same |

The completed session `55e5e3dd…` (won, score 10) was also identical after the restart. The browser
resumed `1b6927fc…` from the link with a display equal to every stored field (`PASS reload-session resume check`).

**New game vs deleting storage** ([16-new-game-vs-storage.txt](evidence/console/16-new-game-vs-storage.txt)):
New game is `POST /api/sessions`. It added a row (stored sessions 7 → 8), and the earlier session still
returned `200`. Deleting `project-retained/data/game.db` (with its `-wal`/`-shm` files) would destroy
**every** session. The next serve would recreate an empty database ("Applied migrations"), and old IDs
would return `404 NOT_FOUND`. It is never used to reset a game, so it was deliberately **not** performed.

## 4. Hint modes, authority and usefulness

```bash
python3 "$W5_PACKAGE/run.py" rehearse --source "$W5_ATTEMPT/project" --workspace "$W5_ATTEMPT/final-rehearse-success"    --hint-mode success      # exit 0
python3 "$W5_PACKAGE/run.py" rehearse --source "$W5_ATTEMPT/project" --workspace "$W5_ATTEMPT/final-rehearse-validation" --hint-mode validation   # exit 0
python3 "$W5_PACKAGE/run.py" rehearse --source "$W5_ATTEMPT/project" --workspace "$W5_ATTEMPT/final-rehearse-timeout"    --hint-mode timeout      # exit 0
```

**Runtime gates** (from each `rehearsal.json`). The client posted a **forged** state, `(2,1)` with score 99;
the server loaded the stored state `(1,0)` instead and forwarded only that:

| Mode | requestId | source | Advice | State after hint (GET) |
|---|---|---|---|---|
| success | `req-9f0b670796ac` | `model` | east, "Simulated model: east moves you closer to the treasure." | `(1,0)`, 5 moves, score 0, playing: unchanged |
| validation | `req-5c29088df64b` | `fallback` | east, "Fallback (simulated model answer failed validation): east is the first permitted direction in N, E, S, W order." | unchanged |
| timeout | `req-d6ca335496a5` | `fallback` | east, "Fallback (simulated model timed out): east is the first permitted direction in N, E, S, W order." | unchanged |

Each mode printed `ok hint: direction is permitted from stored (1,0): east (forged (2,1) would give north)`
and `ok hint: hint did not change stored state (GET equals East envelope)`; the browser checker printed
`ok browser: hint did not move the player`. For a completed session the hint is `{"hint":null,"source":"fallback"}`,
and GET stays unchanged ([12-api-walkthrough.txt](evidence/console/12-api-walkthrough.txt)).

**Hint process unavailable** (a different failure from a model timeout,
[17-hint-unavailable-503.txt](evidence/console/17-hint-unavailable-503.txt)): with only `hint-server/server.mjs`
stopped, `POST /api/sessions/1b6927fc…/hint` returned
`503 {"code":"HINT_UNAVAILABLE","message":"The hint service is unavailable; game state is unchanged.","requestId":"p5-hint-down-01"}`.
GET still equalled the retained envelope, and `api.log` recorded `Hint server unavailable for p5-hint-down-01`.

**Three human usefulness judgements**. These are recorded separately from the runtime gates above. A
runtime pass only means the hint was well-formed and permitted. Drafted with AI assistance; learner-01
confirms them at the demonstration.

| # | Hint (mode) | Fits the state? | Permitted action? | Relevant, no promise of a win? | Overall usefulness |
|---|---|---|---|---|---|
| 1 | success · `req-9f0b670796ac` | Yes. The treasure is one step east of (1,0). | Yes | Yes. It names the immediate goal and promises nothing. | **Useful.** It is the best next move, and the reason is given. |
| 2 | validation fallback · `req-5c29088df64b` | Yes, but only by coincidence: east is simply the first permitted direction in N, E, S, W order. | Yes | Relevant, and honest about why it is a fallback. It does not explain the goal. | **Partly useful.** It is correct here, but the ordering rule can advise a poor move in other states: at (2,1) with the treasure collected it would advise north, away from the exit to the south. |
| 3 | timeout fallback · `req-d6ca335496a5` | Same as #2 | Yes | Honest about the timeout. No strategy is given. | **Partly useful.** The player is told the model did not answer, which keeps trust, but gets no reason to prefer east. |

## 5. Failed action correlation: .NET log and Grafana

```bash
python3 "$W5_PACKAGE/run.py" telemetry --source "$W5_ATTEMPT/project" --workspace "$W5_ATTEMPT/project-telemetry"   # exit 0 (stopped with Ctrl+C after recording)
```

From [18-telemetry.txt](evidence/console/18-telemetry.txt) (Loki 3.5.5 and Grafana 12.1.1 in their own Podman pod, removed at the end):

```
accepted action: 200; injected failure: 500 SAVE_FAILED
requestId of the failed action: req-a76dcc0d4440
GET after failure: {"position": {"x": 1, "y": 0}, "movesRemaining": 5, "score": 0, "collected": [], "status": "playing"}
  ok   record with this requestId reached the data source
  ok   status 500
  ok   outcome rejected
  ok   traceId present
  ok   stored state unchanged (F02)
evidence: ...api.log, ...action-spans.jsonl, ...grafana-query.json (grafana-datasource)
PASS request-filtered data-source check
```

The same ID at each hop ([19b-telemetry-log-correlation.txt](evidence/console/19b-telemetry-log-correlation.txt)):

| Hop | Record for `req-a76dcc0d4440` |
|---|---|
| Response | `500 {"code":"SAVE_FAILED", "requestId":"req-a76dcc0d4440"}` |
| `api.log` (.NET JSON console) | `Warning Academy.Api.Errors "Save failed for req-a76dcc0d4440: Training failure injected after the write and before commit."` then `"Game action req-a76dcc0d4440 completed 500 rejected fad5fb4dc04b576b97bf63c08031541e"` |
| `action-spans.jsonl` | `game.action`, `spanStatus Error`, `status 500`, `outcome rejected`, `traceId fad5fb4dc04b576b97bf63c08031541e` |
| Grafana data source (`grafana-query.json`) | `mode: grafana-datasource`, HTTP 200, expr `{job="academy-w5-actions"} \|= "req-a76dcc0d4440"`, one matching record |
| Stored state (GET) | still F02 `(1,0)`, 5 moves: the write was rolled back before commit |

**Explanation:** `X-Training-Failure: after-write` (allowed because `TRAINING_FAILURES=1`) makes
`SqliteStore.SaveAsync` throw after `SaveChangesAsync` and before `CommitAsync`. Disposing the
transaction rolls it back, and the error middleware maps the exception to `500 SAVE_FAILED`. The telemetry
middleware wraps the error mapping, so the span records the final 500. The GET proves nothing was committed.

**Browser → api.log → Grafana** ([19-telemetry-browser-correlation.txt](evidence/console/19-telemetry-browser-correlation.txt)):
in the real page, New game → East → tick *Fail next save* → East showed
`SAVE_FAILED: The session could not be saved; confirmed state is unchanged. (request req-35ff5c642368)`.
The display stayed at (1,0), equal to GET. The same ID appears in `api.log` and `action-spans.jsonl`, and on the provisioned
"Hint request evidence" dashboard: [07-grafana-browser-req-35ff5c642368.png](evidence/screenshots/07-grafana-browser-req-35ff5c642368.png),
[06-grafana-scripted-req-a76dcc0d4440.png](evidence/screenshots/06-grafana-scripted-req-a76dcc0d4440.png),
[05-browser-save-failed.png](evidence/screenshots/05-browser-save-failed.png).

## 6. Review, release and known-good restore

Review: [review-note.md](review-note.md). This is a **simulated** review. It found one defect (a malformed
`#session` link stopped the page loading), requested a correction, and accepted after the recheck. The
failing check before the correction and the passing check after it are both retained.

```bash
python3 "$W5_PACKAGE/release.py" init --workspace "$W5_ATTEMPT/release"                                     # exit 0
python3 "$W5_PACKAGE/release.py" pipeline --workspace "$W5_ATTEMPT/release"                                 # exit 0 (known-good)
export W5_GOOD='localhost/academy-w5-api:known-good-6d000829afe2'
python3 "$W5_PACKAGE/release.py" select --workspace "$W5_ATTEMPT/release" --image "$W5_GOOD"                # exit 0
python3 "$W5_PACKAGE/release.py" sync --workspace "$W5_ATTEMPT/release"                                     # exit 0
# copy owned changes into release/source; git diff (evidence/owned-change.patch); git add -A; git commit
python3 "$W5_PACKAGE/release.py" pipeline --workspace "$W5_ATTEMPT/release"                                 # exit 0 (candidate)
export W5_CANDIDATE='localhost/academy-w5-api:p5-candidate-a595fd4745d4'
python3 "$W5_PACKAGE/release.py" select --workspace "$W5_ATTEMPT/release" --image "$W5_CANDIDATE"           # exit 0
python3 "$W5_PACKAGE/release.py" sync --workspace "$W5_ATTEMPT/release"                                     # exit 0
python3 "$W5_PACKAGE/release.py" select --workspace "$W5_ATTEMPT/release" --image "$W5_GOOD"                # exit 0 (restore)
python3 "$W5_PACKAGE/release.py" sync --workspace "$W5_ATTEMPT/release"                                     # exit 0
python3 "$W5_PACKAGE/release.py" check --workspace "$W5_ATTEMPT/release"                                    # exit 0
python3 "$W5_PACKAGE/release.py" select --workspace "$W5_ATTEMPT/release" --image "$W5_CANDIDATE"           # exit 0 (final choice)
python3 "$W5_PACKAGE/release.py" sync --workspace "$W5_ATTEMPT/release"                                     # exit 0
python3 "$W5_PACKAGE/release.py" stop --workspace "$W5_ATTEMPT/release"                                     # exit 0 (storage kept)
```

| Step | Source commit | Image | Image ID (pipeline = runtime) | Configuration revision | Health release | Check |
|---|---|---|---|---|---|---|
| Known-good | `6d000829afe2…` | `localhost/academy-w5-api:known-good-6d000829afe2` | `62c2cabbf4f8…343e8b` | `7530bd4` | `known-good` | PASS (check-001) |
| Candidate | `a595fd4745d4…` | `localhost/academy-w5-api:p5-candidate-a595fd4745d4` | `6c9409b06ea1…48fe81` | `f790c65` | `p5-candidate` | PASS (check-002) + owned browser tests and walkthrough through the Service |
| Restore known-good | `6d000829afe2…` | known-good | `62c2cabbf4f8…343e8b` | `27efd31` | `known-good` | PASS (check-003, check-004) |
| **Final choice** | `a595fd4745d4…` | candidate | `6c9409b06ea1…48fe81` | **`e46dfab`** | `p5-candidate` | PASS (check-005) |

* OCI revision label on the candidate image: `a595fd4745d47eee234448345c5adeb40c2061e8` (equals the source commit; [24-select-sync-candidate.txt](evidence/console/24-select-sync-candidate.txt)).
* Ready Service actions on the candidate: `PASS completed-game browser test`, `PASS reload-session browser test`,
  `PASS api walkthrough`, with `X-Lab-Release: p5-candidate` on all 14 responses ([25-candidate-service-actions.txt](evidence/console/25-candidate-service-actions.txt)).
* Storage was not reset by the image restore. Every sync ran the migration init step on the same volume
  `academy-w5-rel-4826daef-data`: the first sync printed `Applied migrations: 20261010222958_InitialSessions`, and every later one printed `No pending migrations`. The candidate-era session `41e8d086d9d14c688ce269b0d143a31c` (won, score 10) was
  byte-identical before and after the restore, and `prior session 35a51e06… equals the retained envelope` passed in every check
  ([27-restore-known-good.txt](evidence/console/27-restore-known-good.txt)). The volume still exists after `release.py stop`.
* Mode: **LOCAL RECONCILE (not Argo CD): Recreate on this machine**. `W5_GITOPS_REMOTE`, `W5_ARGOCD_APP` and
  `W5_SERVICE_URL` were not provided, so this is a labelled local deployment, not a classroom cluster deployment.
* Release label decision: changed to `p5-candidate`, so the candidate's tag and `X-Lab-Release` differ from known-good without relying on the commit suffix.

## 7. Limitations, independence and revisit plan

**Limitations (honest):**

1. **Deployment** was a labelled LOCAL RECONCILE with Podman. No classroom Git daemon, Kubernetes or Argo CD was used.
2. **Review** was simulated (AI assistant as reviewer). There was no second learner and no swap.
3. **Peer replay** of the handover by another team: **not done yet (pending)**.
4. **Individual demonstration**: pending (live). Talking points are in [demonstration-notes.md](demonstration-notes.md).
5. **Schedule**: done in one assisted session, not over the 540-minute Thursday/Friday timetable.
6. **Tool versions differ from the course pins**: .NET SDK 10.0.404 (pin 10.0.401; `global.json` rolls forward), Node.js 26.13.0 (pin 22.23.2), Podman 6.1.4 (course 5.x), Python 3.13. Every run passed, but they were not run on the pinned versions.
7. **Facilitator setup was done locally**: Playwright 1.61.0 + Chromium (`npm ci`, `npx playwright install chromium`) and `podman machine start`.
8. **Stopping serve/telemetry**: the automation sent Ctrl+Break through a helper wrapper instead of a person pressing Ctrl+C. `run.py` handles both identically (`Stopping (Ctrl+C) ...`, children stopped, exit 0).
9. **Reference game only.** No alternative-game adapter was available. The own P4 game is not integrated.
10. **The `#session` link acts as a bearer link**: anyone with it can play that session. There is no authentication, which is out of scope by the brief.
11. **Human usefulness judgements** were drafted with AI assistance and must be confirmed by learner-01.

**Help received:** the AI assistant (Claude Code) wrote and ran the code, tests, release steps and these
documents under learner-01's direction. All supplied code is from the Week 5 integrated package.

**What I can do independently** (draft; learner-01 confirms in their own words): run and read the
`run.py test/rehearse/serve/telemetry` and `release.py` sequences; explain why the browser only keeps the
session ID while the API owns state; trace a request ID from a browser error through `api.log`,
`action-spans.jsonl` and Grafana; explain why an image restore does not roll back the database.

**Individual revisit plan (next specific practice needs):**

1. Rewrite one Playwright check from memory so that a missing element produces a FAIL line instead of a
   30-second timeout. My first test attempt crashed on exactly this
   ([04-before-completed-game-attempt1-test-crash.txt](evidence/console/04-before-completed-game-attempt1-test-crash.txt)).
2. Explain, without notes, the EF Core transaction in `SqliteStore.SaveAsync` and why the after-write failure leaves no committed row.
3. Repeat the release sequence against the classroom Argo CD once the facilitator variables are available, and compare the sync record with this local reconcile.
