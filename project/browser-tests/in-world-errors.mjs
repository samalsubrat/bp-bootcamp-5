// P5 gap 3 acceptance test (owner learner-01): failures explain themselves, in the game's own words.
//   W5_BROWSER_DIR="$W5_PACKAGE/browser" node browser-tests/in-world-errors.mjs http://127.0.0.1:5055
// The serve must run with TRAINING_FAILURES=1 (run.py always sets it) for the save-failure step.
//
// For every rejection the player can meet, the error line must (a) say what happened in the dungeon's
// terms, (b) say what is safe (nothing changed / no oil spent / the run is saved), (c) say what to do next,
// and (d) still carry the server's code and `request <id>` so the failure can be traced (the supplied
// checker and the handover's requestId diagnosis depend on that). The display must keep the confirmed state.
//
//  1. a move into solid rock (classic board, south from (1,0))          real server: 409 ILLEGAL_ACTION
//  2. a move off the edge of the map (classic board, north from (0,0))  real server: 409 ILLEGAL_ACTION
//  3. a save that fails after the write (Fail next save)                real server: 500 SAVE_FAILED
//  4. the hint service is down                       INJECTED in the browser: 503 HINT_UNAVAILABLE
//  5. the leaderboard cannot be read                 INJECTED in the browser: 503 LEADERBOARD_UNAVAILABLE
//  6. a score cannot be posted for a won daily run   INJECTED in the browser: 503 LEADERBOARD_UNAVAILABLE
// Steps 4-6 replace only the HTTP response (page.route) so the page's handling can be tested without
// breaking a shared server; the real outages are shown separately in the evidence index.
// Expected before the gap is implemented: FAIL on every "in-world" line; the code/request lines pass.
import { loadChromium, baseUrl, createChecker, pageHelpers, solveBoard } from './support.mjs';

const chromium = loadChromium();
const base = baseUrl();
const { check, finish } = createChecker('in-world-errors');

const injected = (code, requestId, message) => ({
  status: 503,
  contentType: 'application/json',
  headers: { 'X-Request-Id': requestId },
  body: JSON.stringify({ code, message, requestId }),
});

