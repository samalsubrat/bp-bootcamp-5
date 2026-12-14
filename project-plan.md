# P5 project plan

Team (synthetic IDs): `p5-team-a`: `learner-01` (single-learner team; no second author was available)

**Starting source revisions**

| Phase | Revision recorded at the start | Where |
|---|---|---|
| Phase 1, gaps 1–2 (2026-11-29) | Course repository `SENG-2026` `main` at `f326fda`; integrated package `assets/integrated-release/source` prepared with `prepare.py 10`; release known-good `6d000829afe2ab38d5b62bd065821ecfa58e916f` | `release/source` commit `6d00082` |
| Phase 2, Treasure Delve + gap 3 (2026-12-10) | This repository at **`2a45471`** (branch `feature/daily-challenge-ui`, clean tree); release known-good for this cycle = the phase 1 final release `a595fd4745d47eee234448345c5adeb40c2061e8` (image `localhost/academy-w5-api:p5-candidate-a595fd4745d4`, ID `6c9409b06ea1…`, configuration `e46dfab`) | [R01](evidence/delve/R01-known-good-baseline.txt) |

Original known-good image (from a passing `result.json`): `localhost/academy-w5-api:known-good-6d000829afe2`
(imageId `62c2cabbf4f8abdb3264961e098138246400c47e7cd737884a80f57589343e8b`;
`release/pipeline-6d000829afe2ab38d5b62bd065821ecfa58e916f/result.json`)
Alternative-game adapter available from the facilitator? [ ] yes [x] **no**. The game is built **on** the
reference integration: the same API, rules library, store, hint adapter and telemetry. It adds generated
boards and a leaderboard behind the same contract (see "Scope boundary" below).

## Scope boundary (what stays inside the Week 5 integration)

| Kept | How |
|---|---|
| No authentication, no multiplayer | Single-player sessions; the leaderboard is an asynchronous score list, not multiplayer play |
| No new database | `Scores` is a table in the **same** SQLite database, added by an explicit additive migration |
| No new model provider | The hint path is unchanged: the supplied simulated hint server in three modes |
| No new platform, no live credentials | The release is the supplied `release.py` adapter in labelled LOCAL RECONCILE mode. `project/Dockerfile` and `project/deploy/` (a single-container image and a Grafana Cloud bridge, added 2026-12-02) are **extras outside the P5 boundary**: not used for any P5 evidence, and they hold no credentials (environment-variable names only) |
| Rules authority | `Rules/` is unchanged; generated boards are ordinary `Board` records decided by the same `Rules.EvaluateMove` |

## Agreed gaps (at most three; three agreed)

