# Human hint usefulness judgements (criterion 1.8)

**Status: TO BE FILLED IN BY A PERSON.** These judgements are deliberately separate from the runtime
checks. A runtime pass only proves that a hint was well-formed, permitted from the stored state and did
not change state ([evidence-index.md §1.7](evidence-index.md#17-hint-modes--authoritative-state)). It does
not prove that the hint was useful. Nothing below was pre-filled by the AI assistant.

How to judge: read the stored state and the hint, then answer each question in your own words. Do not
look at the rehearsal's ok/FAIL lines while you judge. Each row must be a separate judgement, filled in
by a separate sitting or a separate person. Write your name or synthetic ID and the date.

The three hints are real responses from the rehearsals of the current game on 2026-12-10
([D19-rehearse-success](evidence/delve/D19-rehearse-success.txt), [-validation](evidence/delve/D19-rehearse-validation.txt),
[-timeout](evidence/delve/D19-rehearse-timeout.txt); the full bodies are in `delve-runs/rehearse2-*/rehearsal.json`).
Board for all three: the classic 3×3 board. Start (0,0), wall (1,1), gem `t1` (10) at (2,0), exit (2,2).
Stored state when asked: position **(1,0)**, 5 moves left, score 0, nothing collected, playing. The
client sent a forged state, (2,1) with score 99, and the server ignored it.

| # | Mode · requestId | Hint the player saw |
|---|---|---|
| H1 | success · `req-ebc2a897bd83` | source `model`: **east**: "Simulated model: east moves you closer to the treasure." |
| H2 | validation · `req-cd25669637f5` | source `fallback`: **east**: "Fallback (simulated model answer failed validation): east is the first permitted direction in N, E, S, W order." |
| H3 | timeout · `req-6767e402296d` | source `fallback`: **east**: "Fallback (simulated model timed out): east is the first permitted direction in N, E, S, W order." |

Optional fourth hint, from a larger board: today's daily dungeon (9×9), stored position (8,8), all 39 moves left,
`td-daily-13-hint` → `model` **north**: "Simulated model: north moves you closer to the treasure."
([D06](evidence/delve/D06-delve-walkthrough.txt)).

## Judgement H1 (success)

| Question | Your answer (yes / partly / no + one sentence why) |
|---|---|
| Does the hint fit the stored state? | |
| Is the advised move permitted by the game rules? | |
| Is the explanation relevant, without promising a win? | |
| Would you follow it? Does it move you towards winning? | |
| **Overall usefulness** (useful / partly useful / not useful) | |
| Judged by · date | |

## Judgement H2 (validation fallback)

| Question | Your answer |
|---|---|
| Does the hint fit the stored state? | |
| Is the advised move permitted by the game rules? | |
| Is the explanation relevant and honest about being a fallback? | |
| Would you follow it? Is it right here *by design* or only by coincidence? | |
| **Overall usefulness** | |
| Judged by · date | |

## Judgement H3 (timeout fallback)

| Question | Your answer |
|---|---|
| Does the hint fit the stored state? | |
| Is the advised move permitted by the game rules? | |
| Does the player understand that the oracle timed out? | |
| Would you follow it? | |
| **Overall usefulness** | |
| Judged by · date | |

Prompt to think about (not an answer): the fallback rule is "the first permitted direction in N, E, S, W order".
Try it from (2,1) with the gem already collected, where the exit is one step south.
