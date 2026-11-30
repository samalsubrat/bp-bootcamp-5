# Review note (PR style) · P5 owned change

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
