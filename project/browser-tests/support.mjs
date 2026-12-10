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

/**
 * Independent breadth-first search over (position, gems collected): the shortest winning route for any
 * board in the API's shape. Tests use it so the server's par is checked, not trusted.
 */
export function solveBoard(b) {
  const walls = new Set(b.walls.map((p) => `${p.x},${p.y}`));
  const all = (1 << b.treasures.length) - 1;
  const steps = [['north', 0, -1], ['east', 1, 0], ['south', 0, 1], ['west', -1, 0]];
  const key = (x, y, m) => `${x},${y},${m}`;
  const prev = new Map([[key(b.start.x, b.start.y, 0), null]]);
  const queue = [[b.start.x, b.start.y, 0]];
  while (queue.length) {
    const [cx, cy, cm] = queue.shift();
    for (const [name, dx, dy] of steps) {
      const x = cx + dx; const y = cy + dy;
      if (x < 0 || y < 0 || x >= b.width || y >= b.height || walls.has(`${x},${y}`)) continue;
      const i = b.treasures.findIndex((t) => t.x === x && t.y === y);
      const m = i >= 0 ? cm | (1 << i) : cm;
      const k = key(x, y, m);
      if (prev.has(k)) continue;
      prev.set(k, [key(cx, cy, cm), name]);
      if (x === b.exit.x && y === b.exit.y && m === all) {
        const route = [];
        for (let at = k; prev.get(at); at = prev.get(at)[0]) route.unshift(prev.get(at)[1]);
        return route;
      }
      queue.push([x, y, m]);
    }
  }
  return null;
}

/** First direction from (x,y) that the rules must reject (a wall or the board edge), or null. */
export function blockedDirection(b, x, y) {
  const walls = new Set(b.walls.map((p) => `${p.x},${p.y}`));
  for (const [name, dx, dy] of [['north', 0, -1], ['east', 1, 0], ['south', 0, 1], ['west', -1, 0]]) {
    const nx = x + dx; const ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= b.width || ny >= b.height || walls.has(`${nx},${ny}`)) return name;
  }
  return null;
}

/**
 * Installed before the page loads: wraps the Web Audio constructor so a test can count the tones the
 * game synthesises (window.__tones), without changing what the player hears.
 */
export function audioProbe() {
  window.__tones = [];
  const Base = window.AudioContext || window.webkitAudioContext;
  if (!Base) return;
  class Probe extends Base {
    createOscillator() {
      const osc = super.createOscillator();
      const start = osc.start.bind(osc);
      osc.start = (when) => { window.__tones.push({ type: osc.type, at: performance.now() }); return start(when); };
      return osc;
    }
  }
  window.AudioContext = Probe;
  window.webkitAudioContext = Probe;
}
