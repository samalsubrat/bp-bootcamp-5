# Peer replay and playtest record (criteria 1.10, 2.1–2.3)

**Status: TO BE FILLED IN DURING THE REPLAY.** The peer follows [handover.md](handover.md) cold, on their
own machine or on this one, without help from learner-01. Learner-01 watches and does not explain. Record
every place the peer stopped, guessed or asked. Afterwards learner-01 fixes the handover and notes the
change in the last table. "No friction" is valid only if the peer finished every step below unaided.

Peer: **Decoded** (named by the marking scheme). Peer name or ID: ______  Team: ______  Date: ______
Machine / OS: ______  Started: ____  Finished: ____

## A. Replay of the handover

| Step | Handover section | Command the peer actually typed | Exit code | Expected result seen? | Friction (none, or what happened) |
|---|---|---|---|---|---|
| 1 | §0 Setup (`W5_PACKAGE`, `W5_ATTEMPT`, Playwright) | | | | |
| 2 | §4 HTTP tests (`run.py test`, new workspace) | | | `PASS run.py test` | |
| 3 | §4 Serve the game (`run.py serve`) and open it | | | `Serving.` and the page loads | |
| 4 | §1 Play today's dungeon to a win in the browser | – | – | 3-star or "Dungeon cleared" card | |
| 5 | §4 One browser test (for example `completed-game.mjs`) | | | `PASS …` | |
| 6 | §3 One rejected request with `curl`, then GET unchanged | | | 409 and the same envelope | |
| 7 | §10 Find that request ID in `api.log` | | | the log line | |
| 8 | §7 Stop serve (Ctrl+C), the same command again, GET the session | | | every field the same | |
| 9 | §9 Explain *without help*: image restore vs database restore | – | – | correct in own words | |
| 10 | §11 Read the limitations: anything unclear? | – | – | – | |

## B. Playtest feedback (game design criteria; the peer's words, not learner-01's)

| Question | Peer's answer |
|---|---|
| Did you understand the goal before your first move? What told you? | |
| Did each move, bump, gem and win feel responsive? What felt best or worst? | |
| Did you want "one more run" (a retry, practice cave or a better par)? Why or why not? | |
| Could you always tell the state: playing, blocked, hint, won/lost, leaderboard? | |
| Sound: did it fit the dungeon theme, help you notice events, or get in the way? Did the toggle work? | |
| Did any error message confuse you? Quote it. | |
| One thing to change first | |

## C. Fixes made after the replay

| Friction found | Change made to handover.md (or code) | Commit / date |
|---|---|---|
| | | |
