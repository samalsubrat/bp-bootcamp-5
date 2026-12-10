# Individual demonstration notes (learner-01, solo; criterion 1.11)

These are prompts, **not evidence**: the live demonstration itself is the evidence. No partner narrates.
Setup as in [handover.md §0](handover.md#0-setup-once-per-terminal), then in terminal 1:

```bash
python3 "$W5_PACKAGE/run.py" serve --source "$W5_ATTEMPT/project" --workspace "$W5_ATTEMPT/delve-runs/demo-$(date +%H%M)" --hint-mode success
```

If anything breaks during the demonstration: **keep the error on screen**, say which criterion it leaves
unmet, diagnose it with the request ID (handover §10), and, if it is a release problem, show the
known-good restore (§9). Do not claim a pass from reading the code.

## 1. Part of the playthrough (about 3 min)

Open `http://127.0.0.1:5055/`. Press → to start today's dungeon. Walk into the edge or a wall and read
the in-world line aloud ("…No oil was spent… (request req-…)"). Press **H** and point at the arrow:
nothing moved. Collect a gem (chime, `+value`) and finish if time allows, or switch to **Classic** and play
East, East, South, South to *"You won with score 10!"* with the moves disabled. Reload the page: the
`#session=` link brings back the same session.

## 2. My owned code/test diff and its expected failure (about 4 min)

* Gap 3 code: `project/Api/wwwroot/app.js`, `inWorld()` and `showError()` (between `>>> P5 owned … gap 3` and `<<<`),
  the `refreshLeaderboard` catch block; `Api/Leaderboard.cs` `LeaderboardUnavailable` + `MissingTable`; `Api/Routes.cs` `LeaderboardDown`.
  Whole diff: [evidence/delve/candidate2-gap3.patch](evidence/delve/candidate2-gap3.patch).
* Test: `project/browser-tests/in-world-errors.mjs`. **Expected failure before the fix:** 14 FAIL lines, exit 1.
  The CODE + request-ID lines already passed, and the in-world wording and the leaderboard card failed
  ([D13](evidence/delve/D13-gap3-before-in-world-errors.txt)). After: exit 0 ([D15](evidence/delve/D15-gap3-after-in-world-errors.txt)).
* Be ready to explain why the test **keeps** `CODE` and `request <id>` in every line: the supplied
  checker reads `ILLEGAL_ACTION … request`, and diagnosis starts from that ID.
* Earlier gaps: `renderOutcome`/`syncControls` (gap 1) and `readSessionLink`/`loadStored` (gap 2), with failing-before logs `evidence/console/04-before-*`.

## 3. Trace a rejected request to unchanged storage (about 3 min)

```bash
B=http://127.0.0.1:5055
ID=$(curl -s -H 'Content-Type: application/json' -d '{"boardId":"reference"}' $B/api/sessions | grep -o '"sessionId":"[^"]*"' | cut -d'"' -f4)
curl -s -H 'Content-Type: application/json' -d '{"type":"move","direction":"east"}' $B/api/sessions/$ID/actions
curl -si -H 'Content-Type: application/json' -H 'X-Request-Id: demo-wall-1' -d '{"type":"move","direction":"south"}' $B/api/sessions/$ID/actions
grep demo-wall-1 "$W5_ATTEMPT/delve-runs/demo-<HHMM>/api.log"
curl -s $B/api/sessions/$ID          # same envelope as after East
```

Path: `Routes.Act` validates the body (400 if malformed) → `store.LoadAsync` → `BoardCatalog.Resolve` →
`rules.Apply` → the rule says `WALL` → `409 ILLEGAL_ACTION` is returned **before** `SaveAsync`, so
nothing is written. For `SAVE_FAILED`, the write happens inside a transaction that is never committed.

## 4. Authoritative hint state (about 2 min)

`Routes.Hint` loads the session from the store and passes `session.State` with the resolved board to
`HintClient`. The request body is never read. Proof: the daily walkthrough forged the exit position, score 9999 and 99 moves in the
body, and the advice was `north` from the stored (8,8) ([D06](evidence/delve/D06-delve-walkthrough.txt)). In every rehearsal:
"forged (2,1) would give north", but the server said east from the stored (1,0).

## 5. Image recovery versus database recovery (about 3 min)

On 2026-12-10, candidate 1 (`p5-delve-1acd54c93e24`) broke the leaderboard in the release runtime. Selecting
`p5-candidate-a595fd4745d4` and syncing (config `21c2358`) changed **which code runs**. It did **not** touch the
volume `academy-w5-rel-4826daef-data`: the candidate-era daily session `aa4eab7d…` was byte-identical after the restore
([R07](evidence/delve/R07-restore-known-good.txt)). Data recovery would be a separate decision (restore a copy of
`game.db` while stopped), and deleting storage is never a reset. Also explain the pinned migration image (handover §8):
the reason `Scores` never exists in that runtime.

## 6. My bounded review decision (about 2 min)

[review-note.md](review-note.md) Review 2 (simulated): trigger = deploy through `release.py`, then call the leaderboard →
`500 INTERNAL_ERROR` / `no such table: Scores` → correction = a clear `503 LEADERBOARD_UNAVAILABLE` plus in-world UI,
without touching the adapter → proving check = in-world-errors 14 FAIL → PASS, and the release walkthrough 500 → 503 →
decision: request correction, restore first, then accept `97fedc6` as final with the limitation recorded.
**Say in your own words whether you agree with that decision, and state honestly that the review was simulated.**
