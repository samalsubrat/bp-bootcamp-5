# W5.10 release rehearsal checklist (P5 starting point)

These rows are the **baseline**: the unchanged prepared checkpoint (`prepare.py 10`) on 2026-11-29,
before any P5 change. Each "P5" note says which gap or evidence item closes what the baseline left open.
Owner of every row: `learner-01`.

| Criterion | Evidence recorded (baseline, actual runs) | Result / P5 follow-up |
|---|---|---|
| Browser completes East, East, South, South; score 10 and won | `run.py rehearse` (all three modes) with Chromium: `ok browser: East, South, South: won with score 10 at (2,2)` and `ok browser: subsequent GET agrees: won, score 10`. [03-baseline-rehearse-timeout.txt](evidence/console/03-baseline-rehearse-timeout.txt) | **Pass.** Gap found: after the win the page gives no completed-game message and the move buttons stay enabled. → **P5 gap 1** |
| Wall, malformed input and completed-session action rejected | Supplied HTTP tests: South into the wall `409 ILLEGAL_ACTION`, malformed `{` `400 INVALID_REQUEST`, unknown direction `400`, each followed by an unchanged GET. [02-baseline-test.txt](evidence/console/02-baseline-test.txt) | **Partly covered.** There is no supplied test for an action **after completion**. → Owned block in `Tests/Program.cs` (criterion 2) |
| Atomic save failure keeps confirmed state | `ok after-write failure returns 500`, `SAVE_FAILED`, `GET after SAVE_FAILED keeps every confirmed field` (`TRAINING_FAILURES=1`) | **Pass** |
| Retained database survives process/image restart | Rehearsal API restart: `ok restart: GET 080d50b4b40e479fa18c43c9afcf9d54 equals the last confirmed state` | **Pass (process restart).** Gap found: a **page reload** loses the session; the user must copy the ID by hand. → **P5 gap 2**; serve restart and image restore → criteria 3 and 6 |
| Hint success, validation and timeout behaviours | success: source `model`, east; validation and timeout: source `fallback`, east; `hint did not change stored state` in every mode. [03-baseline-rehearse-*.txt](evidence/console/) | **Pass** |
| Hint ignores forged client state | `ok hint: direction is permitted from stored (1,0): east (forged (2,1) would give north)` | **Pass** |
| Failed action reaches prepared Grafana view | Not run at baseline (needs Podman). | Run in P5 → criterion 5 ([18-telemetry.txt](evidence/console/18-telemetry.txt)) |
| Candidate and known-good restore work | Not run at baseline. | Run in P5 → criterion 6 ([20–28](evidence/console/)) |
| Handover can be followed by another learner | Outline only (W5.10 template). | [handover.md](handover.md). Peer replay still **pending** |

## Human usefulness review of one actual hint (baseline, separate from runtime gates)

Hint reviewed: success mode, session `63d350b4f8b84f21b17f0aefa7e6f2fb` at stored (1,0), requestId
`req-de2e88ba46d8`: `{"action":{"type":"move","direction":"east"},"explanation":"Simulated model: east moves you closer to the treasure."}`, source `model`.

| Question | Judgement and reason |
|---|---|
| Does the hint fit the state? | Yes. From (1,0) the treasure is at (2,0), one step east. |
| Does it suggest a permitted action? | Yes. East is permitted. South (the wall at (1,1)) would not be. |
| Is the explanation relevant, without promising a win? | Yes. It names the immediate goal (the treasure) and does not claim a win. |

Judgements drafted with AI assistance; learner-01 confirms them at the demonstration.
