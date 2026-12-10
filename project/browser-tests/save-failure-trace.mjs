// Failure-correlation helper (owner learner-01): makes ONE failed action in the real page and prints its
// request ID, so it can be followed through api.log, action-spans.jsonl and Grafana.
//   W5_BROWSER_DIR="$W5_PACKAGE/browser" node browser-tests/save-failure-trace.mjs <apiUrl> [--grafana <grafanaBase>] [--shots DIR]
// Needs an API with TRAINING_FAILURES=1 (run.py serve/telemetry set it). Steps: start today's dungeon,
// one accepted move, tick "Fail next save", one more move -> 500 SAVE_FAILED. Checks the page kept the
// confirmed state and equals an independent GET. With --grafana it opens the provisioned dashboard
// filtered to that request ID and screenshots it.
import fs from 'node:fs';
import path from 'node:path';
import { loadChromium, baseUrl, createChecker, pageHelpers, solveBoard } from './support.mjs';

const chromium = loadChromium();
const base = baseUrl();
const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : null; };
const grafana = arg('--grafana');
const shots = arg('--shots');
if (shots) fs.mkdirSync(shots, { recursive: true });
const { check, finish } = createChecker('save-failure-trace');

const browser = await chromium.launch();
let code = 1;
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const ui = pageHelpers(page);
  await page.goto(base + '/');
  await page.waitForSelector('.cell');
  await ui.idle();
  const { board } = await page.evaluate(async () => (await fetch('/api/daily')).json());
  const route = solveBoard(board);

  await page.click('#intro-play');
  await ui.idle();
  await ui.click(`[data-direction="${route[0]}"]`);
  const id = await ui.sessionId();
  const confirmed = await ui.shown();

  await page.check('#fail-next');
  await ui.click(`[data-direction="${route[1]}"]`);
  const text = (await page.locator('#error').innerText()).trim();
  const requestId = /request (\S+)\)/.exec(text)?.[1];
  check(text.startsWith('SAVE_FAILED') && Boolean(requestId), `the page shows SAVE_FAILED with its request ID (${text})`);
  check(JSON.stringify(await ui.shown()) === JSON.stringify(confirmed), 'the display keeps the last confirmed state');
  const stored = await ui.stored(id);
  const s = stored.body.state;
  check(confirmed.position === `(${s.position.x},${s.position.y})` && confirmed.moves === String(s.movesRemaining),
    `an independent GET equals the display (${JSON.stringify(s)})`);
  console.log(`SESSION ${id}`);
  console.log(`REQUEST_ID ${requestId}`);
  if (shots) await page.screenshot({ path: path.join(shots, '30-browser-save-failed.png') });

  if (grafana && requestId) {
    const g = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    await g.goto(`${grafana.replace(/\/$/, '')}/d/academy-w5-hints?var-request_id=${requestId}&from=now-15m&to=now&kiosk`);
    await g.waitForTimeout(6000);
    const body = await g.locator('body').innerText();
    check(body.includes(requestId), `the Grafana dashboard filtered to ${requestId} shows the record`);
    if (shots) await g.screenshot({ path: path.join(shots, '31-grafana-browser-save-failed.png'), fullPage: true });
  }
  code = finish('save-failure-trace');
} catch (error) {
  console.log(`FAIL save-failure-trace: ${error.message}`);
} finally {
  await browser.close();
}
process.exit(code);