| # | Criterion (observable) | Owner | Timebox | Evidence path | Failing/incomplete observation BEFORE (command + output) |
|---|---|---|---|---|---|
| 1 | **Completed game is clear and cannot change.** After a confirmed win or loss, the page shows a completed-game message (`#game-over`, `role="status"`) with the result, the score and "New game" guidance. All four move buttons are disabled; New game and Load session stay enabled. An action sent straight to the API after completion returns `409 GAME_COMPLETE` with the sent requestId, and an independent GET equals the completed envelope. | learner-01 | 90 min (Thu 30–120) | `browser-tests/completed-game.mjs`; [04-before-completed-game.txt](evidence/console/04-before-completed-game.txt) → [06-after-completed-game.txt](evidence/console/06-after-completed-game.txt), [11-after-correction-completed-game.txt](evidence/console/11-after-correction-completed-game.txt), [25-candidate-service-actions.txt](evidence/console/25-candidate-service-actions.txt); [screenshot](evidence/screenshots/03-won-completed-message-moves-disabled.png) | `W5_BROWSER_DIR="$W5_PACKAGE/browser" node browser-tests/completed-game.mjs http://127.0.0.1:5055` against the unchanged page: 7 FAIL lines, exit 1, including `FAIL completed-game: completed-game message says "You won" with score 10 ((not shown))` and `FAIL completed-game: all four move buttons disabled after the win ([false,false,false,false])` |
| 2 | **Reload resumes the stored session.** The address bar carries `#session=<id>`. Reloading the page, or opening that link in a fresh browser context, shows the same session ID and a display equal to an independent GET. An unknown ID shows `NOT_FOUND` with a request ID and New game guidance, renders no state, and clears the link. | learner-01 | 60 min (Fri 0–60) | `browser-tests/reload-session.mjs`; [04-before-reload-session.txt](evidence/console/04-before-reload-session.txt) → [06-after-reload-session.txt](evidence/console/06-after-reload-session.txt), [11-after-correction-reload-session.txt](evidence/console/11-after-correction-reload-session.txt), [15-retained-after-restart.txt](evidence/console/15-retained-after-restart.txt) | `W5_BROWSER_DIR="$W5_PACKAGE/browser" node browser-tests/reload-session.mjs http://127.0.0.1:5055` against the unchanged page: 8 FAIL lines, exit 1, including `FAIL reload-session: after reload the display equals the confirmed state ({"position":"-","moves":"-","score":"-","collected":"-","status":"-"})` |
| 3 | **Failures explain themselves, and the leaderboard outage is clear.** (Agreed 2026-12-10 from the rehearsal of the Treasure Delve diff: R05/R06 and the showcase screenshot of a raw blocked-move message.) A blocked move, a save failure, a hint outage and a leaderboard outage each say what happened in-world, what is safe and what to do next, and keep `CODE` + `request <id>`. The display keeps the confirmed state. A server without the `Scores` table answers `503 LEADERBOARD_UNAVAILABLE` (never `500`), and the leaderboard card says it is closed instead of going silent. | learner-01 | 90 min (Thu 2026-12-10, 19:00–20:30 IST) | `browser-tests/in-world-errors.mjs`; [D13](evidence/delve/D13-gap3-before-in-world-errors.txt) → [D15](evidence/delve/D15-gap3-after-in-world-errors.txt); release: [R05](evidence/delve/R05-candidate1-service-actions.txt) → [R10](evidence/delve/R10-candidate2-service-actions.txt) | `W5_BROWSER_DIR="$W5_PACKAGE/browser" node browser-tests/in-world-errors.mjs http://127.0.0.1:5055` against the unchanged page (`2a45471`): **14 FAIL lines, exit 1**, e.g. `FAIL in-world-errors: rock: says no oil (move) was spent` and `FAIL in-world-errors: leaderboard: the card says it is unavailable (Leaderboard LIVE)`. Release candidate 1: `rel-c1-52-score` → `500 INTERNAL_ERROR` |

At least one gap is a user-visible completion/error/reload improvement with a meaningful automated
acceptance test: **all three are** (completion, reload, error). Exact test commands and their expected failure before implementation:

```
# terminal 1 (serves the page; the before-run used workspace before-browser)
python3 "$W5_PACKAGE/run.py" serve --source "$W5_ATTEMPT/project" --workspace "$W5_ATTEMPT/before-browser" --hint-mode success
# terminal 2, from $W5_ATTEMPT/project
W5_BROWSER_DIR="$W5_PACKAGE/browser" node browser-tests/completed-game.mjs http://127.0.0.1:5055
#   expected before: FAIL on the completed-game message (4 lines) and disabled moves (3 lines); the server
#   409 GAME_COMPLETE lines already pass (supplied rule). Exit 1.
W5_BROWSER_DIR="$W5_PACKAGE/browser" node browser-tests/reload-session.mjs http://127.0.0.1:5055
#   expected before: FAIL on #session link, reload display/ID, fresh-context link and unknown-ID guidance. Exit 1.

# gap 3 (2026-12-10; serve = delve-runs/retained, unchanged page at 2a45471), from $W5_ATTEMPT/project
W5_BROWSER_DIR="$W5_PACKAGE/browser" node browser-tests/in-world-errors.mjs http://127.0.0.1:5055
#   expected before: FAIL on every in-world line (rock/edge/save/hint wording, leaderboard card); the
#   CODE + request-ID lines and "display keeps the confirmed state" already pass. Exit 1. (Actual: 14 FAIL.)
```

