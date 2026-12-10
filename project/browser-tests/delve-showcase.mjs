// Treasure Delve showcase check (owner learner-01): the core loop, its feedback and its sound, played
// through the real page with the keyboard, the way a player does.
//   W5_BROWSER_DIR="$W5_PACKAGE/browser" node browser-tests/delve-showcase.mjs http://127.0.0.1:5055 [--shots DIR]
// Plays TODAY's daily dungeon along the par route found by an independent solver, and checks one
// observable fact per line: the intro explains the goal, every accepted move renders the confirmed state
// and plays a step sound, a blocked move shows an error with a request ID and a bump sound but changes
// nothing, a hint draws an arrow without moving the player, gems/portal/win give visual and audio feedback,
// the result card rates the run against par, posting a score puts it on the leaderboard, a lost run is
// reported, the sound toggle silences effects, and no page error happens at any point.
// With --shots DIR it also saves a screenshot of each state (evidence for the design criteria).
import fs from 'node:fs';
import path from 'node:path';
import {
  loadChromium, baseUrl, createChecker, pageHelpers, solveBoard, blockedDirection, audioProbe,
} from './support.mjs';

const chromium = loadChromium();
const base = baseUrl();
const shotsAt = process.argv.indexOf('--shots');
const shots = shotsAt > 0 ? process.argv[shotsAt + 1] : null;
if (shots) fs.mkdirSync(shots, { recursive: true });
const { check, finish } = createChecker('delve-showcase');
const KEY = { north: 'ArrowUp', east: 'ArrowRight', south: 'ArrowDown', west: 'ArrowLeft' };

