// P5 owned (learner-01): shared helpers for the named browser acceptance tests.
// Playwright is not installed in the project copy; it is loaded from the supplied checker's folder:
//   W5_BROWSER_DIR="$W5_PACKAGE/browser" node browser-tests/<test>.mjs http://127.0.0.1:5055
import { createRequire } from 'node:module';
import path from 'node:path';

export function loadChromium() {
  const dir = process.env.W5_BROWSER_DIR;
  if (!dir) {
    console.error('Set W5_BROWSER_DIR to "$W5_PACKAGE/browser" (the folder with Playwright installed).');
    process.exit(2);
  }
  const require = createRequire(path.join(path.resolve(dir), 'package.json'));
  return require('playwright').chromium;
}

export function baseUrl() {
  const base = process.argv[2];
  if (!base) {
    console.error('Usage: node browser-tests/<test>.mjs <baseUrl>, for example http://127.0.0.1:5055');
    process.exit(2);
  }
  return base.replace(/\/$/, '');
}

/** One ok/FAIL line per observable fact, so a failing run names exactly what is missing. */
export function createChecker(prefix) {
  let failures = 0;
  return {
    check(condition, message) {
      console.log(`  ${condition ? 'ok  ' : 'FAIL'} ${prefix}: ${message}`);
      if (!condition) failures += 1;
    },
    finish(name) {
      console.log(failures === 0 ? `PASS ${name}` : `FAIL ${name} (${failures})`);
      return failures === 0 ? 0 : 1;
    },
  };
}

/** Page helpers bound to the supplied page's selectors (index.html). */
export function pageHelpers(page) {
  const field = (name) => page.locator(`[data-field="${name}"]`).innerText();
  const idle = () => page.waitForSelector('#busy', { state: 'hidden' });
  return {
    field,
    idle,
    shown: async () => ({
      position: await field('position'), moves: await field('movesRemaining'), score: await field('score'),
      collected: await field('collected'), status: await field('status'),
    }),
    click: async (selector) => { await page.click(selector); await idle(); },
    sessionId: () => page.inputValue('#session-id'),
    /** Independent read of the stored session through the API (not the page's rendered copy). */
    stored: (id) => page.evaluate(async (sid) => {
      const response = await fetch(`/api/sessions/${encodeURIComponent(sid)}`);
      return { status: response.status, body: await response.json() };
    }, id),
    /** Sends an action directly to the API, bypassing the page's disabled controls. */
    act: (id, direction, requestId) => page.evaluate(async ({ sid, dir, rid }) => {
      const response = await fetch(`/api/sessions/${sid}/actions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Request-Id': rid },
        body: JSON.stringify({ type: 'move', direction: dir }),
      });
      return { status: response.status, header: response.headers.get('X-Request-Id'), body: await response.json() };
    }, { sid: id, dir: direction, rid: requestId }),
    moveButtonsDisabled: () => page.$$eval('[data-direction]', (buttons) => buttons.map((b) => b.disabled)),
  };
}