Supporting HTTP test (owned block in `Tests/Program.cs`, run by `run.py test` and by the release
pipeline). It covers a win via East/East/South/South (equals F06), an action after the win
(`409 GAME_COMPLETE`, body and header requestId `p5-http-after-win`), malformed JSON on a completed
session (400), a loss after six moves, an action after the loss (409), and an unknown session (`404 NOT_FOUND`).
Each rejection is followed by an independent GET. **It already passes on the unchanged API**
([05-owned-http-before.txt](evidence/console/05-owned-http-before.txt)) because the rules are supplied.
It is a regression guard for acceptance criterion 2, not the failing-before test for either gap.

## Individual contributions

| Learner | Owned code/test/review contribution | Supplied code it builds on | Help received |
|---|---|---|---|
| learner-01 | **Code:** `Api/wwwroot/app.js` (`readSessionLink`, `writeSessionLink`, `renderOutcome`, `syncControls`, `loadStored`, startup resume), `index.html` (`#game-over`), `styles.css`, release label `p5-candidate` in `Api/Program.cs`. **Tests:** `browser-tests/support.mjs`, `completed-game.mjs`, `reload-session.mjs`, and the P5 block in `Tests/Program.cs`. **Review:** [review-note.md](review-note.md) (simulated; one correction). **Tooling:** [scripts/api-walkthrough.sh](scripts/api-walkthrough.sh) | Week 5 integrated package: C# rules, routes, SQLite store and transaction, explicit migration, hint server and HintClient, telemetry middleware, page/client, `run.py`, `release.py`, supplied Chromium checker `rehearse.mjs` | The AI assistant Claude Code drafted and executed the code, tests, runs and these documents under learner-01's direction. Facilitator setup was done locally (Playwright `npm ci` + Chromium; `podman machine start`). No other people. |
| learner-01 (phase 2) | **Game:** Treasure Delve (`Api/Boards.cs`, `Leaderboard.cs`, migration `AddDailyScores`, `GameEvents.cs`, the daily routes in `Routes.cs`, the redesigned `wwwroot/` incl. `fx.js`, the daily block in `Tests/Program.cs`). **Gap 3:** `inWorld`/`showError` in `app.js`, the leaderboard card notice, `NETWORK_ERROR` in `client.js`, `LeaderboardUnavailable` + 503 mapping in `Leaderboard.cs`/`Routes.cs`, release label `p5-delve`. **Tests:** `in-world-errors.mjs` (test-first), `leaderboard-outage.mjs`, `delve-showcase.mjs`, `save-failure-trace.mjs`, solver/audio helpers in `support.mjs`, `scripts/delve-walkthrough.mjs`. **Review:** review-note.md Review 2 (simulated). **Release:** candidate 1 → restore → candidate 2 | Same as above, plus the phase 1 changes | The AI assistant Claude Code wrote and ran the phase 2 code, tests, release and documents under learner-01's direction (the Treasure Delve game commits of 2026-12-02 are learner-01's, with assistance). No other people. |

## Milestone log (540 minutes)

The work was done in one continuous assisted session on 2026-11-29 (IST), not over the Thursday/Friday
timetable. "Actual" gives the real clock times, taken from the evidence file timestamps.

| Milestone | Planned end | Actual (2026-11-29 IST) | Output path | Renegotiated? |
|---|---|---|---|---|
| Scope from rehearsal | Thu 30 | 21:56–21:59 | [01–03 console logs](evidence/console/), [w5-10-release-checklist.md](w5-10-release-checklist.md), this plan | No |
| Complete one user flow | Thu 120 | 22:00–22:03 | `browser-tests/`, [04-before-*](evidence/console/), [06-after-*](evidence/console/) | No |
| Integrate and review | Thu 180 | 22:04–22:06 | [review-note.md](review-note.md), [07-*](evidence/console/), [08-integrated-test.txt](evidence/console/08-integrated-test.txt) | No |
| Close remaining agreed gaps | Fri 90 | 22:05–22:07 | [09-final-rehearse-*](evidence/console/), [11-*](evidence/console/), [12-api-walkthrough.txt](evidence/console/12-api-walkthrough.txt) | No |
| Diagnose and rehearse recovery | Fri 150 | 22:06–22:09 | [13–19 console logs](evidence/console/), [screenshots 05–07](evidence/screenshots/) | No |
| Release through prepared workflow | Fri 210 | 22:09–22:12 | [20–28 console logs](evidence/console/), `release/` | No (LOCAL RECONCILE: no classroom variables) |
| Handover and peer replay | Fri 270 | Handover written 22:13+; **peer replay not yet done** | [handover.md](handover.md) | Pending: needs a peer from another team |
| Demonstrate individually | Fri 330 | **Pending (live, learner-01)** | Talking points: [demonstration-notes.md](demonstration-notes.md) | – |
| Repair blockers and reflect | Fri 360 | Evidence index completed; revisit plan written | [evidence-index.md](evidence-index.md) | – |

