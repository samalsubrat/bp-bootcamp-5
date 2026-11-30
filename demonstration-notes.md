# Individual demonstration notes (learner-01)

These are prompts for the live demonstration (Fri 270–330). They are **not** evidence; the demonstration
itself is. Start one terminal with the setup variables from [handover.md](handover.md), then run:

```bash
python3 "$W5_PACKAGE/run.py" serve --source "$W5_ATTEMPT/project" --workspace "$W5_ATTEMPT/demo-$(date +%H%M)" --hint-mode success
```

## 1. Part of the playthrough (about 3 min)

Open `http://127.0.0.1:5055/`, then: New game → East → South (rejected: `ILLEGAL_ACTION (request …)`,
display unchanged) → Hint (east, source `model`, no movement) → East, South, South → **"You won with
score 10!"** with the four move buttons disabled. Reload the page: the same session comes back from the
`#session=` link.

## 2. My owned code/test diff and its expected failure (about 4 min)

* Code: `project/Api/wwwroot/app.js`, the blocks between `>>> P5 owned` and `<<< P5 owned`:
  `renderOutcome` and `syncControls` (gap 1); `readSessionLink`, `writeSessionLink`, `loadStored` and the
  startup resume (gap 2). Also `index.html` `#game-over`, and the `p5-candidate` label in `Api/Program.cs`.
  Whole diff: [evidence/owned-change.patch](evidence/owned-change.patch).
* Tests: `browser-tests/completed-game.mjs`, `reload-session.mjs`, and the P5 block in `Tests/Program.cs`.
* Expected failure before the change: the completed-game test printed 7 FAIL lines (no message, no
  `role="status"`, buttons `[false,false,false,false]`), and the reload test printed 8 FAIL lines (display
  `-` after reload). See [04-before-completed-game.txt](evidence/console/04-before-completed-game.txt) and [04-before-reload-session.txt](evidence/console/04-before-reload-session.txt).
* Be ready to say why the HTTP block passed before: `GAME_COMPLETE` is a supplied rule. The block guards it but does not test my gap.

## 3. Trace a rejected request to unchanged storage (about 3 min)

```bash
curl -si -H 'Content-Type: application/json' -H 'X-Request-Id: demo-wall-1' -d '{"type":"move","direction":"south"}' http://127.0.0.1:5055/api/sessions/<id>/actions
grep demo-wall-1 "$W5_ATTEMPT/demo-<HHMM>/api.log"
curl -s http://127.0.0.1:5055/api/sessions/<id>
```

The path is: `Routes.Act` validates the body shape (400 if malformed) → `store.LoadAsync` → `GameRules.Apply` →
the rule returns `WALL`, which is mapped to `ILLEGAL_ACTION` → `409` is returned **before** `SaveAsync`, so
nothing is written. The GET shows the same envelope. For `SAVE_FAILED`: the write happens inside a
transaction that is never committed.

## 4. Authoritative hint state (about 2 min)

`Routes.Hint` loads the session from the store and passes `session.State` to `HintClient`. The request
body is never read. Rehearsal proof: a forged (2,1) body still produced `east` from the stored (1,0).

## 5. Image recovery versus database recovery (about 3 min)

Selecting `known-good` and syncing changes **which code runs** (configuration commit `27efd31`, runtime ID
`62c2cabb…`). It does **not** touch the volume `academy-w5-rel-4826daef-data`: the candidate-era session
`41e8d086…` was identical after the restore. Data recovery would be a separate decision (a backup and
restore of `game.db`), and deleting storage is never a reset.

## 6. My bounded review decision (about 2 min)

[review-note.md](review-note.md): trigger `#session=%E0%A4%A` → `URIError` stopped the page → requested
`try`/`catch` returning `null` → regression check failed before, passed after → accepted. State honestly
that the review was simulated.