const browser = await chromium.launch();
let code = 1;
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
  const page = await context.newPage();
  await page.addInitScript(audioProbe);
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  const ui = pageHelpers(page);
  const shot = async (name) => { if (shots) await page.screenshot({ path: path.join(shots, `${name}.png`) }); };
  const tones = () => page.evaluate(() => window.__tones.length);
  const visibleText = async (sel) => ((await page.locator(sel).isVisible()) ? (await page.locator(sel).innerText()).trim() : '(hidden)');
  const press = async (direction) => { await page.keyboard.press(KEY[direction]); await ui.idle(); };

  await page.goto(base + '/');
  await page.waitForSelector('.cell');
  await ui.idle();
  const daily = await page.evaluate(async () => (await fetch('/api/daily')).json());
  const { board, info } = daily;
  const route = solveBoard(board);

  // --- First look: the goal is explained before anything is played ---------------------------------
  const intro = await visibleText('#intro');
  check(intro.includes('every gem') && intro.includes('portal') && intro.includes(`${board.initialMoves} moves`),
    `intro explains the goal: every gem, then the portal, within ${board.initialMoves} moves`);
  check((await visibleText('#par-chip')) === `par ${info.par}`, `par chip shows par ${info.par} before play`);
  check(route?.length === info.par, `independent solver confirms par ${info.par} (${route?.length})`);
  await shot('20-intro-daily');

  // --- Start: the first arrow key starts today's dungeon -------------------------------------------
  await page.keyboard.press('ArrowRight');
  await ui.idle();
  const id = await ui.sessionId();
  const start = await ui.stored(id);
  check(start.status === 200 && start.body.boardId === info.boardId, `an arrow key starts today's dungeon (${start.body.boardId})`);
  check(!(await page.locator('#intro').isVisible()), 'the intro card closes once a game is running');
  check((await visibleText('#meter-text')) === `${board.initialMoves} / ${board.initialMoves}`, 'the lantern meter starts full');
  check(await tones() > 0, `a start sound plays (${await tones()} tones)`);

  // --- A blocked move: rejected by the server, nothing changes, the player is told why -----------
  const blocked = blockedDirection(board, board.start.x, board.start.y);
  const before = await ui.shown();
  let t0 = await tones();
  await press(blocked);
  const error = await visibleText('#error');
  check(error.includes('ILLEGAL_ACTION') && /request \S+/.test(error), `a blocked ${blocked} move shows ILLEGAL_ACTION with a request ID (${error})`);
  check(JSON.stringify(await ui.shown()) === JSON.stringify(before), 'the display keeps the confirmed state after the blocked move');
  check(JSON.stringify((await ui.stored(id)).body.state) === JSON.stringify(start.body.state), 'GET after the blocked move equals the stored start state');
  check(await tones() > t0, 'a bump sound plays for the blocked move');
  check(await page.locator('#stage.shake').count() === 1, 'the board shakes for the blocked move');
  await shot('21-blocked-move');

  // --- Hint: an arrow on the board; advice only -----------------------------------------------------
  t0 = await tones();
  await page.keyboard.press('h');
  await ui.idle();
  await page.waitForSelector('#hint-result:not([hidden])');
  const hint = await visibleText('#hint-result');
  const pointed = await page.locator('#hint-arrow').getAttribute('data-points');
  check(hint.startsWith('Hint (model)') && await page.locator('#hint-arrow').isVisible(), `H asks for a hint and draws an arrow (${pointed}: ${hint})`);
  check(await page.locator(`button[data-direction="${pointed}"].suggested`).count() === 1, `the suggested ${pointed} button glows`);
  check(JSON.stringify((await ui.stored(id)).body.state) === JSON.stringify(start.body.state), 'GET after the hint is unchanged (advice only)');
  check(await tones() > t0, 'a hint chime plays');
  await shot('22-hint-arrow');

  // --- Play the par route with the keyboard ------------------------------------------------------
  let gemsSeen = 0;
  let portalToast = false;
  for (let i = 0; i < route.length - 1; i += 1) {
    const prior = (await ui.stored(id)).body.state;
    t0 = await tones();
    await press(route[i]);
    const now = (await ui.stored(id)).body.state;
    if (now.collected.length > prior.collected.length) {
      gemsSeen += 1;
      check(await tones() - t0 >= 3, `gem ${now.collected.at(-1)}: a three-note chime plays`);
      check(await page.locator(`.gem-slot.got[data-treasure="${now.collected.at(-1)}"]`).count() === 1, `gem ${now.collected.at(-1)}: its HUD slot lights up`);
      if (gemsSeen === 1) await shot('23-gem-collected');
    }
    if (now.collected.length === board.treasures.length && !portalToast) {
      portalToast = true;
      check((await visibleText('#toast')).includes('portal is open'), 'collecting the last gem announces "The portal is open"');
      check(await page.locator('#board .cell.exit.open').count() === 1, 'the exit portal unlocks visually');
      await shot('24-portal-open');
    }
    if (i === 3) {
      const shown = await ui.shown();
      check(shown.position === `(${now.position.x},${now.position.y})` && shown.moves === String(now.movesRemaining),
        `mid-run display equals an independent GET (${shown.position}, ${shown.moves} moves)`);
      await shot('25-daily-playing');
    }
  }
  check(gemsSeen === board.treasures.length, `all ${board.treasures.length} gems collected on the route`);

  // --- Win ------------------------------------------------------------------------------------------
  t0 = await tones();
  await press(route.at(-1));
  const won = (await ui.stored(id)).body.state;
  check(won.status === 'won', `the last par move wins (${JSON.stringify(won)})`);
  check(await tones() - t0 >= 7, 'a win fanfare plays (7 notes)');
  check((await visibleText('#result-title')).includes('Perfect run'), `the result card calls a par run perfect (${await visibleText('#result-title')})`);
  check(await page.locator('#result-stars .star.on').count() === 3, 'three stars for matching par');
  check((await visibleText('#result-line')).startsWith(`${info.par} moves · par ${info.par}`), `result line: ${await visibleText('#result-line')}`);
  check((await visibleText('#game-over')).includes(`You won with score ${won.score}`), 'completed-game message reports the win and score');
  check((await ui.moveButtonsDisabled()).every(Boolean), 'move buttons are disabled after the win');
  await page.waitForTimeout(600);
  await shot('26-won-result');

  // --- Post the score: the leaderboard shows it ----------------------------------------------------
  await page.fill('#player-name', 'Showcase');
  await page.click('#submit-score');
  await ui.idle();
  await page.waitForSelector('#submit-result:not([hidden])');
  const posted = await visibleText('#submit-result');
  check(/On the leaderboard: #\d+ of \d+ today\./.test(posted), `posting shows the rank (${posted})`);
  await page.waitForFunction(() => document.querySelector('#leaderboard .lb-row.me'));
  const mine = await page.locator('#leaderboard .lb-row.me .lb-name').first().innerText();
  check(mine === 'Showcase', 'the leaderboard highlights my entry');
  await shot('27-score-posted-leaderboard');

  // --- Reveal the par route after the game ------------------------------------------------------------
  await page.click('#show-route');
  await ui.idle();
  check(await page.locator('#route-layer polyline').count() === 1, 'Reveal par route draws the route after the game');

  // --- A lost run (classic board, six wasted moves) -------------------------------------------------
  await page.click('#new-game');
  await ui.idle();
  for (const direction of ['south', 'north', 'south', 'north', 'south', 'north']) await press(direction);
  check((await ui.shown()).status === 'lost', 'six wasted moves on the classic board lose');
  check((await visibleText('#result-title')).includes('lantern went out'), `a lost run is reported in-world (${await visibleText('#result-title')})`);
  await page.waitForTimeout(600);
  await shot('28-lost');

  // --- Sound toggle -------------------------------------------------------------------------------------
  await page.click('#sound-toggle');
  check(await page.getAttribute('#sound-toggle', 'aria-pressed') === 'false', 'the sound toggle reports aria-pressed=false');
  await page.click('#new-game');
  await ui.idle();
  t0 = await tones();
  await press('east');
  check(await tones() === t0, 'with sound off a move plays no tone');
  await page.click('#sound-toggle');

  check(pageErrors.length === 0, `no page errors during the whole run (${pageErrors.join(' | ') || 'none'})`);

  // --- Small screen ---------------------------------------------------------------------------------------
  if (shots) {
    const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    await phone.goto(`${base}/#session=${id}`);
    await phone.waitForSelector('.cell');
    await phone.waitForSelector('#busy', { state: 'hidden' });
    await phone.screenshot({ path: path.join(shots, '29-phone-won.png'), fullPage: true });
  }
  code = finish('delve-showcase browser test');
} catch (error) {
  console.log(`FAIL delve-showcase: ${error.message}`);
} finally {
  await browser.close();
}
process.exit(code);
