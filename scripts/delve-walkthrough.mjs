#!/usr/bin/env node
// Treasure Delve API walkthrough (learner-01). Plays TODAY's daily dungeon over HTTP against a running
// server and prints every request and response. After each rejection it runs an independent GET to show
// the stored state (and the stored leaderboard) did not change.
//
//   node scripts/delve-walkthrough.mjs [BASE_URL] [REQUEST_ID_PREFIX] [--keep-playing] [--no-score]
//   node scripts/delve-walkthrough.mjs http://127.0.0.1:5055 td-daily
//
// Every request sends a fixed X-Request-Id (<prefix>-NN-...), so it can be found again with
//   grep '<prefix>-05-wall' <workspace>/api.log
// --keep-playing  stop after two moves and leave the session in progress (used for the restart evidence)
// --no-score      win, but do not post to the leaderboard
// --leaderboard-down  the server has no Scores table (release runtime whose migration image predates
//                 AddDailyScores): every leaderboard call must be a clean 503 LEADERBOARD_UNAVAILABLE with
//                 its requestId, never a 500, and the stored session must stay unchanged
// Needs Node 18+ (global fetch). Exit 0 = every expected status was returned and every GET was unchanged.

const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith('--')));
const [base = 'http://127.0.0.1:5055', prefix = 'td-daily'] = args.filter((a) => !a.startsWith('--'));
let failures = 0;
let n = 0;

async function call(expected, label, method, path, body, raw = false) {
  n += 1;
  const rid = `${prefix}-${String(n).padStart(2, '0')}-${label}`;
  const headers = { 'X-Request-Id': rid };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(base + path, {
    method, headers, body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
  });
  const text = await response.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  const shown = body === undefined ? '' : `  body: ${raw ? body : JSON.stringify(body)}`;
  console.log(`\n### ${method} ${path}  (X-Request-Id: ${rid})${shown}`);
  console.log(`HTTP ${response.status} · X-Request-Id: ${response.headers.get('x-request-id')} · X-Lab-Release: ${response.headers.get('x-lab-release')}`);
  console.log(text.length > 400 ? `${text.slice(0, 400)}…` : text);
  const ok = response.status === expected;
  console.log(`-> ${ok ? 'ok  ' : 'FAIL'} expected ${expected}, got ${response.status}`);
  if (!ok) failures += 1;
  if (json && json.code && expected >= 400) {
    const idOk = json.requestId === rid && response.headers.get('x-request-id') === rid;
    console.log(`-> ${idOk ? 'ok  ' : 'FAIL'} error code ${json.code}; requestId ${json.requestId} matches body and header`);
    if (!idOk) failures += 1;
  }
  return json;
}

function same(label, before, after) {
  const ok = JSON.stringify(before) === JSON.stringify(after);
  console.log(`-> ${ok ? 'ok  ' : 'FAIL'} ${label}`);
  if (!ok) failures += 1;
}

