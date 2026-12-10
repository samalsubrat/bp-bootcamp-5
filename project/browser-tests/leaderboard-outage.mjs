// P5 gap 3, real-outage check (owner learner-01): run against a server whose database has NO Scores table
// (the release runtime: its migration init image predates AddDailyScores). Nothing is injected here.
//   W5_BROWSER_DIR="$W5_PACKAGE/browser" node browser-tests/leaderboard-outage.mjs <serviceUrl> [--shots DIR]
// Checks: the leaderboard card says it is closed, with a request ID, and does not claim "nobody has cleared
// it"; today's dungeon still plays; a won run's Post score shows the in-world LEADERBOARD_UNAVAILABLE line;
// the won session is unchanged (independent GET). Against a server WITH a leaderboard this check fails on
// purpose (the card is not closed): it proves the outage path, not normal play.
import fs from 'node:fs';
import path from 'node:path';
import { loadChromium, baseUrl, createChecker, pageHelpers, solveBoard } from './support.mjs';

const chromium = loadChromium();
const base = baseUrl();
const shotsAt = process.argv.indexOf('--shots');
const shots = shotsAt > 0 ? process.argv[shotsAt + 1] : null;
if (shots) fs.mkdirSync(shots, { recursive: true });
const { check, finish } = createChecker('leaderboard-outage');

const browser = await chromium.launch();
let code = 1;
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  const ui = pageHelpers(page);

  await page.goto(base + '/');
  await page.waitForSelector('.cell');
  await ui.idle();
  await page.waitForSelector('#lb-error:not([hidden])', { timeout: 10000 }).catch(() => {});
  const note = (await page.locator('#lb-error').isVisible()) ? (await page.locator('#lb-error').innerText()).trim() : '(not shown)';
  check(note.startsWith('LEADERBOARD_UNAVAILABLE') && /request \S+/.test(note), `the card says the leaderboard is closed, with a request ID (${note})`);
  check(!(await page.locator('#lb-empty').isVisible()), 'the card does not claim that nobody has cleared the dungeon');

  // Win today's dungeon through the API, then open it from its link like a returning player.
  const { board, info } = await page.evaluate(async () => (await fetch('/api/daily')).json());
  const route = solveBoard(board);
  const id = await page.evaluate(async ({ boardId, steps }) => {
    const created = await (await fetch('/api/sessions', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ boardId }),
    })).json();
    for (const direction of steps) {
      await fetch(`/api/sessions/${created.sessionId}/actions`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'move', direction }),
      });
    }
    return created.sessionId;
  }, { boardId: info.boardId, steps: route });
  await page.goto(`${base}/#session=${id}`);
  await page.waitForSelector('.cell');
  await ui.idle();
  const won = (await ui.stored(id)).body;
  check(won.state.status === 'won', `today's dungeon still plays to a win (${info.boardId}, ${route.length} moves)`);
  await page.waitForSelector('#submit-form:not([hidden])');
  await page.fill('#player-name', 'Release');
  await page.click('#submit-score');
  await ui.idle();
  const text = (await page.locator('#error').innerText()).trim();
  check(text.startsWith('LEADERBOARD_UNAVAILABLE') && /request \S+/.test(text) && /run is saved/i.test(text),
    `Post score explains the outage in-world, with a request ID (${text})`);
  check(JSON.stringify((await ui.stored(id)).body) === JSON.stringify(won), 'GET after the failed post equals the won envelope');
  check(pageErrors.length === 0, `no page errors (${pageErrors.join(' | ') || 'none'})`);
  if (shots) await page.screenshot({ path: path.join(shots, '32-release-leaderboard-closed.png') });
  code = finish('leaderboard-outage browser check');
} catch (error) {
  console.log(`FAIL leaderboard-outage: ${error.message}`);
} finally {
  await browser.close();
}
process.exit(code);
