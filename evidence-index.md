# P5 evidence index: Treasure Delve

Team `p5-team-a` · learner `learner-01` · runs on 2026-11-29 (phase 1: gaps 1–2, reference game) and
**2026-12-10 (phase 2: the current game, gap 3, release)** · Windows 11, Git Bash, Podman 6.1.4.
Paths are relative to this folder (`$W5_ATTEMPT`). Each console log starts with the exact command and
ends with `exit N`. Log timestamps are UTC (IST = UTC+5:30).

```bash
export W5_PACKAGE="<path to the supplied package>/integrated-release"   # contains run.py and release.py (handover §0)
export W5_ATTEMPT="$(pwd)"                                               # run from this folder
export W5_BROWSER_DIR="$W5_PACKAGE/browser"
```

**Labels used in this index (read before the evidence):**
* **LOCAL RECONCILE**: every release step ran through the supplied `release.py` against Podman on this machine, not classroom Argo CD (no `W5_GITOPS_REMOTE`/`W5_ARGOCD_APP`/`W5_SERVICE_URL` were provided).
* **SIMULATED review**: no second learner, so the AI assistant acted as reviewer. There was no swap.
* **INJECTED**: in the gap-3 test, steps 4–6 replace an HTTP response inside the browser (`page.route`). The *real* outages are evidenced separately: D20 (hint) and R10 (leaderboard).
* **HARD STOP**: `serve`/`telemetry` were stopped with `taskkill /F /T` because Ctrl+C cannot reach a detached automation console. A hard kill is the harsher case for retained storage.
* **PENDING (human)**: the human hint judgements, the peer replay, the playtest feedback and the live demonstration have to be done by people. Their forms are ready, and nothing in them was pre-filled.
* **POST-RELEASE BUILD**: the 3D view, the Neon Heist theme and the radio were added to `project/` after the final release. They are presentation only (no API or state change) and are **not in the released image** `p5-delve-97fedc651c53`. Their runs are in `delve-runs/webgl-*`, `heist-*` and `3d-*` (§2.2, §2.3). The live demonstration runs this build (handover §4, container deployment), so say so when presenting.
* No supplied or offline trace replaces runtime evidence anywhere in this index.

## Learner Evidence Summary Tracker

| ID | Criterion | Status | Primary evidence file / notes |
|---|---|---|---|
| 1.1 | Bounded Scope & Plan | **Fully Evidenced** | [project-plan.md](project-plan.md): 3 gaps as criterion → owner → timebox → evidence path; starting revisions `f326fda`/`6d00082` and `2a45471`; scope boundary table |
| 1.2 | Test-First User Flow | **Fully Evidenced** | Gap 3: [D13](evidence/delve/D13-gap3-before-in-world-errors.txt) 14 FAIL, exit 1 → [D15](evidence/delve/D15-gap3-after-in-world-errors.txt) exit 0. Gaps 1–2: [04-before-*](evidence/console/) → [D16](evidence/delve/D16-after-completed-game.txt) |
| 1.3 | Bounded Code & Test Review | **Fully Evidenced** (review labelled SIMULATED) | [review-note.md](review-note.md) Review 2; `run.py test` exit 0 [D01](evidence/delve/D01-integration-test.txt), [D18](evidence/delve/D18-integration-test-after.txt); pipeline tests [R08](evidence/delve/R08-pipeline-candidate2.txt) |
| 1.4 | Playable Browser Flow & Win/Completion State | **Fully Evidenced** | [D17](evidence/delve/D17-delve-showcase.txt) (daily win, UI = GET), [D16](evidence/delve/D16-after-completed-game.txt), rehearsals [D19](evidence/delve/D19-rehearse-success.txt), screenshots 25–26 |
| 1.5 | Action Rejections & Unchanged Storage | **Fully Evidenced** | [D06](evidence/delve/D06-delve-walkthrough.txt) (daily: 8 rejection kinds), [D04](evidence/delve/D04-api-walkthrough.txt) (classic), `Tests/Program.cs` P5 + daily blocks |
| 1.6 | Retained Restart & Storage Semantics | **Fully Evidenced** | [D08](evidence/delve/D08-retained-before-stop.txt) → [D09](evidence/delve/D09-retained-stop.txt) → [D10](evidence/delve/D10-serve-retained-start2.txt) → [D11](evidence/delve/D11-retained-after-restart.txt) (8/8 fields × 3 sessions), [D12](evidence/delve/D12-resume-after-restart.txt), [D23](evidence/delve/D23-new-game-vs-storage.txt) |
| 1.7 | Hint Modes & Authoritative State | **Fully Evidenced** | [D19 success](evidence/delve/D19-rehearse-success.txt) / [validation](evidence/delve/D19-rehearse-validation.txt) / [timeout](evidence/delve/D19-rehearse-timeout.txt), [D20](evidence/delve/D20-hint-unavailable-503.txt), [D06](evidence/delve/D06-delve-walkthrough.txt) forged body |
| 1.8 | Human Hint Judgements & Failure Correlation | **Partly Evidenced**: correlation done; **human judgements PENDING** | Correlation [D22](evidence/delve/D22-telemetry-browser-trace.txt) + [screenshot 31](evidence/delve/screenshots/31-grafana-browser-save-failed.png) + [R06](evidence/delve/R06-candidate1-diagnosis.txt); judgements → [hint-judgements.md](hint-judgements.md) |
| 1.9 | Release & Known-Good Recovery | **Fully Evidenced** (LOCAL RECONCILE) | [R01–R11](evidence/delve/): known-good up → candidate 1 → diagnose → restore (DB kept) → candidate 2 → final `p5-delve-97fedc651c53` @ `ddac87d` |
| 1.10 | Handover & Peer Replay | **Partly Evidenced**: handover complete; **peer replay PENDING** | [handover.md](handover.md); replay form [peer-replay.md](peer-replay.md) |
| 1.11 | Individual Demonstration | **Missed until performed (live)** | Prepared: [demonstration-notes.md](demonstration-notes.md) |
| 1.12 | Evidence Index & Individual Reflection | **Partly Evidenced**: index complete, credential scan clean; **reflection must be rewritten in learner-01's own words** | This file; [D24](evidence/delve/D24-credential-scan.txt); §1.12 |
| 2.1 | Core Loop & Playability | **Partly Evidenced**: gameplay proven; **peer playtest feedback PENDING** | [D17](evidence/delve/D17-delve-showcase.txt), screenshots 20–29; [peer-replay.md §B](peer-replay.md) |
| 2.2 | Visual & Interaction Design | **Partly Evidenced**: states proven (2D, released build); 3D Neon Heist build passes rehearsals and a manual win, blocked move and hint (screenshots 33–36); **3D outage screenshots and peer feedback PENDING** | Screenshots 20–36, [D15](evidence/delve/D15-gap3-after-in-world-errors.txt), [D17](evidence/delve/D17-delve-showcase.txt); `delve-runs/heist-rehearse-*`, `3d-rehearse-*` |
| 2.3 | Audio & Soundtrack Craft | **Partly Evidenced**: 10 event cues proven; opt-in synth radio in the post-release build (not covered by an automated test); **peer feedback PENDING** | [D17](evidence/delve/D17-delve-showcase.txt) audio lines, `Api/wwwroot/fx.js` (`radio`) |