/** Independent breadth-first search over (position, gems collected): the shortest winning route. */
function solve(b) {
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

/** A direction from the start that the rules must reject (wall or board edge). */
function blockedFromStart(b) {
  const walls = new Set(b.walls.map((p) => `${p.x},${p.y}`));
  const steps = [['north', 0, -1], ['east', 1, 0], ['south', 0, 1], ['west', -1, 0]];
  for (const [name, dx, dy] of steps) {
    const x = b.start.x + dx; const y = b.start.y + dy;
    if (x < 0 || y < 0 || x >= b.width || y >= b.height || walls.has(`${x},${y}`)) return name;
  }
  return null;
}

console.log(`Treasure Delve daily walkthrough against ${base} (request IDs ${prefix}-NN-*)`);
const daily = await call(200, 'daily', 'GET', '/api/daily');
const { board, info } = daily;
const route = solve(board);
console.log(`board ${info.boardId} "${info.name}": ${board.width}x${board.height}, ${board.treasures.length} gems, budget ${board.initialMoves}, par ${info.par}; independent solver route ${route?.length} moves`);
same('independent solver agrees with the server par', info.par, route?.length);

const created = await call(201, 'create', 'POST', '/api/sessions', { boardId: info.boardId });
const id = created.sessionId;
console.log(`session ID: ${id}`);
const get = async (label) => (await call(200, label, 'GET', `/api/sessions/${id}`));

console.log('\n== Rejections while playing: each is followed by an independent GET');
let confirmedState = (await get('get-start')).state;
const blocked = blockedFromStart(board);
if (blocked) {
  await call(409, 'blocked', 'POST', `/api/sessions/${id}/actions`, { type: 'move', direction: blocked });
  same(`GET unchanged after the blocked move (${blocked})`, confirmedState, (await get('get-after-blocked')).state);
}
await call(400, 'malformed', 'POST', `/api/sessions/${id}/actions`, '{', true);
same('GET unchanged after malformed JSON', confirmedState, (await get('get-after-malformed')).state);
await call(400, 'bad-direction', 'POST', `/api/sessions/${id}/actions`, { type: 'move', direction: 'up' });
same('GET unchanged after an unknown direction', confirmedState, (await get('get-after-bad-direction')).state);
await call(409, 'score-early', 'POST', `/api/sessions/${id}/score`, { name: 'Early' });
await call(409, 'route-early', 'GET', `/api/sessions/${id}/solution`);
same('GET unchanged after the early score and route requests', confirmedState, (await get('get-after-early')).state);

console.log('\n== Hint: advice from the STORED state only (a forged body is ignored); never changes state');
const hint = await call(200, 'hint', 'POST', `/api/sessions/${id}/hint`,
  { state: { position: { x: board.exit.x, y: board.exit.y }, score: 9999, movesRemaining: 99 } });
console.log(`hint source ${hint?.source}, advice ${hint?.hint?.action?.direction ?? 'none'}`);
same('GET unchanged after the hint', confirmedState, (await get('get-after-hint')).state);

const playTo = flags.has('--keep-playing') ? 2 : route.length;
console.log(`\n== Play ${playTo} of the ${route.length} par-route moves`);
for (const direction of route.slice(0, playTo)) {
  confirmedState = (await call(200, `move-${direction}`, 'POST', `/api/sessions/${id}/actions`, { type: 'move', direction })).state;
}
console.log(`state: ${JSON.stringify(confirmedState)}`);
if (flags.has('--keep-playing')) {
  console.log(`\nLeft in progress for the restart check: session ${id}`);
  console.log(failures === 0 ? 'PASS delve walkthrough (in progress)' : `FAIL delve walkthrough (${failures})`);
  process.exit(failures === 0 ? 0 : 1);
}

console.log('\n== After the win: every further action is rejected and storage is unchanged');
await call(409, 'after-win', 'POST', `/api/sessions/${id}/actions`, { type: 'move', direction: 'north' });
same('GET unchanged after the completed-session action', confirmedState, (await get('get-after-win')).state);
const solution = await call(200, 'route', 'GET', `/api/sessions/${id}/solution`);
same('the revealed par route has par steps', info.par, solution?.route?.length);

if (flags.has('--leaderboard-down')) {
  console.log('\n== Leaderboard down: a clear 503 with its requestId, never a 500; the won session is untouched');
  await call(503, 'leaderboard-down', 'GET', `/api/leaderboard/${info.boardId}?top=50`);
  await call(503, 'score-down', 'POST', `/api/sessions/${id}/score`, { name: 'Walkthrough' });
  same('GET unchanged after the failed score post', confirmedState, (await get('get-after-score-down')).state);
} else if (!flags.has('--no-score')) {
  console.log('\n== Leaderboard: the body may claim anything; the server reads moves and score from the stored session');
  const lbBefore = await call(200, 'leaderboard-before', 'GET', `/api/leaderboard/${info.boardId}?top=50`);
  await call(400, 'bad-name', 'POST', `/api/sessions/${id}/score`, { name: '<script>' });
  same('leaderboard unchanged after the unsafe name', lbBefore?.total, (await call(200, 'leaderboard-after-bad-name', 'GET', `/api/leaderboard/${info.boardId}?top=50`))?.total);
  const posted = await call(201, 'score', 'POST', `/api/sessions/${id}/score`, { name: 'Walkthrough', movesUsed: 1, score: 99999 });
  same('recorded movesUsed comes from storage (not the forged 1)', board.initialMoves - confirmedState.movesRemaining, posted?.entry?.movesUsed);
  same('recorded score comes from storage (not the forged 99999)', confirmedState.score, posted?.entry?.score);
  const lbAfter = await call(200, 'leaderboard-after', 'GET', `/api/leaderboard/${info.boardId}?top=50`);
  await call(409, 'score-again', 'POST', `/api/sessions/${id}/score`, { name: 'Again' });
  same('leaderboard unchanged after the duplicate submission', lbAfter, await call(200, 'leaderboard-after-dup', 'GET', `/api/leaderboard/${info.boardId}?top=50`));
}
same('GET still equals the won envelope', confirmedState, (await get('get-final')).state);

console.log(failures === 0 ? `\nPASS delve walkthrough (session ${id})` : `\nFAIL delve walkthrough (${failures})`);
process.exit(failures === 0 ? 0 : 1);
