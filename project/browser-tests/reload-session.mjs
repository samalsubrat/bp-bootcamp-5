// P5 gap 2 acceptance test (owner learner-01): a page reload resumes the same stored session.
//   W5_BROWSER_DIR="$W5_PACKAGE/browser" node browser-tests/reload-session.mjs http://127.0.0.1:5055
//   W5_BROWSER_DIR="$W5_PACKAGE/browser" node browser-tests/reload-session.mjs http://127.0.0.1:5055 --resume <sessionId>
// Full run: New game + East, then the address bar carries #session=<id>; reloading the page, and opening
// that link in a fresh browser context, show the server's stored state for the same ID (independent GET).
// A link to an unknown ID shows NOT_FOUND with a request ID and New game guidance, renders no state, and
// clears the link. The browser only keeps the session ID; the state always comes from GET.
// --resume: opens <base>/#session=<id> (for example after an API restart on the retained database) and
// checks the display equals the stored state. Expected before the gap: FAIL on the link/reload lines.
import { loadChromium, baseUrl, createChecker, pageHelpers } from './support.mjs';

const chromium = loadChromium();
const base = baseUrl();
const resumeAt = process.argv.indexOf('--resume');
const resumeId = resumeAt > 0 ? process.argv[resumeAt + 1] : null;
const { check, finish } = createChecker('reload-session');

const asDisplay = (s) => ({
  position: `(${s.position.x},${s.position.y})`, moves: String(s.movesRemaining), score: String(s.score),
  collected: s.collected.length ? s.collected.join(', ') : 'none', status: s.status,
});

async function openPage(context, url) {
  const page = await context.newPage();
  await page.goto(url);
  await page.waitForSelector('.cell');
  const ui = pageHelpers(page);
  await ui.idle();
  return { page, ui };
}

const browser = await chromium.launch();
let code = 1;
try {
  if (resumeId) {
    const { ui } = await openPage(await browser.newContext(), `${base}/#session=${resumeId}`);
    const stored = await ui.stored(resumeId);
    const shown = await ui.shown();
    console.log(`  info reload-session: GET ${resumeId} -> ${stored.status} ${JSON.stringify(stored.body)}`);
    console.log(`  info reload-session: displayed ${JSON.stringify(shown)}`);
    check(stored.status === 200, `stored session ${resumeId} exists (GET 200)`);
    check((await ui.sessionId()) === resumeId, 'page resumed the same session ID');
    check(stored.status === 200 && JSON.stringify(shown) === JSON.stringify(asDisplay(stored.body.state)), 'display equals every stored field');
    code = finish('reload-session resume check');
  } else {
    const context = await browser.newContext();
    const { page, ui } = await openPage(context, base + '/');
    await ui.click('#new-game');
    const id = await ui.sessionId();
    await ui.click('[data-direction="east"]');
    await ui.click('[data-direction="south"]'); // rejected by the wall: confirmed state stays (1,0)
    const before = await ui.shown();
    check(before.position === '(1,0)' && before.moves === '5', `East then rejected South shows (1,0), 5 moves (${JSON.stringify(before)})`);
    check(new URL(page.url()).hash === `#session=${id}`, `address bar carries #session=${id} (${page.url()})`);

    await page.reload();
    await page.waitForSelector('.cell');
    await ui.idle();
    const reloaded = await ui.shown();
    const stored = await ui.stored(id);
    check((await ui.sessionId()) === id, 'after reload the page shows the same session ID');
    check(JSON.stringify(reloaded) === JSON.stringify(before), `after reload the display equals the confirmed state (${JSON.stringify(reloaded)})`);
    check(JSON.stringify(reloaded) === JSON.stringify(asDisplay(stored.body.state)), 'after reload the display equals an independent GET');
    check(!(await page.isVisible('#error')), 'no error shown after a successful resume');

    // The link works in a fresh context (new tab / another machine): nothing comes from browser storage.
    const other = await openPage(await browser.newContext(), `${base}/#session=${id}`);
    check(JSON.stringify(await other.ui.shown()) === JSON.stringify(before), 'the #session link resumes the same state in a fresh browser context');

    // An unknown or deleted session: clear error, no stale state, link cleared so a reload is clean.
    const missing = '0'.repeat(32);
    const lost = await openPage(await browser.newContext(), `${base}/#session=${missing}`);
    const error = (await lost.page.isVisible('#error')) ? await lost.page.locator('#error').innerText() : '(no error shown)';
    check(error.includes('NOT_FOUND') && /request (p5|req)-/.test(error), `unknown session shows NOT_FOUND with a request ID (${error})`);
    check(/new game/i.test(error), 'unknown session message tells the player to start a New game');
    check((await lost.ui.field('position')) === '-', 'no state is rendered for the unknown session');
    check(new URL(lost.page.url()).hash === '', 'the unknown #session link is cleared from the address bar');
    await lost.ui.click('#new-game');
    check(/^[0-9a-f]{32}$/.test(await lost.ui.sessionId()) && (await lost.ui.field('position')) === '(0,0)', 'New game recovers from the unknown session');

    // Review regression check: a malformed link (undecodable escape) must not stop the page loading.
    const badContext = await browser.newContext();
    const bad = await badContext.newPage();
    const pageErrors = [];
    bad.on('pageerror', (e) => pageErrors.push(String(e)));
    await bad.goto(`${base}/#session=%E0%A4%A`);
    const rendered = await bad.waitForSelector('.cell', { timeout: 5000 }).then(() => true, () => false);
    check(rendered && pageErrors.length === 0, `a malformed #session link still renders the board without page errors (${pageErrors.join(' | ') || 'none'})`);
    if (rendered) {
      const badUi = pageHelpers(bad);
      check(new URL(bad.url()).hash === '', 'the malformed #session link is cleared from the address bar');
      await badUi.click('#new-game');
      check((await badUi.field('position')) === '(0,0)', 'New game works after a malformed link');
    }

    code = finish('reload-session browser test');
  }
} finally {
  await browser.close();
}
process.exit(code);