Final release choice (image and configuration revision): **`localhost/academy-w5-api:p5-delve-97fedc651c53`**
(imageId `6b13883cec31f3affbc6970f8187e0925e88f8265f92cd87448795bad687e7cd`, source `97fedc651c53b353f4125a4bc6848656be27a2bf`)
at **configuration revision `ddac87da3f2669c7afdfc8960ef719b060cb075b`**, LOCAL RECONCILE. Known-good restore path:
`localhost/academy-w5-api:p5-candidate-a595fd4745d4`. Recorded limitation: the leaderboard is closed in the release runtime (§1.9).

---

## 1.1 Bounded Scope & Plan

[project-plan.md](project-plan.md) records three agreed gaps (the maximum). Each is written as
**criterion → owner (`learner-01`) → timebox → evidence path**, with the failing-before command and output.

| Gap | Criterion (short) | Timebox | Failing before → passing after |
|---|---|---|---|
| 1 | Completed game is clear and cannot change | 90 min | [04-before-completed-game](evidence/console/04-before-completed-game.txt) (7 FAIL) → [D16](evidence/delve/D16-after-completed-game.txt) |
| 2 | Reload resumes the stored session (`#session=<id>`) | 60 min | [04-before-reload-session](evidence/console/04-before-reload-session.txt) (8 FAIL) → [D16](evidence/delve/D16-after-reload-session.txt) |
| 3 | Failures explain themselves; leaderboard outage is a clear 503 | 90 min | [D13](evidence/delve/D13-gap3-before-in-world-errors.txt) (14 FAIL) → [D15](evidence/delve/D15-gap3-after-in-world-errors.txt) |

Starting revisions: phase 1 `SENG-2026@f326fda` / release `6d00082`; phase 2 this repository at `2a45471`
(clean tree on `feature/daily-challenge-ui`), with release known-good `a595fd4`. The scope boundary
table in the plan shows how the game stays inside the integration: the same database, the simulated
hint provider, no authentication or multiplayer, and the cloud `Dockerfile`/`deploy/` files labelled as
unused extras.

Limitation: the gaps were agreed by learner-01 alone (single-learner team), not with a team or facilitator sign-off.

## 1.2 Test-First User Flow

Gap 3 is a user-visible **error** improvement. The test `browser-tests/in-world-errors.mjs` was written
before any implementation and run against the unchanged page (`2a45471`, `git status` clean):

```bash
W5_BROWSER_DIR="$W5_PACKAGE/browser" node browser-tests/in-world-errors.mjs http://127.0.0.1:5055   # exit 1 before, exit 0 after
```

