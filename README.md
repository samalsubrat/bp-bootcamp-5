# P5 · Integrated and deployed game: **Treasure Delve**

Week 5 Project 5 for team `p5-team-a`, learner `learner-01`. Treasure Delve is a daily dungeon puzzle
built **on** the Week 5 integrated release: the same .NET API, the unchanged C# rules library, SQLite,
the simulated hint adapter and telemetry. Collect every gem, then reach the portal before your lantern
oil runs out, and try to match par. There is one shared dungeon per day with a verified leaderboard,
endless practice caves, and the original 3×3 classic board. This folder is `$W5_ATTEMPT` for every
command in the brief.

**Agreed gaps (three, each with a failing-before and passing-after test):**

1. **Completed game:** a clear completed-game message, and the moves are disabled; the server still answers `409 GAME_COMPLETE`.
2. **Reload recovery:** `#session=<id>` resumes the stored session. An unknown or malformed link gives recovery guidance.
3. **Failures explain themselves:** blocked moves, save failures, hint and leaderboard outages are worded in-world, and keep the CODE and request ID. A missing `Scores` table gives `503 LEADERBOARD_UNAVAILABLE`, not a `500`.

**Final release:** `localhost/academy-w5-api:p5-delve-97fedc651c53` (source `97fedc6`), configuration
revision `ddac87d`, deployed by the labelled **LOCAL RECONCILE** (Podman). A known-good restore was performed
with the database retained. Recorded limitation: the leaderboard is closed in that runtime, because the supplied adapter
pins the migration image (see [handover §8](handover.md#8-migrations-and-the-release-constraint)).

## Read these first

| Document | Purpose |
|---|---|
| [evidence-index.md](evidence-index.md) | **Learner Evidence Summary Tracker** plus one entry per criterion (1.1–1.12, 2.1–2.3): commands, exits, samples, paths, limitations |
| [project-plan.md](project-plan.md) | Scope boundary, the 3 gaps (criterion → owner → timebox → evidence), starting revisions, contributions, milestone logs |
| [handover.md](handover.md) | How another engineer sets up, plays, tests, releases, restores and diagnoses the game |
| [architecture.md](architecture.md) | The handover §2 architecture as a diagram (SVG + Mermaid), with the request pipeline and deployment options |
| [review-note.md](review-note.md) | Two bounded reviews (both **simulated**), each with a correction and a recheck |
| [hint-judgements.md](hint-judgements.md) | **To fill in:** three human usefulness judgements of real hints |
| [peer-replay.md](peer-replay.md) | **To fill in:** peer (Decoded) replay of the handover, plus playtest feedback |
| [demonstration-notes.md](demonstration-notes.md) | Prompts for the live solo demonstration |
| [w5-10-release-checklist.md](w5-10-release-checklist.md) | The phase 1 baseline rehearsal checklist |

## Folder map

| Path | Contents |
|---|---|
| `project/` | Working source. Identical to `release/source` at `97fedc6` at the final release; since then it adds the presentation-only 3D view, Neon Heist theme and radio, which are **not in the released image**. Owned parts are marked `>>> P5 owned` / `>>> Daily challenge` |
| `project/browser-tests/` | `completed-game`, `reload-session`, `in-world-errors` (gap tests), `delve-showcase`, `leaderboard-outage`, `save-failure-trace`, `support` |
| `scripts/` | `delve-walkthrough.mjs` (daily board API contract), `api-walkthrough.sh` (classic board) |
| `evidence/delve/` | **Phase 2 (2026-12-10)**: console logs `D01–D24` (runs) and `R01–R11` (release), each starting with the command and ending with `exit N`; screenshots `20–32`; patches; session snapshots |
| `delve-runs/` | Phase 2 run workspaces (`test-*`, `rehearse*-*`, `retained`, `telemetry`), each with `build/migrate/api/hint/tests.log` |
| `release/` | Release workspace: `source/` and `configuration/` Git repositories, `pipeline-*/result.json`, `deployments/`, `checks/` |
| `evidence/console/`, `evidence/screenshots/`, `project-*`, `*-browser`, `*-rehearse-*` | Phase 1 (2026-11-29, reference game) evidence |
| `project/Dockerfile`, `project/deploy/` | Single-container image, Podman pod script and Grafana Cloud bridge: **outside the P5 release boundary**, not release evidence, no credentials. Used to run and demonstrate the current build ([handover §4](handover.md#4-startup-and-tests-exact-commands-every-one-exited-0-on-2026-12-10)) |
| `release/source`, `release/configuration` | Git repositories. **Empty in copies made without Git data** (for example, a zip): restore them from the original folder before re-running the release steps |

## Still to do by learner-01 (only people can do these)

* **Human hint judgements:** fill in [hint-judgements.md](hint-judgements.md) (criterion 1.8).
* **Peer replay and playtest** with Decoded: [peer-replay.md](peer-replay.md), then fix any friction in the handover (1.10, 2.1–2.3).
* **Individual reflection:** rewrite [evidence-index §1.12](evidence-index.md#112-evidence-index--individual-reflection) in your own words.
* **Live solo demonstration:** [demonstration-notes.md](demonstration-notes.md) (1.11).

The raw run logs contain this machine's local Windows paths, and the `release/` Git repositories record the local
Git identity in commit metadata. No credentials, kubeconfig or private environment records are stored anywhere in
this folder ([credential scan](evidence/delve/D24-credential-scan.txt)).
