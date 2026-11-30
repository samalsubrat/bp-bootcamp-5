# P5 · Integrated and deployed academy game: submission folder

Week 5 Project 5 for team `p5-team-a`, learner `learner-01`, built from the Week 5 integrated release
package (`SENG-2026/w05-dotnet-application-development/assets/integrated-release`). This folder is the
`$W5_ATTEMPT` for every command in the brief.

**Agreed gaps (both closed, each with a failing-before and passing-after browser test):**

1. **Completed game:** after a win or loss the page shows a clear completed-game message and disables the
   move buttons. The server still rejects any later action (`409 GAME_COMPLETE`), and stored state is unchanged.
2. **Reload recovery:** the address bar carries `#session=<id>`, so reloading the page or opening the link
   resumes the stored session. An unknown or malformed link gives clear recovery guidance.

**Final release:** `localhost/academy-w5-api:p5-candidate-a595fd4745d4` (source `a595fd4`), configuration
revision `e46dfab`, deployed by the labelled **LOCAL RECONCILE** (Podman). Known-good restore rehearsed with storage retained.

## Read these first

| Document | Purpose |
|---|---|
| [evidence-index.md](evidence-index.md) | The seven acceptance items with exact commands, exits, key output, paths and limitations |
| [project-plan.md](project-plan.md) | Scope, gaps (criterion → owner → timebox → evidence), failing-before commands, contributions, milestone log |
| [handover.md](handover.md) | How another engineer runs, tests, releases, restores and diagnoses the game |
| [review-note.md](review-note.md) | Bounded review of the owned diff (simulated): one defect found, corrected and rechecked |
| [w5-10-release-checklist.md](w5-10-release-checklist.md) | Baseline W5.10 rehearsal checklist the gaps were chosen from |
| [demonstration-notes.md](demonstration-notes.md) | Prompts for the live individual demonstration |

## Folder map

| Path | Contents |
|---|---|
| `project/` | Prepared source copy (`prepare.py 10`) plus the owned P5 changes. Identical to `release/source` at `a595fd4`. Owned parts are marked `>>> P5 owned` / `<<< P5 owned` |
| `project/browser-tests/` | Owned browser acceptance tests: `completed-game.mjs`, `reload-session.mjs`, `support.mjs` |
| `scripts/api-walkthrough.sh` | Replays the API contract (create, act, get, rejections, hint) with fixed request IDs |
| `evidence/console/` | Numbered console logs (`NN-*.txt`); each starts with the exact command and ends with `exit N` |
| `evidence/screenshots/` | Browser states and Grafana dashboard captures |
| `evidence/owned-change.patch` | The reviewed and committed diff |
| `evidence/*.json` | Session envelopes recorded before and after restart and restore |
| `project-http`, `project-fallback`, `baseline-rehearse-*` | Baseline runs on the unchanged checkpoint |
| `before-browser`, `after-browser`, `owned-http-before` | Failing-before and passing-after runs for the gaps |
| `project-http-integrated`, `final-rehearse-*` | Integrated runs on the changed project (all three hint modes) |
| `project-retained` | The retained serve workspace (`data/game.db`) used for the restart evidence |
| `project-telemetry` | `api.log`, `action-spans.jsonl`, `grafana-query.json`, collector and container logs |
| `release/` | Release workspace: `source/` and `configuration/` Git repositories, pipeline records, deployments, checks |

Each run workspace keeps its own `build.log`, `migrate.log`, `api.log`, `hint.log`, `tests.log` and,
for rehearsals, `rehearsal.json`.

## Still to do by learner-01 (cannot be done in this folder)

* **Peer replay** of [handover.md](handover.md) by someone from another team. Record where they got stuck and fix the file.
* **Live individual demonstration** ([demonstration-notes.md](demonstration-notes.md)), including restating the review decision in your own words.
* **Confirm or amend** the human hint-usefulness judgements and the "what I can do independently" draft in the evidence index.

Notes: the raw run logs contain this machine's local Windows paths. The two `release/` Git repositories
record the local Git identity in their commit metadata. No credentials, kubeconfig or private environment
records are stored anywhere in this folder.