Before ([D13](evidence/delve/D13-gap3-before-in-world-errors.txt), exit 1):
```
  ok   in-world-errors: rock: keeps the code and request ID (ILLEGAL_ACTION: Move rejected; confirmed state is unchanged. (request req-28c0d5ac3ef9))
  FAIL in-world-errors: rock: says solid rock blocks the way south
  FAIL in-world-errors: rock: says no oil (move) was spent
  FAIL in-world-errors: save: says where the player still is and the oil left ((0,0), 6 moves)
  FAIL in-world-errors: hint: speaks as the oracle
  FAIL in-world-errors: leaderboard: the card says it is unavailable (Leaderboard LIVE)
FAIL in-world-errors browser test (14)
```
After the smallest fix (`inWorld()` + `showError` context in `app.js`, the card notice, the `NETWORK_ERROR`
code; server side `LeaderboardUnavailable` → 503) ([D15](evidence/delve/D15-gap3-after-in-world-errors.txt), exit 0):
```
  ok   in-world-errors: rock: keeps the code and request ID (ILLEGAL_ACTION: Solid rock blocks the way south. No oil was spent; try another way. (request req-eb6d01b1fab7))
  ok   in-world-errors: save: keeps the code and request ID (SAVE_FAILED: The dungeon shook and your move was not saved. You are still at (0,0) with 6 moves of oil; try the move again. (request req-a86afac45a81))
  ok   in-world-errors: leaderboard: the card says it is unavailable (… LEADERBOARD_UNAVAILABLE: The leaderboard is closed right now. Your runs are saved and the dungeon still works. (request test-lb-down))
PASS in-world-errors browser test
```
The fix diff is [evidence/delve/candidate2-gap3.patch](evidence/delve/candidate2-gap3.patch). The server
half was proven test-first in the release runtime: the walkthrough failed with `500` on candidate 1
([R05](evidence/delve/R05-candidate1-service-actions.txt), exit 1) and passed with `503 LEADERBOARD_UNAVAILABLE`
on candidate 2 ([R10](evidence/delve/R10-candidate2-service-actions.txt), exit 0).
Gaps 1–2 (phase 1) keep their failing-before runs on the unchanged code, and still pass on the current game ([D16](evidence/delve/)).

Limitation: steps 4–6 of the test inject the 503 responses in the browser (labelled **INJECTED** in the test header).

## 1.3 Bounded Code & Test Review

[review-note.md](review-note.md) **Review 2 (SIMULATED)** covers the Treasure Delve diff
([candidate1.patch](evidence/delve/candidate1.patch)):

| Field | Short form |
|---|---|
| Trigger | Deploy through `release.py` (pinned migration image) and call `/score` or `/leaderboard` |
| Changed behaviour | `500 INTERNAL_ERROR`; container log `no such table: Scores`; silent leaderboard card; raw error wording |
| Exact correction | Translate only SQLite "no such table: Scores" → `503 LEADERBOARD_UNAVAILABLE`; in-world wording that keeps CODE + request ID; card shows closed; release adapter untouched |
| Proving check | `in-world-errors.mjs` 14 FAIL → PASS; release walkthrough 500 → 503 (`--leaderboard-down`); `leaderboard-outage.mjs` PASS |
| Decision | Request correction → restore known-good → correction `97fedc6` → accept as final, with the limitation recorded |

Automated integration tests on the integrated workspace (supplied + P5 + daily/leaderboard blocks):
```bash
python3 "$W5_PACKAGE/run.py" test --source "$W5_ATTEMPT/project" --workspace "$W5_ATTEMPT/delve-runs/test-2"   # exit 0
```
```
  ok   independent solver agrees with the server's par (31 vs 31)
  ok   the recorded moves and score come from the stored session, not the request body
  ok   a second submission for the same game returns 409
PASS HTTP integration tests (session 5daf019165f44f9780de22d344bc73f5)
PASS run.py test (workspace F:\Codes\bp-bootcamp-p5\delve-runs\test-2)
```
Also: [D01](evidence/delve/D01-integration-test.txt) (before gap 3, exit 0), and the pipeline test stage for
both candidates ([R03](evidence/delve/R03-pipeline-candidate1.txt), [R08](evidence/delve/R08-pipeline-candidate2.txt)).
Phase 1 Review 1 (also simulated) is kept in the same file.

Limitation: SIMULATED. No second learner was available, so there was no real swap.

## 1.4 Playable Browser Flow & Win/Completion State

The showcase test plays **today's daily dungeon** through the real page with the keyboard, along the par
route found by an independent solver in the test:
```bash
W5_BROWSER_DIR="$W5_PACKAGE/browser" node project/browser-tests/delve-showcase.mjs http://127.0.0.1:5055 --shots evidence/delve/screenshots   # exit 0
```
From [D17](evidence/delve/D17-delve-showcase.txt) (43 ok, exit 0):
```
  ok   delve-showcase: mid-run display equals an independent GET ((8,4), 35 moves)
  ok   delve-showcase: the last par move wins ({"position":{"x":1,"y":0},"movesRemaining":8,"score":110,"collected":["t2","t4","t1","t3"],"status":"won"})
  ok   delve-showcase: the result card calls a par run perfect (Perfect run! You matched par.)
  ok   delve-showcase: result line: 31 moves · par 31 · 110 gold
  ok   delve-showcase: completed-game message reports the win and score
  ok   delve-showcase: move buttons are disabled after the win
PASS delve-showcase browser test
```
**Documented completion state:** `status: won` (all gems collected, then the exit reached) or `lost`
(the moves budget reaches 0). Score = the sum of the collected gem values. On the daily board on 2026-12-10, a par run is
31 moves with score 110. Completion is shown by the result card (stars vs par), the completed-game message, and disabled moves.
UI and GET agree: the classic board's `completed-game.mjs` checks `independent GET agrees with the display`
([D16](evidence/delve/D16-after-completed-game.txt)), and the supplied checker in all three rehearsals reports
`ok browser: subsequent GET agrees: won, score 10` ([D19](evidence/delve/D19-rehearse-success.txt)).
Rules run in .NET: every move goes `POST /actions` → `Rules.EvaluateMove` (unchanged library).
Screenshots: [25-daily-playing](evidence/delve/screenshots/25-daily-playing.png), [26-won-result](evidence/delve/screenshots/26-won-result.png), [28-lost](evidence/delve/screenshots/28-lost.png).