const browser = await chromium.launch();
let code = 1;
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  const ui = pageHelpers(page);
  const errorText = async () => ((await page.locator('#error').isVisible()) ? (await page.locator('#error').innerText()).trim() : '(not shown)');
  const traced = (text, errCode) => text.includes(errCode) && /request \S+/.test(text);

  await page.goto(base + '/');
  await page.waitForSelector('.cell');
  await ui.idle();

  // --- 1. Solid rock -----------------------------------------------------------------------------------
  await ui.click('#new-game');
  const classic = await ui.sessionId();
  await ui.click('[data-direction="east"]');
  const atRock = await ui.shown();
  await ui.click('[data-direction="south"]');
  let text = await errorText();
  check(traced(text, 'ILLEGAL_ACTION'), `rock: keeps the code and request ID (${text})`);
  check(/rock/i.test(text) && /south/i.test(text), 'rock: says solid rock blocks the way south');
  check(/no oil/i.test(text), 'rock: says no oil (move) was spent');
  check(/another (way|direction)/i.test(text), 'rock: tells the player to try another way');
  check(JSON.stringify(await ui.shown()) === JSON.stringify(atRock), 'rock: display keeps the confirmed state');

  // --- 2. Edge of the map -------------------------------------------------------------------------------
  await ui.click('#new-game');
  await ui.click('[data-direction="north"]');
  text = await errorText();
  check(traced(text, 'ILLEGAL_ACTION'), `edge: keeps the code and request ID (${text})`);
  check(/edge/i.test(text) && /north/i.test(text), 'edge: says the map ends to the north');
  check(/no oil/i.test(text), 'edge: says no oil (move) was spent');

  // --- 3. Save failure -----------------------------------------------------------------------------------
  const beforeSave = await ui.shown();
  await page.check('#fail-next');
  await ui.click('[data-direction="east"]');
  text = await errorText();
  const saveId = await ui.sessionId();
  const stored = (await ui.stored(saveId)).body.state;
  check(traced(text, 'SAVE_FAILED'), `save: keeps the code and request ID (${text})`);
  check(/not saved/i.test(text), 'save: says the move was not saved');
  check(text.includes(`still at (${stored.position.x},${stored.position.y})`) && text.includes(`${stored.movesRemaining} moves`),
    `save: says where the player still is and the oil left ((${stored.position.x},${stored.position.y}), ${stored.movesRemaining} moves)`);
  check(/try (the move )?again/i.test(text), 'save: tells the player to try again');
  check(JSON.stringify(await ui.shown()) === JSON.stringify(beforeSave), 'save: display keeps the confirmed state');

  // --- 4. Hint service down (injected) ---------------------------------------------------------------------
  await page.route('**/api/sessions/*/hint', (route) => route.fulfill(injected('HINT_UNAVAILABLE', 'test-hint-down',
    'The hint service is unavailable; game state is unchanged.')));
  await ui.click('#hint');
  text = await errorText();
  check(traced(text, 'HINT_UNAVAILABLE') && text.includes('test-hint-down'), `hint: keeps the code and request ID (${text})`);
  check(/oracle/i.test(text), 'hint: speaks as the oracle');
  check(/unchanged|safe/i.test(text), 'hint: says the game is unchanged');
  check(/keep playing|play on/i.test(text), 'hint: tells the player they can keep playing');
  await page.unroute('**/api/sessions/*/hint');
  check(classic.length === 32, 'hint: (setup) a classic session was used');

  // --- 5. Leaderboard cannot be read (injected) --------------------------------------------------------
  await page.route('**/api/leaderboard/**', (route) => route.fulfill(injected('LEADERBOARD_UNAVAILABLE', 'test-lb-down',
    'The leaderboard is unavailable on this server; games are saved and unchanged.')));
  await page.goto(base + '/');
  await page.waitForSelector('.cell');
  await ui.idle();
  await page.waitForTimeout(300);
  const card = (await page.locator('#leaderboard-card').innerText()).trim();
  check(/unavailable|closed/i.test(card), `leaderboard: the card says it is unavailable (${card.replace(/\s+/g, ' ')})`);
  check(card.includes('test-lb-down'), 'leaderboard: the card shows the request ID');
  check(!(await page.locator('#lb-empty').isVisible()), 'leaderboard: it does not claim that nobody has cleared the dungeon');
  await page.keyboard.press('ArrowLeft');
  await ui.idle();
  check(/^[0-9a-f]{32}$/.test(await ui.sessionId()), 'leaderboard: the game still starts while the leaderboard is down');

  // --- 6. Score cannot be posted (injected) --------------------------------------------------------------
  const daily = await page.evaluate(async () => (await fetch('/api/daily')).json());
  const route = solveBoard(daily.board);
  const wonId = await page.evaluate(async ({ boardId, steps }) => {
    const created = await (await fetch('/api/sessions', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ boardId }),
    })).json();
    for (const direction of steps) {
      await fetch(`/api/sessions/${created.sessionId}/actions`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'move', direction }),
      });
    }
    return created.sessionId;
  }, { boardId: daily.info.boardId, steps: route });
  await page.route('**/api/sessions/*/score', (route2) => route2.fulfill(injected('LEADERBOARD_UNAVAILABLE', 'test-score-down',
    'The leaderboard is unavailable on this server; games are saved and unchanged.')));
  await page.goto(`${base}/#session=${wonId}`);
  await page.waitForSelector('.cell');
  await ui.idle();
  await page.waitForSelector('#submit-form:not([hidden])');
  await page.fill('#player-name', 'Offline');
  await page.click('#submit-score');
  await ui.idle();
  text = await errorText();
  check(traced(text, 'LEADERBOARD_UNAVAILABLE') && text.includes('test-score-down'), `score: keeps the code and request ID (${text})`);
  check(/run is saved|run is safe/i.test(text), 'score: says the won run is saved');
  check(/post it later|try again later/i.test(text), 'score: says the score can be posted later');
  check(await page.locator('#submit-form').isVisible(), 'score: the form stays so the player can retry');
  check((await ui.stored(wonId)).body.state.status === 'won', 'score: GET still shows the won session');

  check(pageErrors.length === 0, `no page errors (${pageErrors.join(' | ') || 'none'})`);
  code = finish('in-world-errors browser test');
} catch (error) {
  console.log(`FAIL in-world-errors: ${error.message}`);
} finally {
  await browser.close();
}
process.exit(code);
