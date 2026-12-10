# Review notes (PR style) · P5 owned changes

Two bounded reviews. **Review 2** (below Review 1) covers the Treasure Delve diff and is the one for the current release.

## Review 1 · gaps 1–2 on the reference game (2026-11-29)

Review type: [ ] real peer review   [x] **SIMULATED review**. No second learner was available. The
review was carried out by the AI assistant (Claude Code) acting as reviewer on learner-01's working copy,
before the change was committed. learner-01 owns the final decision and restates it at the individual
demonstration.
Reviewer (synthetic ID): `reviewer-sim`   Author: `learner-01`   Written before the correction, 2026-11-29 22:04 (IST)

| Field | Review |
|---|---|
| Change under review (files, commit) | Working copy of `project/` before commit `a595fd4` (release source): `Api/wwwroot/app.js`, `index.html`, `styles.css`, `browser-tests/*.mjs`, `Tests/Program.cs` (P5 block). Full diff: [evidence/owned-change.patch](evidence/owned-change.patch) |
| Trigger (what input exposes the problem) | Opening the page with a malformed session link: `http://127.0.0.1:5055/#session=%E0%A4%A` (a truncated percent-escape, for example a link that was cut off when copied) |
| Changed behaviour (observed) | `readSessionLink()` calls `decodeURIComponent` at module top level. It throws `URIError: URI malformed`, so `app.js` stops before any handler is attached. The page renders no board (`cells rendered: 0`), and New game does nothing (position stays `-`). The page is unusable until the user edits the address bar by hand. Evidence: [07-review-probe-malformed-link-before-fix.txt](evidence/console/07-review-probe-malformed-link-before-fix.txt) |
| Contract reference | P5 brief: a *user-visible completion/error/reload improvement* must not introduce a new failure. The supplied page logic says errors are "recoverable: the previous confirmed state stays on screen" (`app.js`). The client only ever holds the session ID; state comes from the API (`GET /api/sessions/{id}`). |
| Exact correction requested | In `readSessionLink()`, wrap `decodeURIComponent(match[1])` in `try`/`catch` and return `null` on failure. The first `render()` then rewrites the address bar from the (empty) confirmed session, which clears the bad link. No other behaviour changes. |
| Check that will show the correction works | A regression check added to `browser-tests/reload-session.mjs`: a malformed link still renders the board with no page errors, the link is cleared, and New game works. Run it against the build **before** the correction (must FAIL), then after (must PASS). |
| Test evidence | Before correction: [07-review-check-before-correction.txt](evidence/console/07-review-check-before-correction.txt): `FAIL reload-session: a malformed #session link still renders the board without page errors (URIError: URI malformed)`, exit 1. After: [11-after-correction-reload-session.txt](evidence/console/11-after-correction-reload-session.txt): all `ok`, `PASS reload-session browser test`, exit 0. Pipeline for the committed change: `release/pipeline-a595fd4745d47eee234448345c5adeb40c2061e8/result.json`, `"passed": true` |
| Decision | [ ] accept as submitted   [x] **request correction** → correction applied and rechecked → **accept** |

Recheck of the corrected diff (the correction hunk in `Api/wwwroot/app.js`, included in commit `a595fd4`):

```diff
 function readSessionLink() {
   const match = /^#session=([^&]+)$/.exec(window.location.hash);
-  return match ? decodeURIComponent(match[1]) : null;
+  if (!match) return null;
+  try {
+    return decodeURIComponent(match[1]);
+  } catch {
+    return null; // review correction: a malformed escape (URIError) must not stop the page loading
+  }
 }
```

## Rest of the bounded review (no correction needed)

| Checked | Result |
|---|---|
| Server authority | No route, rule, store or migration changed. The page still renders only confirmed envelopes; the link carries only the ID, and the state comes from `GET`. |
| Completed-game protection | Disabled buttons are a usability aid only. The server rejection (`409 GAME_COMPLETE`) is proven separately, by a direct API call in the browser test and by `Tests/Program.cs`. |
| Control state | Busy state and completion share one function (`syncControls`), so the Hint handler's `setBusy(false)` cannot re-enable moves on a completed game. |
| Supplied checker compatibility | `run.py rehearse` (supplied `rehearse.mjs`) still passes in all three hint modes: [09-final-rehearse-*.txt](evidence/console/) |
| Tests are deterministic | Each test creates its own session. The HTTP test sends fixed `X-Request-Id` values, and every rejection is followed by an independent `GET`. |
| Accepted minor point | Loading an unknown ID while another session is on screen shows "Choose New game to start again"; the displayed session also stays usable. This is accepted as wording: the message is still accurate and nothing is lost. |
| Accepted limitation | The `#session=` link works as a bearer link: anyone with it can play that session. The API already accepted any caller with the ID, and authentication is out of P5 scope. This is recorded in the handover limitations. |

Swap: no second author, so there was no swap. learner-01 explains the whole request path, and this
decision, at the individual demonstration.

---

## Review 2 · Treasure Delve diff, release candidate 1 (2026-12-10)

Review type: [ ] real peer review   [x] **SIMULATED review**. There was again no second learner, so no swap
was possible. The AI assistant (Claude Code) acted as reviewer of the "swapped" diff, meaning the diff as
another team would receive it: release commit `1acd54c` against known-good `a595fd4`. learner-01 owns the
decision and restates it at the demonstration.
Reviewer (synthetic ID): `reviewer-sim` · Author: `learner-01` · Diff: [evidence/delve/candidate1.patch](evidence/delve/candidate1.patch) (5,540 lines)