## 1.5 Action Rejections & Unchanged Storage

```bash
node scripts/delve-walkthrough.mjs http://127.0.0.1:5055 td-daily          # exit 0 (D06, daily board)
bash scripts/api-walkthrough.sh http://127.0.0.1:5055 td-demo              # exit 0 (D04, classic board)
```

| Kind | Request (requestId) | Status · code | Subsequent GET |
|---|---|---|---|
| Malformed | body `{` (`td-daily-06-malformed`) | `400 INVALID_REQUEST` | unchanged |
| Invalid input | direction `up` (`td-daily-08-bad-direction`) | `400 INVALID_REQUEST` | unchanged |
| Blocked move | east off the map from (8,8) (`td-daily-04-blocked`) | `409 ILLEGAL_ACTION` | unchanged |
| Blocked move (wall) | south into (1,1) on classic (`td-demo-04-wall`) | `409 ILLEGAL_ACTION` | unchanged |
| Illegal action | score before winning (`td-daily-10-score-early`) | `409 NOT_WON` | unchanged |
| Illegal action | par route while playing (`td-daily-11-route-early`) | `409 GAME_IN_PROGRESS` | unchanged |
| **After completion** | north after the win (`td-daily-46-after-win`) | `409 GAME_COMPLETE` | equals the won envelope |
| After completion | west after the win, classic (`td-demo-11-after-win`) | `409 GAME_COMPLETE` | unchanged |
| Duplicate / unsafe | second score (`td-daily-54-score-again`), name `<script>` (`td-daily-50-bad-name`) | `409 ALREADY_SUBMITTED`, `400` | leaderboard unchanged |

Every line also checks `requestId matches body and header`. Sample:
`HTTP 409 · X-Request-Id: td-daily-46-after-win` → `{"code":"GAME_COMPLETE","message":"Move rejected; confirmed state is unchanged.","requestId":"td-daily-46-after-win"}` → `-> ok GET unchanged after the completed-session action`.
**Authored tests:** the P5 and daily blocks in `project/Tests/Program.cs` (run by `run.py test` and the
pipeline: after-win 409 with matching requestId and an every-field GET, malformed on a completed session, NOT_WON, GAME_IN_PROGRESS,
ALREADY_SUBMITTED, NOT_RANKED), `scripts/delve-walkthrough.mjs`, and the browser tests (`completed-game.mjs`
sends an action straight to the API after the win). The same rejections pass through the released Service ([R10](evidence/delve/R10-candidate2-service-actions.txt)).

## 1.6 Retained Restart & Storage Semantics

```bash
python3 "$W5_PACKAGE/run.py" serve --source "$W5_ATTEMPT/project" --workspace "$W5_ATTEMPT/delve-runs/retained" --hint-mode success   # start 1
# create a daily session (2 moves), a practice session, a won daily + leaderboard entry; snapshot (D08); HARD STOP (D09)
python3 "$W5_PACKAGE/run.py" serve --source "$W5_ATTEMPT/project" --workspace "$W5_ATTEMPT/delve-runs/retained" --hint-mode success   # start 2, same command
```
Migration lines: start 1 `Applied migrations: 20261010222958_InitialSessions, 20261202090000_AddDailyScores`,
`Created new database`. Start 2 `No pending migrations. Applied: …`, `Reusing retained database …\game.db` ([D10](evidence/delve/D10-serve-retained-start2.txt)).
[D11](evidence/delve/D11-retained-after-restart.txt) compares every field for the three sessions. All three print `ok every field identical`, e.g.:
```
  same  sessionId            "5c9e7f683f7f47bf8a827fda089511ce" -> "5c9e7f683f7f47bf8a827fda089511ce"
  same  boardId              "daily-2026-12-10" -> "daily-2026-12-10"
  same  state.position       {"x":8,"y":6} -> {"x":8,"y":6}
  same  state.movesRemaining 37 -> 37
  same  state.collected      [] -> []
  same  state.status         "playing" -> "playing"
  ok   the pre-stop leaderboard entry is retained unchanged
```
The browser resumed the active ID from its link after the restart: `PASS reload-session resume check` ([D12](evidence/delve/D12-resume-after-restart.txt)).
**New game vs deleting storage** ([D23](evidence/delve/D23-new-game-vs-storage.txt)): New game = `POST /api/sessions`
→ `201`. Sessions went 28 → 29, Scores stayed 3, and older sessions still return `200`. Deleting `game.db` (+wal/shm) was **not**
done: it would erase every session and score, the next serve would say `Created new database`, and old IDs would be `404`.
Migration behaviour: the schema is applied only by `Api.dll --migrate`, and the new migration is additive (handover §8).
Phase 1 equivalent: [15-retained-after-restart](evidence/console/15-retained-after-restart.txt).
Limitation: HARD STOP (taskkill) instead of Ctrl+C. The release volume path is in §1.9.

## 1.7 Hint Modes & Authoritative State

Isolated runs, one new workspace per mode, on the current code:
```bash
python3 "$W5_PACKAGE/run.py" rehearse --source "$W5_ATTEMPT/project" --workspace "$W5_ATTEMPT/delve-runs/rehearse2-success"    --hint-mode success      # exit 0
python3 "$W5_PACKAGE/run.py" rehearse --source "$W5_ATTEMPT/project" --workspace "$W5_ATTEMPT/delve-runs/rehearse2-validation" --hint-mode validation   # exit 0
python3 "$W5_PACKAGE/run.py" rehearse --source "$W5_ATTEMPT/project" --workspace "$W5_ATTEMPT/delve-runs/rehearse2-timeout"    --hint-mode timeout      # exit 0
```

