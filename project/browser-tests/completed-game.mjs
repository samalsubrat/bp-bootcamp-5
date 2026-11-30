// P5 gap 1 acceptance test (owner learner-01): a completed game is clearly reported and cannot change.
//   W5_BROWSER_DIR="$W5_PACKAGE/browser" node browser-tests/completed-game.mjs http://127.0.0.1:5055
// Plays East/East/South/South to win through the real page, then checks the completed-game message,
// disabled move controls, Load session, and that an action sent straight to the API after completion is
// rejected (409 GAME_COMPLETE, correlated requestId) with every stored field unchanged. Repeats the
// message/disabled checks for a lost game (six moves without the treasure), then shows New game resets
// the controls. Expected before the gap is implemented: FAIL on the message and disabled-control lines.
import { loadChromium, baseUrl, createChecker, pageHelpers } from './support.mjs';

const chromium = loadChromium();
const base = baseUrl();
const { check, finish } = createChecker('completed-game');

const browser = await chromium.launch();
let code = 1;
try {
  const page = await browser.newPage();
  const ui = pageHelpers(page);
  const banner = page.locator('#game-over');
  const bannerText = async () => ((await banner.isVisible()) ? (await banner.innerText()).trim() : '(not shown)');

  await page.goto(base + '/');
  await page.waitForSelector('.cell');

  // --- Win -------------------------------------------------------------------------------------
  await ui.click('#new-game');
  const id = await ui.sessionId();
  check(/^[0-9a-f]{32}$/.test(id), `New game created session ${id}`);
  check(!(await banner.isVisible()), 'no completed-game message while playing');
  check((await ui.moveButtonsDisabled()).every((d) => d === false), 'move buttons enabled while playing');

  for (const direction of ['east', 'east', 'south', 'south']) await ui.click(`[data-direction="${direction}"]`);
  const won = await ui.shown();
  check(won.status === 'won' && won.score === '10' && won.position === '(2,2)' && won.moves === '2'
    && won.collected === 't1', `East/East/South/South renders won, score 10, (2,2), 2 moves, t1 (${JSON.stringify(won)})`);
  const storedWon = await ui.stored(id);
  const ws = storedWon.body.state;
  check(storedWon.status === 200 && ws.status === 'won' && ws.score === 10 && ws.position.x === 2 && ws.position.y === 2
    && ws.movesRemaining === 2 && JSON.stringify(ws.collected) === '["t1"]', 'independent GET agrees with the display');

  const wonText = await bannerText();
  check(/you won/i.test(wonText) && /score 10\b/i.test(wonText), `completed-game message says "You won" with score 10 (${wonText})`);
  check(/new game/i.test(wonText), 'completed-game message tells the player to start a New game');
  const role = (await banner.count()) ? await banner.getAttribute('role') : '(no #game-over element)';
  check(role === 'status', `completed-game message is announced (role="status") (${role})`);
  const disabled = await ui.moveButtonsDisabled();
  check(disabled.length === 4 && disabled.every(Boolean), `all four move buttons disabled after the win (${JSON.stringify(disabled)})`);
  check(await page.isEnabled('#new-game') && await page.isEnabled('#load-session'), 'New game and Load session stay enabled');

  // The server, not the disabled button, is what protects the stored state.
  const requestId = 'p5-browser-after-win';
  const after = await ui.act(id, 'west', requestId);
  check(after.status === 409 && after.body.code === 'GAME_COMPLETE', `API action after the win returns 409 GAME_COMPLETE (${after.status} ${after.body.code})`);
  check(after.body.requestId === requestId && after.header === requestId, `rejection carries requestId ${requestId} in body and X-Request-Id`);
  const storedAfter = await ui.stored(id);
  check(JSON.stringify(storedAfter.body) === JSON.stringify(storedWon.body), 'GET after the rejected action equals the won envelope (every field)');

  await ui.click('#load-session');
  check(JSON.stringify(await ui.shown()) === JSON.stringify(won), 'Load session shows the same won state');
  check((await ui.moveButtonsDisabled()).every(Boolean) && /you won/i.test(await bannerText()), 'after Load session the message stays and moves stay disabled');

  // --- Loss ------------------------------------------------------------------------------------
  await ui.click('#new-game');
  check(!(await banner.isVisible()) && (await ui.moveButtonsDisabled()).every((d) => d === false), 'New game hides the message and re-enables moves');
  for (const direction of ['east', 'west', 'east', 'west', 'east', 'west']) await ui.click(`[data-direction="${direction}"]`);
  const lost = await ui.shown();
  check(lost.status === 'lost' && lost.moves === '0' && lost.score === '0', `six moves without the treasure renders lost (${JSON.stringify(lost)})`);
  const lostText = await bannerText();
  check(/lost/i.test(lostText) && /new game/i.test(lostText), `completed-game message reports the loss and New game (${lostText})`);
  check((await ui.moveButtonsDisabled()).every(Boolean), 'all four move buttons disabled after the loss');

  code = finish('completed-game browser test');
} finally {
  await browser.close();
}
process.exit(code);