| Field | Review |
|---|---|
| Change under review | Treasure Delve: `Boards.cs` (generated boards + solver), `Leaderboard.cs` + migration `AddDailyScores`, new routes (`/api/daily`, `/score`, `/leaderboard`, `/solution`), redesigned page and `fx.js`, the HTTP test block, and release label `p5-delve` |
| Trigger (input that exposes the problem) | Deploy the diff **through the supplied release workflow**: `release.py select` + `sync` ([R04](evidence/delve/R04-select-sync-candidate1.txt)), then win today's dungeon and `POST /api/sessions/<id>/score` (or just open the page, which reads `GET /api/leaderboard/<daily>`) |
| Changed behaviour (observed) | The supplied check still passes, but every leaderboard call returns **`500 INTERNAL_ERROR` "Unexpected server error."** (9 FAIL lines in [R05](evidence/delve/R05-candidate1-service-actions.txt); `rel-c1-52-score` etc.). Root cause in the container log: `SqliteException: no such table: Scores` (24 occurrences, [R06](evidence/delve/R06-candidate1-diagnosis.txt)). The init container ran the **pinned** migration image `known-good-6d000829afe2`, which only knows `InitialSessions`. In the browser, the leaderboard card silently shows nothing (`catch {}` in `refreshLeaderboard`), and *Post score* shows the raw `INTERNAL_ERROR` |
| Also observed on the same diff | Rejected moves show the raw server sentence ("Move rejected; confirmed state is unchanged.") with no direction and no reassurance. *SAVE_FAILED* and *HINT_UNAVAILABLE* are worded the same way. Not wrong, but not player-facing |
| Contract reference | The supplied adapter: "The schema, migration init step and retained volume are never changed" (`release.py` docstring). The supplied page rule: errors are recoverable and keep the confirmed state. Every error carries `{code, message, requestId}`. The P5 boundary: no new databases, and unverified integration is never claimed |
| Exact correction requested | (1) In `SqliteLeaderboard`, translate **only** SQLite error 1 "no such table: Scores" into a `LeaderboardUnavailable` exception. Every other error must still be a 500. (2) In the `/score` and `/leaderboard` routes, map it to **`503 LEADERBOARD_UNAVAILABLE`** with the requestId and a warning log line. No write happens. (3) On the page, show the card as *closed* with the request ID instead of going silent. Word every failure in-world (what happened, what is safe, what to do next) while **keeping `CODE` and `request <id>`**, because the supplied checker and the diagnosis path depend on them. (4) Do not touch the migration image or the release adapter, and record the limitation |
| Check that will show the correction works | Written before the fix: `browser-tests/in-world-errors.mjs`, which **failed with 14 FAIL lines, exit 1** on the unchanged code ([D13](evidence/delve/D13-gap3-before-in-world-errors.txt)). After the fix it **passes, exit 0** ([D15](evidence/delve/D15-gap3-after-in-world-errors.txt)). In the real release runtime, the same daily walkthrough went from `500` (R05) to **`503 LEADERBOARD_UNAVAILABLE`, exit 0** with `--leaderboard-down`, and `leaderboard-outage.mjs` passes ([R10](evidence/delve/R10-candidate2-service-actions.txt)) |
| Regression evidence | `run.py test` and the three rehearsals pass on the corrected code ([D18](evidence/delve/D18-integration-test-after.txt), [D19](evidence/delve/D19-rehearse-success.txt)), as do completed-game, reload-session and showcase ([D16](evidence/delve/D16-after-completed-game.txt), [D17](evidence/delve/D17-delve-showcase.txt)). Pipeline for `97fedc6`: `release/pipeline-97fedc65…/result.json` `"passed": true` |
| Decision | [ ] accept as submitted   [x] **request correction** → restore known-good first ([R07](evidence/delve/R07-restore-known-good.txt)) → correction committed as `97fedc6` → rechecked → **accept as the final release, with the leaderboard limitation recorded** |

Rest of the bounded review (no correction needed):

| Checked | Result |
|---|---|
| Server authority for scores | `/score` reads `movesUsed` and `score` from the **stored** session. The forged body `{movesUsed:1, score:99999}` was ignored (D06). Only `won` daily sessions are ranked, and there is one entry per session (`ALREADY_SUBMITTED`) |
| Par cannot leak mid-game | `/solution` returns `409 GAME_IN_PROGRESS` while playing. `/api/boards/{id}/info` has no route. Future daily boards return 404 |
| Rules unchanged | `Rules/` is untouched. Generated boards are ordinary `Board` records, and fixture parity still passes |
| Determinism | The test project solves the daily board independently (BFS) and agrees with the server's par (31 = 31) |
| XSS | Leaderboard names are validated server-side (`^[\p{L}\p{N} _.\-]{1,16}$`) and rendered with `textContent` |
| Additive migration | `AddDailyScores` creates `Scores` and does not alter `Sessions`. Old sessions were byte-identical across both deploys and the restore |
| Out-of-boundary files | `Dockerfile`, `deploy/` (cloud single-container image, Grafana Cloud bridge) are included in the source tree but not used by the P5 release. They are recorded as extras, hold no credentials, and are not claimed as evidence |
| Accepted limitation | The leaderboard stays closed in the release runtime until a facilitator decides about the migration image |