| Mode | requestId | source | Advice | Authority / mutation lines (each mode) |
|---|---|---|---|---|
| success (validated simulated hint) | `req-ebc2a897bd83` | `model` | east: "Simulated model: east moves you closer to the treasure." | `ok hint: direction is permitted from stored (1,0): east (forged (2,1) would give north)` · `ok hint: W3.07 envelope …` · `ok hint: hint did not change stored state (GET equals East envelope)` · `ok browser: hint did not move the player` |
| validation fallback | `req-cd25669637f5` | `fallback` | east: "Fallback (simulated model answer failed validation): …" | same four lines |
| timeout fallback | `req-6767e402296d` | `fallback` | east: "Fallback (simulated model timed out): …" | same four lines |

Authoritative stored state on the daily board: the body forged position (1,0) (the exit), score 9999 and 99 moves. The server advised
`north` from the stored (8,8), and `GET unchanged after the hint` ([D06](evidence/delve/D06-delve-walkthrough.txt)).
In the browser: `ok GET after the hint is unchanged (advice only)` ([D17](evidence/delve/D17-delve-showcase.txt)).
The advice is permitted under the rules (validated against the stored board), and a completed game gets `{"hint":null}` ([D04](evidence/delve/D04-api-walkthrough.txt)).
Hint process down (not a timeout) ([D20](evidence/delve/D20-hint-unavailable-503.txt)): `503 {"code":"HINT_UNAVAILABLE",…,"requestId":"td-hint-down-01"}`,
GET unchanged, `api.log` `Hint server unavailable for td-hint-down-01`, and play continues (`200`).
Limitation: simulated model only. The success heuristic is greedy and wall-blind (handover §5).

## 1.8 Human Hint Judgements & Failure Correlation

**Human judgements: PENDING.** [hint-judgements.md](hint-judgements.md) holds the three real hints above
(H1 success, H2 validation, H3 timeout), each with its own blank judgement table (fits state / permitted /
relevant / would follow / overall / judged by). They must be filled in by a person, separately from the
runtime checks. The phase 1 table in [w5-10-release-checklist.md](w5-10-release-checklist.md) was drafted with AI help and does not count.

**Failure correlation** (current code, real Loki + Grafana in Podman):
```bash
python3 "$W5_PACKAGE/run.py" telemetry --source "$W5_ATTEMPT/project" --workspace "$W5_ATTEMPT/delve-runs/telemetry"   # checks PASS; then HARD STOP + pod removed (D21)
W5_BROWSER_DIR="$W5_PACKAGE/browser" node project/browser-tests/save-failure-trace.mjs http://127.0.0.1:57309 --grafana http://127.0.0.1:62362 --shots evidence/delve/screenshots   # exit 0
```

| Hop | Record for `req-a09f8146c128` (browser *Fail next save*, daily board) |
|---|---|
| Page | `SAVE_FAILED: The dungeon shook and your move was not saved. You are still at (8,7) with 38 moves of oil; try the move again. (request req-a09f8146c128)` |
| Response | `500 {"code":"SAVE_FAILED", …, "requestId":"req-a09f8146c128"}` |
| `api.log` | `Warning Academy.Api.Errors "Save failed for req-a09f8146c128: Training failure injected after the write and before commit."`, then `"Game action req-a09f8146c128 completed 500 rejected 8284ef6f28973db69723e6d14a64d2ee"` |
| Span (`action-spans.jsonl`) | `game.action`, `spanStatus Error`, `boardKind daily`, `direction north`, `status 500`, `outcome rejected`, `traceId 8284ef6f…` |
| Grafana | Dashboard "Hint request evidence" filtered to the ID shows the record: [31-grafana-browser-save-failed.png](evidence/delve/screenshots/31-grafana-browser-save-failed.png) |
| Stored state | GET `{"position":{"x":8,"y":7},"movesRemaining":38,…,"status":"playing"}` = display. Nothing was committed |

Explanation: `X-Training-Failure: after-write` makes `SqliteStore.SaveAsync` throw after `SaveChangesAsync`
and before `CommitAsync`. Disposing the transaction rolls back, the error middleware maps the exception to `500 SAVE_FAILED`,
and the telemetry middleware wraps the error mapping, so the span records the final 500. The GET proves that nothing was committed.
The scripted check in the same run: `req-4d6b6709d80e`, `PASS request-filtered data-source check` ([D21](evidence/delve/D21-telemetry.txt)).
A second correlation, in the release runtime: `rel-c1-52-score` → `500 INTERNAL_ERROR` → container log
`Unhandled error for rel-c1-52-score … no such table: Scores` → GET still `won` ([R06](evidence/delve/R06-candidate1-diagnosis.txt)).

## 1.9 Release & Known-Good Recovery (LOCAL RECONCILE)