### Phase 2 milestone log (2026-12-10, one assisted session; times from evidence files, UTC, IST = UTC+5:30)

| Milestone | Actual (UTC) | Output path | Renegotiated? |
|---|---|---|---|
| Re-baseline the current game (tests, browser, rehearsals, walkthroughs) | 13:20–13:34 | [D01–D08](evidence/delve/) | No |
| Retained restart (hard stop, same command) | 13:34–13:37 | [D08–D12](evidence/delve/) | No (Ctrl+C was not deliverable to the detached console, so a hard kill was used and labelled) |
| Gap 3 agreed and failing-before run | 13:37–13:38 | [D13](evidence/delve/D13-gap3-before-in-world-errors.txt) | Gap 3 added (now 3 of 3 allowed) |
| Release cycle: known-good up, candidate 1, diagnosis, restore | 13:38–13:41 | [R01–R07](evidence/delve/) | No |
| Gap 3 implemented, passing-after run and regressions | 13:41–13:43 | [D14–D20](evidence/delve/) | No |
| Telemetry / Grafana correlation | 13:42–13:44 | [D21–D22](evidence/delve/), screenshot 31 | No |
| Candidate 2 release, service actions, final check | 13:44–13:46 | [R08–R11](evidence/delve/) | No |
| Storage semantics, credential scan, documents | 13:46+ | [D23](evidence/delve/D23-new-game-vs-storage.txt), [D24](evidence/delve/D24-credential-scan.txt), handover, evidence index | – |
| 3D dungeon view and wireframe layout (presentation only; after the final release) | first CSS pass ends 14:07; WebGL rebuild ends 14:34 (clock time) | `delve-runs/webgl-rehearse-{success,validation,timeout}/rehearsal.json`, `delve-runs/webgl-test` | Not a gap: no API or state change. It adds three.js (MIT, vendored) as a browser rendering library, not a new platform or service. Rehearsal (3 hint modes), `run.py test`, the supplied checker and 5 browser tests passed. `leaderboard-outage` fails against a live leaderboard by design. One test-facing change: `#stage.shake` now stays until the next request (it was 380 ms). It needs a new release cycle to reach the released image |
| Neon Heist theme (presentation only; after the final release) | ends 14:56 (clock time) | `delve-runs/heist-rehearse-{success,validation,timeout}/rehearsal.json`, `delve-runs/heist-test` | Not a gap: no API or state change. It is an original theme, inspired by the crime-caper genre but with no third-party game IP. It adds a sunset island city, gem display cases, a getaway car as the exit, heat stars, police lights, a minimap, a title card, adaptive render quality and an opt-in synthesised radio. Copy keeps the phrases the tests check. The result title is no longer upper-cased by CSS, because the tests read `innerText`. Rehearsal (3 hint modes), `run.py test`, the supplied checker and 5 browser tests passed. Evidence for 2.3 (audio) still describes the released build, which has no music |
| Radio song request (presentation only; after the final release) | 2026-12-10 | Scratch browser checks on a local `run.py serve`: a file in `wwwroot/audio`, a file picked from disk, and no file with YouTube blocked; 5 browser tests re-run and passed | Not a gap: no API or state change. YouTube refuses to embed the song (error 150), so the radio plays a local copy that the operator supplies. That copy is never committed or built into the image. Without one, the radio tries YouTube, then the synth, which offers a file picker. Checked with a generated test tone. Not verified: the real song file, because none is in the repo |
| Peer replay (Decoded) | **Pending** | [peer-replay.md](peer-replay.md) | – |
| Human hint judgements | **Pending** | [hint-judgements.md](hint-judgements.md) | – |
| Individual demonstration | **Pending (live)** | [demonstration-notes.md](demonstration-notes.md) | – |
