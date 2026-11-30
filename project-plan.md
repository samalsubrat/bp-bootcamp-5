# P5 project plan

Team (synthetic IDs): `p5-team-a`: `learner-01` (single-learner team; no second author was available)
Starting source revision: course repository `SENG-2026` `main` at `f326fda`, integrated package
`assets/integrated-release/source`, prepared with `prepare.py 10`. Release workspace known-good source
commit: `6d000829afe2ab38d5b62bd065821ecfa58e916f`.
Known-good image (from a passing `result.json`): `localhost/academy-w5-api:known-good-6d000829afe2`
(imageId `62c2cabbf4f8abdb3264961e098138246400c47e7cd737884a80f57589343e8b`;
`release/pipeline-6d000829afe2ab38d5b62bd065821ecfa58e916f/result.json`)
Alternative-game adapter available from the facilitator? [ ] yes [x] **no**. Use the reference
integration; the P4 own-game library and fixtures remain a separate artefact and are **not** claimed as integrated.

## Agreed gaps (at most three; two agreed)

| # | Criterion (observable) | Owner | Timebox | Evidence path | Failing/incomplete observation BEFORE (command + output) |
|---|---|---|---|---|---|
| 1 | **Completed game is clear and cannot change.** After a confirmed win or loss, the page shows a completed-game message (`#game-over`, `role="status"`) with the result, the score and "New game" guidance. All four move buttons are disabled; New game and Load session stay enabled. An action sent straight to the API after completion returns `409 GAME_COMPLETE` with the sent requestId, and an independent GET equals the completed envelope. | learner-01 | 90 min (Thu 30–120) | `browser-tests/completed-game.mjs`; [04-before-completed-game.txt](evidence/console/04-before-completed-game.txt) → [06-after-completed-game.txt](evidence/console/06-after-completed-game.txt), [11-after-correction-completed-game.txt](evidence/console/11-after-correction-completed-game.txt), [25-candidate-service-actions.txt](evidence/console/25-candidate-service-actions.txt); [screenshot](evidence/screenshots/03-won-completed-message-moves-disabled.png) | `W5_BROWSER_DIR="$W5_PACKAGE/browser" node browser-tests/completed-game.mjs http://127.0.0.1:5055` against the unchanged page: 7 FAIL lines, exit 1, including `FAIL completed-game: completed-game message says "You won" with score 10 ((not shown))` and `FAIL completed-game: all four move buttons disabled after the win ([false,false,false,false])` |
| 2 | **Reload resumes the stored session.** The address bar carries `#session=<id>`. Reloading the page, or opening that link in a fresh browser context, shows the same session ID and a display equal to an independent GET. An unknown ID shows `NOT_FOUND` with a request ID and New game guidance, renders no state, and clears the link. | learner-01 | 60 min (Fri 0–60) | `browser-tests/reload-session.mjs`; [04-before-reload-session.txt](evidence/console/04-before-reload-session.txt) → [06-after-reload-session.txt](evidence/console/06-after-reload-session.txt), [11-after-correction-reload-session.txt](evidence/console/11-after-correction-reload-session.txt), [15-retained-after-restart.txt](evidence/console/15-retained-after-restart.txt) | `W5_BROWSER_DIR="$W5_PACKAGE/browser" node browser-tests/reload-session.mjs http://127.0.0.1:5055` against the unchanged page: 8 FAIL lines, exit 1, including `FAIL reload-session: after reload the display equals the confirmed state ({"position":"-","moves":"-","score":"-","collected":"-","status":"-"})` |
| 3 | Not used. Scope was kept to two gaps. The HTTP block below supports both gaps and acceptance criterion 2. | – | – | – | – |

At least one gap is a user-visible completion/error/reload improvement with a meaningful automated
acceptance test: **both are**. Exact test commands and their expected failure before implementation:

```
# terminal 1 (serves the page; the before-run used workspace before-browser)
python3 "$W5_PACKAGE/run.py" serve --source "$W5_ATTEMPT/project" --workspace "$W5_ATTEMPT/before-browser" --hint-mode success
# terminal 2, from $W5_ATTEMPT/project
W5_BROWSER_DIR="$W5_PACKAGE/browser" node browser-tests/completed-game.mjs http://127.0.0.1:5055
#   expected before: FAIL on the completed-game message (4 lines) and disabled moves (3 lines); the server
#   409 GAME_COMPLETE lines already pass (supplied rule). Exit 1.
W5_BROWSER_DIR="$W5_PACKAGE/browser" node browser-tests/reload-session.mjs http://127.0.0.1:5055
#   expected before: FAIL on #session link, reload display/ID, fresh-context link and unknown-ID guidance. Exit 1.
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