| Step | Command(s) | Exit | Identity / result | Log |
|---|---|---|---|---|
| Known-good preserved and running | `release.py sync` (config `e46dfab` selects `p5-candidate-a595fd4745d4`; passing `result.json` kept) | 0 | runtime `6c9409b0…`, `X-Lab-Release: p5-candidate`, check-006 PASS | [R01](evidence/delve/R01-known-good-baseline.txt), [R02](evidence/delve/R02-baseline-session.txt) |
| Owned change committed cleanly | `git add -A && git commit` in `release/source` → `1acd54c`; tree clean | 0 | diff `candidate1.patch` | – |
| Pipeline candidate 1 | `release.py pipeline` | 0 | `p5-delve-1acd54c93e24`, ID `fea1802a…`, OCI label = commit | [R03](evidence/delve/R03-pipeline-candidate1.txt) |
| Review + image selection + sync/check | `release.py select --image …1acd54c93e24`, `sync` | 0 / 0 | config `16748e5`; check-007 PASS | [R04](evidence/delve/R04-select-sync-candidate1.txt) |
| Service actions on candidate 1 | `node scripts/delve-walkthrough.mjs <svc> rel-c1` | **1** | leaderboard `500 INTERNAL_ERROR` (9 FAIL) → diagnosed `no such table: Scores` | [R05](evidence/delve/R05-candidate1-service-actions.txt), [R06](evidence/delve/R06-candidate1-diagnosis.txt) |
| **Restore known-good, database retained** | `release.py select --image p5-candidate-a595fd4745d4`, `sync` | 0 / 0 | config `21c2358`; runtime `6c9409b0…`; check-008 PASS; candidate-era and baseline sessions **byte-identical**; volume `academy-w5-rel-4826daef-data` still present | [R07](evidence/delve/R07-restore-known-good.txt) |
| Correction committed, pipeline candidate 2 | commit `97fedc6`; `release.py pipeline` | 0 | `p5-delve-97fedc651c53`, ID `6b13883c…` | [R08](evidence/delve/R08-pipeline-candidate2.txt) |
| Select + sync candidate 2 | `select`, `sync` | 0 / 0 | config `ddac87d`; OCI label `97fedc65…`; check-009 PASS | [R09](evidence/delve/R09-select-sync-candidate2.txt) |
| Service actions on candidate 2 | delve walkthrough `--leaderboard-down`, `api-walkthrough.sh`, `completed-game`, `reload-session`, `leaderboard-outage` | all 0 | earlier sessions identical | [R10](evidence/delve/R10-candidate2-service-actions.txt) |
| **Final release choice** | `release.py check` | 0 | **`p5-delve-97fedc651c53` @ `ddac87d`**, `/health` Healthy, check-010 PASS, prior session `35a51e06…` still equal | [R11](evidence/delve/R11-final-release-check.txt) |
| Runtime stopped after recording | `release.py stop` | 0 | volume `academy-w5-rel-4826daef-data` kept; `release.py sync` starts the final release again | [R12](evidence/delve/R12-stop-runtime.txt) |

Every sync's init container printed `No pending migrations. Applied: 20261010222958_InitialSessions` on the same
volume, so storage was never reset. **Why candidate 2 is the final choice:** it passes every supplied check
and every owned service action, play and storage are unaffected, and the one degraded feature (the leaderboard)
is now an explicit, traceable `503` with in-world UI instead of a `500`. Known-good stays one `select` + `sync` away.
**Release limitation:** the supplied adapter pins the migration init image to `known-good-6d000829afe2`, so `AddDailyScores`
is never applied in this runtime, and the leaderboard is closed there (live under `run.py`). Moving the migration image is
outside the P5 boundary (handover §8). Phase 1 release (`a595fd4`): [20–28 console logs](evidence/console/).

## 1.10 Handover & Peer Replay

[handover.md](handover.md) covers: §0 setup (including both package paths and a check line), §1 purpose and
controls, §2 architecture (browser → API/rules → storage; API → hint adapter; telemetry), §3 real API
request/response examples, §4 startup and test commands with expected exits, §5 hint modes and limits,
§6 identities, §7 storage/reset, §8 migrations and the release constraint, §9 release/restore commands and
image-vs-database recovery, §10 requestId diagnosis, and §11 limitations with owners. §4 also covers running the
current build as a container (`project/Dockerfile`), and [architecture.md](architecture.md) draws the §2 diagram.
**Peer replay by Decoded: PENDING.** Use [peer-replay.md](peer-replay.md) (10 replay steps with
command/exit/friction columns, plus a fixes table). Friction already found and fixed while writing it: the old handover
pointed `W5_PACKAGE` at a course-repo path that did not exist on the recording machine. §0 now uses generic
placeholders (no machine-specific paths) and a check line.

## 1.11 Individual Demonstration

**Missed until performed live, solo.** Prompts with exact commands and session IDs are in
[demonstration-notes.md](demonstration-notes.md): part of the playthrough, the owned diff and its expected
failure (D13), a rejected request traced to unchanged storage, the authoritative hint state, image recovery vs database
recovery, and the learner's own review decision. If a flow breaks at demo time: keep the error, name the unmet criterion, and show the diagnosis and
known-good restore (handover §9–§10).

## 1.12 Evidence Index & Individual Reflection

This file gives one entry per criterion, with commands, exits, sample responses, paths, limitations and labels.
Credential scan ([D24](evidence/delve/D24-credential-scan.txt)): no credentials, kubeconfig, keys or private environment records.
The two pattern matches are the supplied Namespace and Service manifests. Raw run logs contain this machine's local
Windows paths, and the release Git repositories record the local Git identity in commit metadata.

**Individual reflection: learner-01 must rewrite this in their own words before submission.** The facts
below are accurate. The wording of capability and next steps must be the learner's own.

| Prompt | Facts to build on | Learner's own words |
|---|---|---|
| What I can now do independently | Run the `run.py`/`release.py` sequences; read an ok/FAIL test log; trace a request ID through page → api.log → span → Grafana; explain why a restore does not touch the volume | _to write_ |
| Help received | The AI assistant Claude Code wrote and ran the phase 2 code, tests, release steps and these documents under learner-01's direction, and acted as the (simulated) reviewer. Supplied code is from the Week 5 package. No other people | _confirm or correct_ |
| Next practice need | Suggested: (1) write one Playwright check from memory; (2) explain the pinned migration image and propose a safe migration path; (3) repeat the release against classroom Argo CD | _choose and say why_ |

## 2.1 Core Loop & Playability

Loop: **read the map → plan a route → move (one request each) → gems/portal → win or run out of oil →
result vs par → retry, practice, or come back tomorrow**. Evidence from live play in the real page
([D17](evidence/delve/D17-delve-showcase.txt)): every accepted move renders the confirmed state and plays a step.
Gem pick-ups give a 3-note chime, a particle burst, a floating `+value` and a HUD slot that lights up. The last gem announces
"The portal is open". A win gives a fanfare, confetti and a star rating.
**Risk/reward:** the oil budget is par + 25 % (minimum 4). Matching par earns 3★, and the leaderboard ranks fewest moves. Hints are free
but greedy and can mislead, so trusting the oracle is itself a risk. **Replayability:** a new shared
dungeon every UTC day (countdown on the button), a streak chip, *Try again* on the same board, endless seeded practice
caves, *Share* (emoji result), and *Reveal par route* after the game.
Screenshots: [20-intro](evidence/delve/screenshots/20-intro-daily.png), [23-gem](evidence/delve/screenshots/23-gem-collected.png),
[24-portal](evidence/delve/screenshots/24-portal-open.png), [26-won](evidence/delve/screenshots/26-won-result.png), [27-leaderboard](evidence/delve/screenshots/27-score-posted-leaderboard.png).
Pending: the peer playtest ("one more run?") in [peer-replay.md §B](peer-replay.md).

## 2.2 Visual & Interaction Design

Cohesive dark-dungeon palette with gold accents, a lantern-oil meter with a par marker, gem slots, a status pill, and an SVG flame character.
Controls: arrows/WASD, swipe, tap a neighbouring tile, the d-pad, and **H** for a hint. State communication, each checked in a test:

| State | How it is shown | Evidence |
|---|---|---|
| Before play | Intro card: every gem, then the portal, within N moves; par chip | D17 line 1–2, screenshot 20 |
| Active play | Player sprite, trail, meter, HUD equal to GET | D17, screenshot 25 |
| Blocked / invalid | Board shake, bump sound, in-world line with code + request ID; state kept | D15, D17, [21-blocked-move](evidence/delve/screenshots/21-blocked-move.png) |
| Hint | Arrow on the board plus the glowing button; nothing moves | D17, [22-hint-arrow](evidence/delve/screenshots/22-hint-arrow.png) |
| Win / loss | Result card with stars, completed-game message (`role="status"`), moves disabled | D16, D17, screenshots 26, 28 |
| Outages | Oracle silent / leaderboard closed (calm violet styling, not alarm red) | D15, [32-release-leaderboard-closed](evidence/delve/screenshots/32-release-leaderboard-closed.png) |
| Small screen | 390×844 layout | [29-phone-won](evidence/delve/screenshots/29-phone-won.png) |

Accessibility touches: `aria-label`s on cells and buttons, `role="status"`/`role="alert"` live regions, `aria-pressed` on the sound toggle, and
`prefers-reduced-motion` turning off particles. Zero page errors across the showcase, in-world-errors and outage runs. Pending: peer feedback.

**Post-release build: 3D view and Neon Heist theme (POST-RELEASE BUILD).** The current page opens in a WebGL 3D view
(`Api/wwwroot/scene3d.js`, three.js r187, MIT, vendored in `wwwroot/vendor/`, no CDN). It uses an original Neon Heist
theme: walls are neon towers on a sunset island, gems sit in glass display cases, the exit is a getaway car that starts
up once every gem is taken, and the player is a heister whose lantern dims with the oil. Heat stars, police lights at low
oil, a minimap and a win/loss title card are presentation only. **V** or the *3D* button switches to the 2D board above,
and the choice is remembered (`localStorage` `delve:view`). Without WebGL the page stays in 2D. The DOM grid stays in the
page as the accessible board and the test surface, and a tapped tile is ray-picked and still sent as a move request.
No third-party game names, logos, characters or music are used.

| Check on the post-release build | Result | Evidence |
|---|---|---|
| HTTP integration tests (`run.py test`) | `PASS HTTP integration tests` | `delve-runs/webgl-test`, `heist-test`, `3d-test` (`tests.log`) |
| Rehearsal, three hint modes (tests + hint + supplied Chromium checker) | `PASS browser checks`, `exit 0` in every mode | `delve-runs/webgl-rehearse-*`, `heist-rehearse-*`, `3d-rehearse-*` (`rehearsal.json`, `browser.log`) |
| The 5 owned browser tests re-run on the new page | passed (recorded in [project-plan.md](project-plan.md) phase 2 log; no console log was kept) | – |
| Manual play, 3D view, container build (`project/Dockerfile` under Podman, `127.0.0.1:5055`), 2026-12-14 | Daily Delve #14 won at par: 32 of 40 moves used, score 110, all four gems (`t2, t4, t3, t1`), status `won`, completed-game message shown; radio on the built-in synth station | [33-3d-neon-heist-won](evidence/delve/screenshots/33-3d-neon-heist-won.png) (session `45578f7f0e1d4eaa97f4d867c2f0b37c`) |
| Same win, result view | "HEIST COMPLETE · +$110 · ★★★" title card with confetti; result card "Perfect run! You matched par." · `32 moves · par 32 · 110 gold`; *Post score*, *Share*, *Reveal par route* offered | [34-3d-heist-complete-result](evidence/delve/screenshots/34-3d-heist-complete-result.png) (page only, no browser chrome: **use this one on slides**) |
| Blocked move, 3D view, new daily session | South into a tower from (7,0): in-world line `ILLEGAL_ACTION: Solid rock blocks the way south. No oil was spent; try another way. (request …2b32acbe3641)`; HUD stays at (7,0), 40/40 oil, score 0, `playing`; leaderboard card `LIVE` (0 explorers, par 32) | [35-3d-blocked-move](evidence/delve/screenshots/35-3d-blocked-move.png) (crop the radio card before using it on slides: see §2.3) |
| Hint, 3D view, same session | **H** / *Ask the oracle* from the stored (7,0): `Hint (model): west - Simulated model: west moves you closer to the treasure.`, a glowing marker on the advised tile; HUD unchanged (40/40 oil, score 0, `playing`), so the hint is advice only | [36-3d-hint](evidence/delve/screenshots/36-3d-hint.png) (crop the radio card before using it on slides) |

Limitation: screenshots 20–32 show the 2D board of the released build. Screenshots 33–35 are the only 3D captures:
the win (33–34), a blocked move (35) and a hint (36). **3D screenshots of the outage notices are still PENDING**
(capture by hand, or with `delve-showcase.mjs --shots`). Screenshot 33 is a full-window capture that includes the
browser bookmarks bar and the Windows taskbar, so do not show it on screen.

## 2.3 Audio & Soundtrack Craft

All game sound is synthesised in `Api/wwwroot/fx.js` with Web Audio (no audio files are shipped). Each cue is tied to a
**server-confirmed** event:

| Event | Cue |
|---|---|
| Game start | rising sine sweep 180→520 Hz |
| Step (accepted move) | soft triangle thud, slightly randomised pitch |
| Blocked move | low square "bump" 110→55 Hz |
| Gem | 3-note bright chime (988/1319/1760 Hz) |
| Portal opens | 4-note rising triangle arpeggio |
| Low oil (≤ 3 moves) | short high tick |
| Hint | 2-note chime |
| Win | 7-note triangle fanfare |
| Loss | 4-note falling sawtooth |
| Toggle on | click |

Runtime proof ([D17](evidence/delve/D17-delve-showcase.txt), an oscillator probe that counts tones without altering them): `a start sound plays`,
`a bump sound plays for the blocked move`, `gem tN: a three-note chime plays` ×4, `a hint chime plays`, `a win fanfare plays (7 notes)`,
`with sound off a move plays no tone`, `no page errors during the whole run`. Usability: the 🔊 toggle (`aria-pressed`, remembered),
low gain (0.02–0.07), short cues (0.04–0.6 s), and one lazily created audio context, which the
browser keeps suspended until the player's first gesture (no autoplay error).

**Radio (POST-RELEASE BUILD).** **R** or 📻 turns on an opt-in radio, off by default. It plays, in order: (1) a local copy
of the song that the operator puts in `Api/wwwroot/audio/` (excluded by `.gitignore` and `.dockerignore`, so it is never
committed or built into an image); (2) YouTube's embedded player. Its result depends on YouTube, not on this code: on 2026-12-10 it refused with error 150
(embedding disabled), and on 2026-12-14 it played in the container build ([screenshot 35](evidence/delve/screenshots/35-3d-blocked-move.png), card "via YouTube"); (3) the built-in synth station (`fx.js` → `radio`), whose card also offers *Choose song file…*.
The radio never plays while game sound is off, and muting stops it.

Limitations: the released image has **effects only, no music**. The radio is checked only by scratch browser checks with a
generated test tone (recorded in [project-plan.md](project-plan.md)); playback of the real song file was not verified, and no
automated test covers the radio. A container built from `project/Dockerfile` has no song file, so it tries YouTube, then the synth
station (screenshot 33 shows the synth, screenshot 35 shows YouTube). **IP caution:** the page itself uses no third-party game
names, logos or characters, but YouTube's embedded player shows the song's official cover art, which carries a third-party
game's branding. Keep the radio card out of slides (or crop it), and prefer the synth station or your own licensed file in the demo.
Pending: peer feedback on fit and annoyance.

---

## Appendix: phase 1 evidence (2026-11-29, reference game, release `a595fd4`)

The phase 1 console logs `evidence/console/01–29`, screenshots `evidence/screenshots/01–07`, and workspaces
`project-http`, `before-browser`, `after-browser`, `final-rehearse-*`, `project-retained`, `project-telemetry` and `release/`
(checks 001–005) remain valid for what they covered: gaps 1–2 failing-before, the first known-good restore, and the first
Grafana correlation. Phase 2 re-ran every runtime criterion on the current game, and those runs are the ones cited above.
