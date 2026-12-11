// Supplied page logic: renders confirmed state only. Busy/error is UI state, separate from
// the game's playing/won/lost status. No automatic state-changing retries.
// Daily challenge redesign: the same contract, presented as a game. Every effect below is triggered by
// a state the server has already confirmed; the page never predicts or applies a move itself.
import {
  getBoard, getBoardInfo, getDaily, createSession, loadSession, sendAction, requestHint,
  getSolution, submitScore, getLeaderboard,
} from './client.js';
import { sound, radio, burst, confetti, reducedMotion } from './fx.js';
import { createDungeon } from './scene3d.js';

const $ = (selector) => document.querySelector(selector);
const DIRS = { north: [0, -1], east: [1, 0], south: [0, 1], west: [-1, 0] };
const GEM_COLORS = { 10: '#34d399', 20: '#60a5fa', 30: '#c084fc', 50: '#fb7185' };
const gemColor = (value) => GEM_COLORS[value] ?? '#f5c451';

const boards = new Map(); // boardId -> { board, info }
let daily = null;         // today's { board, info }
let current = null;       // the board on screen: the session's board, or the daily preview
let builtFor = null;      // board ID the grid cells were built for
let confirmed = null;     // the last envelope the server confirmed
let busy = false;
let pendingDirection = null; // one buffered keyboard move, sent after the current request finishes
let trail = new Set();
let facing = 'south';
let leaderboardTimer = null;

// The 3D dungeon (WebGL). Presentation only: it is handed the board and each confirmed state. Without
// WebGL it is null and the flat board is the view.
const dungeon = (() => {
  try { return createDungeon(document.querySelector('#scene3d'), { reducedMotion }); } catch { return null; }
})();
const in3d = () => Boolean(dungeon) && document.querySelector('#stage').dataset.view === '3d';

// >>> P5 owned (learner-01): resumable session link
// The address bar carries only the session ID (#session=<id>); the state always comes from the server.
// Read it before the first render, which rewrites the link from the confirmed session.
function readSessionLink() {
  const match = /^#session=([^&]+)$/.exec(window.location.hash);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return null; // review correction: a malformed escape (URIError) must not stop the page loading
  }
}

function writeSessionLink() {
  const target = confirmed ? `#session=${encodeURIComponent(confirmed.sessionId)}` : '';
  if (window.location.hash !== target) {
    history.replaceState(null, '', window.location.pathname + window.location.search + target);
  }
}

const linkedSessionId = readSessionLink();
// <<< P5 owned

// --- Boards -----------------------------------------------------------------------------------------
async function fetchBoard(boardId) {
  if (boards.has(boardId)) return boards.get(boardId);
  const [board, info] = await Promise.all([getBoard(boardId), getBoardInfo(boardId)]);
  const entry = { board, info };
  boards.set(boardId, entry);
  return entry;
}

const cellAt = (x, y) => $(`#board .cell[data-x="${x}"][data-y="${y}"]`);
const isWall = (x, y) => current.board.walls.some((w) => w.x === x && w.y === y);

const gemSvg = (value) => `<svg viewBox="0 0 32 32" aria-hidden="true" style="--gem:${gemColor(value)}">
  <path d="M8 4h16l6 8-14 17L2 12z" fill="var(--gem)"/><path d="M8 4l4 8h8l4-8" fill="rgba(255,255,255,.45)"/>
  <path d="M2 12h28L16 29z" fill="rgba(0,0,0,.22)"/><path d="M12 12l4 17 4-17" fill="rgba(255,255,255,.18)"/></svg>`;

/** Builds the grid once per board; later renders only toggle classes so CSS transitions can run. */
function buildBoard() {
  const { board } = current;
  const grid = $('#board');
  const stage = $('#stage');
  stage.style.setProperty('--cols', board.width);
  stage.style.setProperty('--rows', board.height);
  stage.dataset.kind = current.info.kind;
  grid.replaceChildren();
  for (let y = 0; y < board.height; y += 1) {
    for (let x = 0; x < board.width; x += 1) {
      const cell = document.createElement('div');
      cell.className = 'cell';
      cell.dataset.x = String(x);
      cell.dataset.y = String(y);
      cell.setAttribute('role', 'gridcell');
      const treasure = board.treasures.find((t) => t.x === x && t.y === y);
      if (isWall(x, y)) {
        cell.classList.add('wall', `wall-${(x * 7 + y * 3) % 3}`);
        cell.setAttribute('aria-label', 'wall');
      } else if (treasure) {
        cell.classList.add('treasure');
        cell.dataset.treasure = treasure.id;
        cell.innerHTML = `<span class="gem" style="--d:${(x + y) % 5}">${gemSvg(treasure.value)}</span>`;
        cell.setAttribute('aria-label', `treasure worth ${treasure.value}`);
      } else if (board.exit.x === x && board.exit.y === y) {
        cell.classList.add('exit');
        cell.innerHTML = '<span class="portal"><span class="lock" aria-hidden="true"></span></span>';
        cell.setAttribute('aria-label', 'exit portal');
      } else if (board.start.x === x && board.start.y === y) {
        cell.classList.add('start');
      }
      if ((x + y) % 2) cell.classList.add('alt');
      grid.append(cell);
    }
  }
  $('#gems').replaceChildren(...board.treasures.map((t) => {
    const slot = document.createElement('span');
    slot.className = 'gem-slot';
    slot.dataset.treasure = t.id;
    slot.title = `${t.id}: worth ${t.value}`;
    slot.innerHTML = `${gemSvg(t.value)}<span>${t.value}</span>`;
    return slot;
  }));
  builtFor = board.id;
  clearRoute();
  dungeon?.setBoard(board); // synchronous: the next paintBoard hands it a state for this board
}

function setCurrent(entry) {
  if (!entry) return;
  current = entry;
  if (builtFor !== entry.board.id) buildBoard();
}

// --- Rendering --------------------------------------------------------------------------------------
function render() {
  if (confirmed && boards.has(confirmed.boardId)) setCurrent(boards.get(confirmed.boardId));
  else if (!confirmed && daily) setCurrent(daily);
  else if (!current && boards.has('reference')) setCurrent(boards.get('reference'));

  const s = confirmed?.state;
  if (current) paintBoard(s);
  renderHeader();
  renderHud(s);

  const show = (field, value) => { $(`[data-field="${field}"]`).textContent = value; };
  show('position', s ? `(${s.position.x},${s.position.y})` : '-');
  show('movesRemaining', s ? String(s.movesRemaining) : '-');
  show('score', s ? String(s.score) : '-');
  show('collected', s ? (s.collected.length ? s.collected.join(', ') : 'none') : '-');
  show('status', s ? s.status : '-');
  $('[data-field="status"]').dataset.status = s?.status ?? '';
  if (confirmed) $('#session-id').value = confirmed.sessionId;
  renderOutcome(s);
  renderResult(s);
  renderLeaderboardCard();
  writeSessionLink();
  syncControls();
}

function paintBoard(s) {
  const { board } = current;
  const stage = $('#stage');
  const collected = s?.collected ?? [];
  const allCollected = board.treasures.every((t) => collected.includes(t.id));
  for (const cell of document.querySelectorAll('#board .cell')) {
    const x = Number(cell.dataset.x);
    const y = Number(cell.dataset.y);
    const here = Boolean(s) && s.position.x === x && s.position.y === y;
    cell.classList.toggle('player', here);
    cell.classList.toggle('visited', trail.has(`${x},${y}`) && !here);
    if (cell.dataset.treasure) cell.classList.toggle('collected', collected.includes(cell.dataset.treasure));
    if (cell.classList.contains('exit')) cell.classList.toggle('open', Boolean(s) && allCollected);
  }
  dungeon?.setState(s, {
    sessionId: confirmed?.sessionId ?? null,
    trail,
    facing,
    oil: s ? s.movesRemaining / board.initialMoves : 1,
  });
  const player = $('#player');
  player.hidden = !s;
  if (s) {
    stage.style.setProperty('--x', s.position.x);
    stage.style.setProperty('--y', s.position.y);
    stage.style.setProperty('--tx', `${((s.position.x + 0.5) / board.width) * 100}%`);
    stage.style.setProperty('--ty', `${((s.position.y + 0.5) / board.height) * 100}%`);
    player.dataset.facing = facing;
  }
  stage.classList.toggle('lit', !s);
  stage.dataset.status = s?.status ?? 'preview';
  $('#intro').hidden = Boolean(confirmed);
}

function renderHeader() {
  if (!current) return;
  const { board, info } = current;
  const name = info.kind === 'daily' ? `${info.name}` : info.kind === 'practice' ? info.name : 'Classic job · 3×3';
  $('#board-name').textContent = name;
  const gold = board.treasures.reduce((sum, t) => sum + t.value, 0);
  $('#board-sub').textContent =
    `${board.width}×${board.height} · ${board.treasures.length} ${board.treasures.length === 1 ? 'gem' : 'gems'} · ${gold} gold · ${board.initialMoves} moves of oil`;
  const par = $('#par-chip');
  par.hidden = false;
  par.textContent = `par ${info.par}`;
  // The mode bar shows which kind of dungeon is on screen.
  $('#play-daily').classList.toggle('active', info.kind === 'daily');
  $('#play-practice').classList.toggle('active', info.kind === 'practice');
  $('#new-game').classList.toggle('active', info.kind !== 'daily' && info.kind !== 'practice');

  // Intro card: describes the board on screen when no game is running.
  const intro = info.kind === 'daily';
  $('#intro-kicker').textContent = intro ? `${info.name} · ${formatDate(info.date)}` : 'Classic';
  $('#intro-title').textContent = intro ? "Today's heist is on" : 'The original 3×3 job';
  $('#intro-budget').textContent = `${board.initialMoves} moves`;
  $('#intro-par').textContent = intro
    ? `Everyone gets the same map today. Par is ${info.par}: the shortest possible route, proven by the server's solver.`
    : `Par is ${info.par}. Start a game from the buttons above.`;
}

function renderHud(s) {
  const meter = $('#meter');
  if (!current || !s) {
    $('#meter-fill').style.width = '100%';
    $('#meter-text').textContent = current ? `${current.board.initialMoves} moves` : '–';
    $('#meter-par').hidden = true;
    meter.classList.remove('low');
  } else {
    const total = current.board.initialMoves;
    $('#meter-fill').style.width = `${(s.movesRemaining / total) * 100}%`;
    $('#meter-text').textContent = `${s.movesRemaining} / ${total}`;
    const parLine = $('#meter-par');
    parLine.hidden = false;
    parLine.style.left = `${((total - current.info.par) / total) * 100}%`;
    meter.classList.toggle('low', s.status === 'playing' && s.movesRemaining <= Math.max(3, Math.ceil(total * 0.15)));
  }
  const collected = s?.collected ?? [];
  for (const slot of document.querySelectorAll('.gem-slot')) {
    slot.classList.toggle('got', collected.includes(slot.dataset.treasure));
  }
  renderHeat(s);
  drawMinimap(s);
}

/** Heat stars (presentation only): they rise as the lantern oil is spent; five after a lost run. */
function renderHeat(s) {
  const total = current?.board.initialMoves ?? 1;
  const stars = !s ? 0 : s.status === 'lost' ? 5 : s.status === 'won' ? 0
    : Math.min(5, Math.floor((1 - s.movesRemaining / total) * 6));
  const heat = $('#heat');
  heat.dataset.level = String(stars);
  heat.setAttribute('aria-label', `Heat level ${stars} of 5`);
  [...heat.children].forEach((star, i) => star.classList.toggle('on', i < stars));
  $('#stage').dataset.heat = s && (stars >= 4) ? 'high' : '';
}

/** A north-up minimap of the board: towers, gems still in their cases, the getaway car and you. */
function drawMinimap(s) {
  const canvas = $('#minimap');
  if (!current) return;
  const g = canvas.getContext('2d');
  const { board } = current;
  const size = canvas.width;
  const cell = (size * 0.78) / Math.max(board.width, board.height);
  const ox = (size - cell * board.width) / 2;
  const oy = (size - cell * board.height) / 2;
  g.clearRect(0, 0, size, size);
  g.save();
  g.beginPath();
  g.arc(size / 2, size / 2, size / 2 - 3, 0, Math.PI * 2);
  g.clip();
  g.fillStyle = '#0f3550';
  g.fillRect(0, 0, size, size);
  g.fillStyle = '#c99a63';
  g.fillRect(ox - cell * 0.6, oy - cell * 0.6, cell * (board.width + 1.2), cell * (board.height + 1.2));
  const collected = s?.collected ?? [];
  for (let y = 0; y < board.height; y += 1) {
    for (let x = 0; x < board.width; x += 1) {
      const px = ox + x * cell;
      const py = oy + y * cell;
      if (isWall(x, y)) {
        g.fillStyle = '#5b4d93';
        g.fillRect(px + 1, py + 1, cell - 2, cell - 2);
        g.strokeStyle = '#ff3e9a';
        g.lineWidth = 1;
        g.strokeRect(px + 1.5, py + 1.5, cell - 3, cell - 3);
      } else {
        g.fillStyle = trail.has(`${x},${y}`) ? '#4a3f52' : '#2b2a3b';
        g.fillRect(px + 0.5, py + 0.5, cell - 1, cell - 1);
      }
    }
  }
  for (const t of board.treasures) {
    if (collected.includes(t.id)) continue;
    g.fillStyle = gemColor(t.value);
    g.beginPath();
    g.arc(ox + (t.x + 0.5) * cell, oy + (t.y + 0.5) * cell, cell * 0.26, 0, Math.PI * 2);
    g.fill();
  }
  const open = s && board.treasures.every((t) => collected.includes(t.id));
  g.fillStyle = open ? '#22e4ff' : '#ff3355';
  g.fillRect(ox + (board.exit.x + 0.18) * cell, oy + (board.exit.y + 0.3) * cell, cell * 0.64, cell * 0.4);
  if (s) {
    const cx = ox + (s.position.x + 0.5) * cell;
    const cy = oy + (s.position.y + 0.5) * cell;
    const angle = { north: 0, east: Math.PI / 2, south: Math.PI, west: -Math.PI / 2 }[facing] ?? Math.PI;
    g.translate(cx, cy);
    g.rotate(angle);
    g.fillStyle = '#ffffff';
    g.strokeStyle = '#1a0b2e';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(0, -cell * 0.42);
    g.lineTo(cell * 0.32, cell * 0.32);
    g.lineTo(0, cell * 0.16);
    g.lineTo(-cell * 0.32, cell * 0.32);
    g.closePath();
    g.stroke();
    g.fill();
  }
  g.restore();
  g.strokeStyle = 'rgba(255,255,255,0.85)';
  g.lineWidth = 3;
  g.beginPath();
  g.arc(size / 2, size / 2, size / 2 - 3, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = '#ffffff';
  g.font = 'bold 13px "Segoe UI", sans-serif';
  g.textAlign = 'center';
  g.fillText('N', size / 2, 17);
}

// >>> P5 owned (learner-01): completed-game message and move controls
/** Shown only for a confirmed won/lost state; the server still rejects any later action (409 GAME_COMPLETE). */
function renderOutcome(s) {
  const box = $('#game-over');
  const complete = Boolean(s) && s.status !== 'playing';
  box.hidden = !complete;
  box.dataset.outcome = complete ? s.status : '';
  box.textContent = !complete ? ''
    : s.status === 'won'
      ? `You won with score ${s.score}! The game is complete: choose New game to play again.`
      : `Out of moves: you lost with score ${s.score}. The game is complete: choose New game to play again.`;
}

/** Every button is disabled while a request is pending; move buttons also stay disabled once the game is complete. */
function syncControls() {
  $('#busy').hidden = !busy;
  const complete = Boolean(confirmed) && confirmed.state.status !== 'playing';
  for (const button of document.querySelectorAll('button:not([data-free])')) {
    button.disabled = busy || (complete && button.hasAttribute('data-direction'));
  }
}

function setBusy(value) {
  busy = value;
  syncControls();
}
// <<< P5 owned

// >>> P5 owned (learner-01): gap 3, failures explain themselves in the dungeon's own words
/**
 * What happened, what is safe and what to do next, for each code the server (or the network) can return.
 * Uses only the last CONFIRMED state and the board layout; it never guesses a new state. The code and
 * request ID stay in the line (see showError) so every failure can still be traced in api.log.
 */
function inWorld(error, { direction = null } = {}) {
  const s = confirmed?.state;
  switch (error.code) {
    case 'ILLEGAL_ACTION': {
      if (!direction || !s || !current) return error.message;
      const [dx, dy] = DIRS[direction];
      const x = s.position.x + dx;
      const y = s.position.y + dy;
      const offMap = x < 0 || y < 0 || x >= current.board.width || y >= current.board.height;
      return offMap
        ? `The map ends to the ${direction}: that is the edge of the dungeon. No oil was spent; try another way.`
        : `Solid rock blocks the way ${direction}. No oil was spent; try another way.`;
    }
    case 'GAME_COMPLETE':
      return 'This run is already over, so nothing changed. Choose Try again or another game to play on.';
    case 'SAVE_FAILED':
      return s
        ? `The dungeon shook and your move was not saved. You are still at (${s.position.x},${s.position.y}) with ${s.movesRemaining} moves of oil; try the move again.`
        : error.message;
    case 'HINT_UNAVAILABLE':
      return 'The oracle is silent right now (the hint service is down). Your game is unchanged; keep playing without it.';
    case 'LEADERBOARD_UNAVAILABLE':
      return 'The leaderboard is closed on this server right now. Your run is saved; post it later from this same link.';
    case 'NETWORK_ERROR':
      return 'The server could not be reached, so nothing was changed. Check the connection and try again.';
    default:
      return error.message;
  }
}

function showError(error, context = {}) {
  const box = $('#error');
  if (!error) { box.hidden = true; box.textContent = ''; box.dataset.code = ''; return; }
  box.hidden = false;
  box.dataset.code = error.code ?? 'ERROR';
  box.textContent = `${error.code ?? 'ERROR'}: ${inWorld(error, context)}` + (error.requestId ? ` (request ${error.requestId})` : '');
}
// <<< P5 owned

/** Runs one request; confirmed state is assigned only after the awaited request succeeds. */
async function perform(work, { direction = null } = {}) {
  const before = confirmed;
  $('#stage').classList.remove('shake');
  setBusy(true);
  showError(null);
  try {
    confirmed = await work();
  } catch (error) {
    showError(error, { direction }); // recoverable: the previous confirmed state stays on screen
    if (error.code === 'ILLEGAL_ACTION') bump(direction);
    pendingDirection = null;
  } finally {
    updateTrail(before, confirmed);
    setBusy(false);
    render();
    react(before, confirmed);
    if (pendingDirection) {
      const next = pendingDirection;
      pendingDirection = null;
      move(next);
    }
  }
}

/** Starts a server session on a board and makes sure its layout is loaded before it is shown. */
function startGame(boardId) {
  dismissHint();
  return perform(async () => {
    const session = await createSession(boardId);
    await fetchBoard(session.boardId);
    return session;
  });
}

// >>> P5 owned (learner-01): load with recovery guidance for a missing session
/** Loads a stored session; a missing one explains the recovery instead of showing stale state. */
function loadStored(sessionId) {
  return perform(async () => {
    try {
      const session = await loadSession(sessionId);
      await fetchBoard(session.boardId);
      return session;
    } catch (error) {
      if (error.code === 'NOT_FOUND') {
        error.message = `Session ${sessionId} was not found in this database. Choose New game to start again.`;
      }
      throw error;
    }
  });
}

window.addEventListener('hashchange', () => {
  const id = readSessionLink();
  if (id && id !== confirmed?.sessionId) loadStored(id);
});
// <<< P5 owned

// --- Reactions to confirmed changes (presentation only) ---------------------------------------------
function updateTrail(before, after) {
  if (!after) { trail = new Set(); return; }
  if (!before || before.sessionId !== after.sessionId) {
    trail = loadTrail(after.sessionId);
  }
  trail.add(`${after.state.position.x},${after.state.position.y}`);
  saveTrail(after.sessionId);
}

function loadTrail(sessionId) {
  try {
    const saved = JSON.parse(localStorage.getItem('delve:trail') ?? 'null');
    if (saved?.sessionId === sessionId) return new Set(saved.cells);
  } catch { /* ignore a corrupt cosmetic trail */ }
  return new Set();
}

function saveTrail(sessionId) {
  localStorage.setItem('delve:trail', JSON.stringify({ sessionId, cells: [...trail] }));
}

/** Screen position of a tile: projected from the 3D scene, or the flat cell's centre. */
function cellCenter(x, y) {
  if (in3d()) return dungeon.project(x, y);
  const cell = cellAt(x, y);
  if (!cell) return null;
  const r = cell.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

function floatText(x, y, text, tone = 'gold') {
  const at = cellCenter(x, y);
  if (!at) return;
  const layer = $('#float-layer');
  const box = layer.getBoundingClientRect();
  const el = document.createElement('div');
  el.className = `float-text ${tone}`;
  el.textContent = text;
  el.style.left = `${at.x - box.left}px`;
  el.style.top = `${at.y - box.top}px`;
  layer.append(el);
  setTimeout(() => el.remove(), 1200);
}

/** Sparkles at a tile: real 3D particles in the dungeon, or the flat overlay in 2D. */
function sparkle(x, y, color, count) {
  if (in3d()) { dungeon.burst(x, y, color, count); return; }
  const at = cellCenter(x, y);
  if (at) burst(at.x, at.y, color, count);
}

function react(before, after) {
  if (!after || !current) return;
  const s = after.state;
  const sameSession = before && before.sessionId === after.sessionId;
  if (!sameSession) {
    if (s.status === 'playing' && s.movesRemaining === current.board.initialMoves) sound.start();
    clearRoute();
    refreshLeaderboard();
    return;
  }
  const b = before.state;
  if (b.position.x !== s.position.x || b.position.y !== s.position.y) {
    sound.step();
    dismissHint();
  }
  const fresh = s.collected.filter((id) => !b.collected.includes(id));
  for (const id of fresh) {
    const t = current.board.treasures.find((tr) => tr.id === id);
    if (t) sparkle(t.x, t.y, gemColor(t.value));
    if (t) floatText(t.x, t.y, `+$${t.value}`);
    sound.gem();
    const slot = document.querySelector(`.gem-slot[data-treasure="${id}"]`);
    slot?.classList.add('pop');
    setTimeout(() => slot?.classList.remove('pop'), 600);
  }
  const allNow = current.board.treasures.every((t) => s.collected.includes(t.id));
  const allBefore = current.board.treasures.every((t) => b.collected.includes(t.id));
  if (allNow && !allBefore && s.status === 'playing') {
    setTimeout(() => sound.unlock(), 250);
    toast('Getaway car is running: the portal is open!');
  }
  if (b.status === 'playing' && s.status === 'won') {
    sound.win();
    confetti();
    const stars = rating(s);
    showBanner('Heist complete', `+$${s.score} · ${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}`, 'won');
    sparkle(current.board.exit.x, current.board.exit.y, '#4fd1c5', 60);
    recordDailyWin();
  } else if (b.status === 'playing' && s.status === 'lost') {
    sound.lose();
    showBanner('Lights out', 'Your lantern went out before the getaway', 'lost');
  } else if (s.status === 'playing' && s.movesRemaining <= 3) {
    sound.tick();
  }
}

/** A rejected move: the server said no, so the sprite only nudges towards the wall and back. */
function bump(direction) {
  sound.bump();
  dungeon?.bump(direction);
  const stage = $('#stage');
  if (direction) $('#player').dataset.bump = direction;
  stage.classList.remove('shake');
  void stage.offsetWidth; // restart the animation
  stage.classList.add('shake');
  // The shake plays once; the class stays as the mark of the last rejected move until the next request.
  setTimeout(() => { delete $('#player').dataset.bump; }, 380);
}

let bannerTimer = null;
/** The big end-of-run title card over the city (presentation only; the result card holds the facts). */
function showBanner(title, sub, tone) {
  const el = $('#banner');
  el.querySelector('.banner-title').textContent = title;
  el.querySelector('.banner-sub').textContent = sub;
  el.dataset.tone = tone;
  el.hidden = false;
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => { el.hidden = true; }, 3800);
}

let toastTimer = null;
function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.hidden = false;
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
}

// --- Moves and input --------------------------------------------------------------------------------
function move(direction) {
  if (!confirmed) { showError({ code: 'NO_SESSION', message: 'Choose New game or Load session first.' }); return; }
  if (confirmed.state.status !== 'playing') return;
  if (busy) { pendingDirection = direction; return; }
  facing = direction;
  const fail = $('#fail-next').checked;
  $('#fail-next').checked = false; // the failure hook applies to one request only
  perform(() => sendAction(confirmed.sessionId, direction, fail), { direction });
}

for (const button of document.querySelectorAll('[data-direction]')) {
  button.addEventListener('click', () => {
    if (!confirmed) { showError({ code: 'NO_SESSION', message: 'Choose New game or Load session first.' }); return; }
    move(button.dataset.direction);
  });
}

const KEYS = {
  ArrowUp: 'north', ArrowRight: 'east', ArrowDown: 'south', ArrowLeft: 'west',
  w: 'north', d: 'east', s: 'south', a: 'west', W: 'north', D: 'east', S: 'south', A: 'west',
};
document.addEventListener('keydown', (event) => {
  if (event.target.closest('input, textarea, select') || event.metaKey || event.ctrlKey || event.altKey) return;
  const direction = KEYS[event.key];
  if (direction) {
    event.preventDefault();
    if (!confirmed) { if (!busy) startGame(daily ? daily.info.boardId : 'reference'); return; }
    move(direction);
    flashButton(direction);
  } else if (event.key === 'h' || event.key === 'H') {
    if (!$('#hint').disabled) $('#hint').click();
  }
});

function flashButton(direction) {
  const button = document.querySelector(`[data-direction="${direction}"]`);
  button.classList.add('pressed');
  setTimeout(() => button.classList.remove('pressed'), 140);
}

// Swipe anywhere on the board, or tap a neighbouring tile.
let swipeStart = null;
$('#stage').addEventListener('pointerdown', (event) => { swipeStart = { x: event.clientX, y: event.clientY }; });
$('#stage').addEventListener('pointerup', (event) => {
  if (!swipeStart || !confirmed) { swipeStart = null; return; }
  const dx = event.clientX - swipeStart.x;
  const dy = event.clientY - swipeStart.y;
  swipeStart = null;
  if (Math.max(Math.abs(dx), Math.abs(dy)) >= 24) {
    move(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'east' : 'west') : (dy > 0 ? 'south' : 'north'));
    return;
  }
  const tile = tileAt(event);
  const direction = tile && neighbourDirection(tile);
  if (direction) move(direction);
});

/** The tile under the pointer: ray-picked in 3D, the grid cell in 2D. */
function tileAt(event) {
  if (in3d()) return dungeon.pick(event.clientX, event.clientY);
  const cell = event.target.closest?.('.cell');
  return cell ? { x: Number(cell.dataset.x), y: Number(cell.dataset.y) } : null;
}

/** The direction to a tile next to the player, if it is one (the server still decides if it is legal). */
function neighbourDirection(tile) {
  if (!confirmed) return null;
  const { x, y } = confirmed.state.position;
  const hit = Object.entries(DIRS).find(([, [dx, dy]]) => dx === tile.x - x && dy === tile.y - y);
  return hit ? hit[0] : null;
}

// --- Hint (advice only) -----------------------------------------------------------------------------
/** After a move or a new game the oracle's advice is out of date: the arrow and its words go. */
function dismissHint() {
  clearHint();
  $('#hint-result').hidden = true;
}

function clearHint() {
  dungeon?.clearHint();
  $('#hint-arrow').hidden = true;
  for (const b of document.querySelectorAll('[data-direction].suggested')) b.classList.remove('suggested');
}

$('#hint').addEventListener('click', async () => {
  if (!confirmed) { showError({ code: 'NO_SESSION', message: 'Choose New game or Load session first.' }); return; }
  const box = $('#hint-result');
  setBusy(true);
  showError(null);
  try {
    const advice = await requestHint(confirmed.sessionId); // advice only: confirmed state is not replaced
    box.hidden = false;
    box.dataset.source = advice.source;
    box.textContent = advice.hint
      ? `Hint (${advice.source}): ${advice.hint.action.direction} - ${advice.hint.explanation}`
      : `Hint (${advice.source}): none - no permitted move`;
    if (advice.hint) showHintArrow(advice.hint.action.direction);
    sound.hint();
  } catch (error) {
    box.hidden = true;
    showError(error);
  } finally {
    setBusy(false);
    if (pendingDirection) { const next = pendingDirection; pendingDirection = null; move(next); }
  }
});

function showHintArrow(direction) {
  clearHint();
  const [dx, dy] = DIRS[direction] ?? [0, 0];
  const arrow = $('#hint-arrow');
  arrow.dataset.points = direction; // not data-direction: that attribute marks the move buttons
  arrow.style.setProperty('--hx', confirmed.state.position.x + dx);
  arrow.style.setProperty('--hy', confirmed.state.position.y + dy);
  arrow.hidden = false;
  dungeon?.showHint(direction, confirmed.state.position.x + dx, confirmed.state.position.y + dy);
  document.querySelector(`button[data-direction="${direction}"]`)?.classList.add('suggested');
}

// --- Result card, sharing, par route ----------------------------------------------------------------
function movesUsed(s) { return current.board.initialMoves - s.movesRemaining; }

function rating(s) {
  if (s.status !== 'won') return 0;
  const over = movesUsed(s) - current.info.par;
  return over <= 0 ? 3 : over <= 2 ? 2 : 1;
}

function renderResult(s) {
  const card = $('#result');
  const complete = Boolean(s) && s.status !== 'playing' && current;
  card.hidden = !complete;
  if (!complete) return;
  const { info, board } = current;
  const stars = rating(s);
  card.dataset.outcome = s.status;
  $('#result-stars').innerHTML = [1, 2, 3].map((i) => `<span class="star ${i <= stars ? 'on' : ''}" style="--i:${i}">★</span>`).join('');
  const used = movesUsed(s);
  const over = used - info.par;
  if (s.status === 'won') {
    $('#result-title').textContent = stars === 3 ? 'Perfect run! You matched par.' : stars === 2 ? 'So close to par!' : 'Dungeon cleared!';
    $('#result-line').textContent = `${used} moves · par ${info.par}${over > 0 ? ` (+${over})` : ''} · ${s.score} gold`;
  } else {
    $('#result-title').textContent = 'Your lantern went out.';
    $('#result-line').textContent = `${s.collected.length} of ${board.treasures.length} gems · ${s.score} gold · par was ${info.par}`;
  }

  const submitted = mySubmissions()[confirmed.sessionId];
  const canSubmit = info.kind === 'daily' && s.status === 'won' && !submitted;
  $('#submit-form').hidden = !canSubmit;
  if (canSubmit && !$('#player-name').value) $('#player-name').value = localStorage.getItem('delve:name') ?? '';
  const note = $('#submit-result');
  if (submitted) {
    note.hidden = false;
    note.textContent = `On the leaderboard: #${submitted.rank} of ${submitted.total} today.`;
  } else {
    note.hidden = info.kind === 'daily';
    note.textContent = info.kind === 'daily' ? '' : 'Practice and classic games are unranked. Play the daily challenge for the leaderboard.';
    if (info.kind === 'daily' && s.status !== 'won') { note.hidden = false; note.textContent = 'Only cleared runs can be posted. Try again: the board stays the same all day.'; }
  }
  $('#retry').textContent = info.kind === 'practice' ? 'New cave' : 'Try again';
}

$('#retry').addEventListener('click', () => {
  if (!current) return;
  startGame(current.info.kind === 'practice' ? randomPracticeId() : current.info.boardId);
});

$('#submit-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const name = $('#player-name').value.trim();
  if (!confirmed || !name) return;
  localStorage.setItem('delve:name', name);
  setBusy(true);
  showError(null);
  try {
    const result = await submitScore(confirmed.sessionId, name);
    const mine = mySubmissions();
    mine[confirmed.sessionId] = { rank: result.rank, total: result.total };
    localStorage.setItem('delve:mine', JSON.stringify(mine));
    toast(result.rank === 1 ? 'You are #1 today!' : `Posted: #${result.rank} of ${result.total}`);
    if (result.rank <= 3) confetti();
    sound.unlock();
  } catch (error) {
    showError(error);
  } finally {
    setBusy(false);
    render();
    refreshLeaderboard();
  }
});

function mySubmissions() {
  try { return JSON.parse(localStorage.getItem('delve:mine') ?? '{}') ?? {}; } catch { return {}; }
}

$('#share').addEventListener('click', async () => {
  if (!confirmed || !current) return;
  const s = confirmed.state;
  const { info, board } = current;
  const title = info.kind === 'daily' ? `Treasure Delve · ${info.name.replace('Daily Delve ', 'Daily ')}` : `Treasure Delve · ${info.name}`;
  const stars = '⭐'.repeat(rating(s)) || '💀';
  const gems = board.treasures.map((t) => (s.collected.includes(t.id) ? '💎' : '▫️')).join('');
  const line = s.status === 'won' ? `${movesUsed(s)} moves (par ${info.par})` : 'lantern ran out';
  const text = `${title}\n${stars} ${line}\n${gems} ${s.score} gold\n${window.location.origin}/`;
  try {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ text });
    else { await navigator.clipboard.writeText(text); toast('Result copied: paste it anywhere'); }
  } catch { /* the user closed the share sheet */ }
});

$('#show-route').addEventListener('click', async () => {
  if (!confirmed) return;
  setBusy(true);
  showError(null);
  try {
    const solution = await getSolution(confirmed.sessionId); // the server refuses until the game is complete
    drawRoute(solution.route);
  } catch (error) {
    showError(error);
  } finally {
    setBusy(false);
  }
});

let ghostTimer = null;
function clearRoute() {
  $('#route-layer').replaceChildren();
  dungeon?.clearRoute();
  $('#ghost').hidden = true;
  clearInterval(ghostTimer);
}

/** Draws the par route from the start and walks a ghost along it. */
function drawRoute(route) {
  clearRoute();
  const { board } = current;
  const points = [[board.start.x, board.start.y]];
  for (const direction of route) {
    const [x, y] = points[points.length - 1];
    const [dx, dy] = DIRS[direction];
    points.push([x + dx, y + dy]);
  }
  const svg = $('#route-layer');
  svg.setAttribute('viewBox', `0 0 ${board.width} ${board.height}`);
  const ns = 'http://www.w3.org/2000/svg';
  const line = document.createElementNS(ns, 'polyline');
  line.setAttribute('points', points.map(([x, y]) => `${x + 0.5},${y + 0.5}`).join(' '));
  line.setAttribute('pathLength', '1');
  line.style.setProperty('--steps', route.length);
  svg.append(line);
  dungeon?.showRoute(points);
  const ghost = $('#ghost');
  ghost.hidden = false;
  let i = 0;
  const place = () => {
    ghost.style.setProperty('--gx', points[i][0]);
    ghost.style.setProperty('--gy', points[i][1]);
    dungeon?.setGhost(points[i][0], points[i][1]);
  };
  place();
  ghostTimer = setInterval(() => {
    i += 1;
    if (i >= points.length) { clearInterval(ghostTimer); return; }
    place();
  }, reducedMotion ? 0 : 140);
  toast(`Par route: ${route.length} moves`);
}

// --- Daily challenge chrome: countdown, streak, leaderboard -----------------------------------------
function formatDate(iso) {
  if (!iso) return '';
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

function tickCountdown() {
  if (!daily) return;
  const now = new Date();
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  const left = Math.max(0, next - now.getTime());
  const hh = String(Math.floor(left / 3.6e6)).padStart(2, '0');
  const mm = String(Math.floor((left % 3.6e6) / 6e4)).padStart(2, '0');
  const ss = String(Math.floor((left % 6e4) / 1000)).padStart(2, '0');
  $('#daily-meta').textContent = `par ${daily.info.par} · new in ${hh}:${mm}:${ss}`;
}

function recordDailyWin() {
  if (current?.info.kind !== 'daily') return;
  const wins = new Set(JSON.parse(localStorage.getItem('delve:wins') ?? '[]'));
  wins.add(current.info.date);
  localStorage.setItem('delve:wins', JSON.stringify([...wins]));
  renderStreak();
}

function renderStreak() {
  const wins = new Set(JSON.parse(localStorage.getItem('delve:wins') ?? '[]'));
  const day = new Date();
  const iso = (d) => d.toISOString().slice(0, 10);
  if (!wins.has(iso(day))) day.setUTCDate(day.getUTCDate() - 1);
  let streak = 0;
  while (wins.has(iso(day))) { streak += 1; day.setUTCDate(day.getUTCDate() - 1); }
  const chip = $('#streak');
  chip.hidden = streak === 0;
  chip.textContent = `🔥 ${streak}-day streak`;
}

function leaderboardBoard() {
  return current?.info.kind === 'daily' ? current.info : daily?.info ?? null;
}

function renderLeaderboardCard() {
  $('#leaderboard-card').hidden = !leaderboardBoard();
}

async function refreshLeaderboard() {
  const info = leaderboardBoard();
  if (!info) return;
  try {
    const page = await getLeaderboard(info.boardId);
    $('#lb-error').hidden = true;
    const mine = mySubmissions();
    $('#lb-sub').textContent = `${info.name} · ${page.total} ${page.total === 1 ? 'explorer' : 'explorers'} cleared it · par ${info.par}`;
    $('#lb-empty').hidden = page.entries.length > 0;
    $('#leaderboard').replaceChildren(...page.entries.map((e) => {
      const li = document.createElement('li');
      li.className = 'lb-row' + (mine[e.sessionId] ? ' me' : '') + (e.movesUsed <= info.par ? ' perfect' : '');
      const medal = ['🥇', '🥈', '🥉'][e.rank - 1] ?? `#${e.rank}`;
      li.innerHTML = '<span class="lb-rank"></span><span class="lb-name"></span><span class="lb-moves"></span>';
      li.querySelector('.lb-rank').textContent = medal;
      li.querySelector('.lb-name').textContent = e.name; // textContent: names are user input
      li.querySelector('.lb-moves').textContent = `${e.movesUsed}${e.movesUsed <= info.par ? ' ★' : ''}`;
      return li;
    }));
  } catch (error) {
    // P5 gap 3 (learner-01): the leaderboard is optional and the game keeps working without it, but the
    // card says so (with the request ID) instead of silently showing nothing. Earlier standings stay listed.
    $('#lb-empty').hidden = true;
    $('#lb-sub').textContent = `${info.name} · par ${info.par}`;
    const box = $('#lb-error');
    box.hidden = false;
    box.textContent = `${error.code ?? 'ERROR'}: The leaderboard is closed right now. Your runs are saved and the dungeon still works.`
      + (error.requestId ? ` (request ${error.requestId})` : '');
  }
}

// --- Mode buttons and start-up ----------------------------------------------------------------------
const randomPracticeId = () => `practice-${1 + Math.floor(Math.random() * 999999998)}`;

$('#new-game').addEventListener('click', () => startGame('reference'));
$('#play-practice').addEventListener('click', () => startGame(randomPracticeId()));
$('#play-daily').addEventListener('click', () => startGame(daily ? daily.info.boardId : 'reference'));
$('#intro-play').addEventListener('click', () => startGame(current?.info.boardId ?? 'reference'));
$('#load-session').addEventListener('click', () => loadStored($('#session-id').value.trim()));

const soundButton = $('#sound-toggle');
const syncSound = () => {
  soundButton.setAttribute('aria-pressed', String(sound.on));
  soundButton.firstElementChild.textContent = sound.on ? '🔊' : '🔇';
};
soundButton.addEventListener('click', () => { sound.on = !sound.on; syncSound(); });
syncSound();

// Radio (opt-in, off by default). It plays "Blood In Your Eyes", trying in order:
//   1. a local copy at wwwroot/audio/ (supplied by whoever runs the game; it is git- and docker-ignored, so
//      it is never published with the project),
//   2. YouTube's own embedded player (privacy-enhanced domain), shown in the side column as YouTube requires,
//   3. the built-in synthesised station, with buttons to pick a copy from disk or open the song on YouTube.
// Nothing here touches game state; muting the game stops all of them.
const SONG = {
  id: 'L1k0fxDMmPA',
  title: 'Blood In Your Eyes',
  files: ['audio/blood-in-your-eyes.mp3', 'audio/blood-in-your-eyes.m4a', 'audio/blood-in-your-eyes.ogg'],
};
const YT_ORIGIN = 'https://www.youtube-nocookie.com';
const radioButton = $('#radio-toggle');
let tube = null;        // { frame, ready, timer } while the YouTube player is on
let deck = null;        // { audio, url } while a local copy of the song is playing
let radioCardTimer = null;

function radioOn() { return Boolean(tube) || Boolean(deck) || radio.on; }

function syncRadio() {
  radioButton.setAttribute('aria-pressed', String(radioOn()));
  radioButton.classList.toggle('live', radioOn());
  $('#radio-player').hidden = !radioOn();
}

function announceRadio(station, track) {
  const card = $('#radio-card');
  card.querySelector('.radio-station').textContent = station;
  card.querySelector('.radio-track').textContent = track;
  card.hidden = false;
  card.classList.remove('show');
  void card.offsetWidth;
  card.classList.add('show');
  clearTimeout(radioCardTimer);
  radioCardTimer = setTimeout(() => { card.hidden = true; }, 3200);
}

/** The first bundled copy of the song that exists, or null (a HEAD request, so nothing large is fetched). */
async function findLocalSong() {
  for (const file of SONG.files) {
    try {
      const response = await fetch(file, { method: 'HEAD', cache: 'no-store' });
      if (response.ok) return file;
    } catch { /* offline or blocked: try the next */ }
  }
  return null;
}

/** Plays the song from a URL (a bundled file or a file the player picked), in a small deck in the radio card. */
async function playLocal(src, label, ownedUrl = null) {
  stopSong();
  radio.stop();
  const audio = new Audio(src);
  audio.loop = true;
  audio.volume = 0.7;
  audio.controls = true;
  const panel = document.createElement('div');
  panel.className = 'radio-deck';
  panel.innerHTML = '<div class="disc" aria-hidden="true"></div><strong></strong><span class="muted small"></span>';
  panel.querySelector('strong').textContent = SONG.title;
  panel.querySelector('span').textContent = label;
  panel.append(audio);
  $('#radio-frame').replaceChildren(panel);
  $('#radio-now').textContent = label;
  deck = { audio, url: ownedUrl };
  syncRadio();
  try {
    await audio.play();
    announceRadio(SONG.title, `now playing · ${label}`);
  } catch {
    if (deck?.audio === audio) fallBackToSynth('unplayable');
  }
}

/** The radio button: a local copy if there is one, otherwise YouTube. */
async function startMusic() {
  const file = await findLocalSong();
  if (!sound.on) return;
  if (file) playLocal(file, 'local copy');
  else startSong();
}

function startSong() {
  const frame = document.createElement('iframe');
  const params = new URLSearchParams({
    autoplay: '1', loop: '1', playlist: SONG.id, enablejsapi: '1', playsinline: '1', rel: '0', origin: window.location.origin,
  });
  frame.src = `${YT_ORIGIN}/embed/${SONG.id}?${params}`;
  frame.title = `YouTube player: ${SONG.title}`;
  frame.allow = 'autoplay; encrypted-media; picture-in-picture';
  frame.referrerPolicy = 'strict-origin-when-cross-origin';
  frame.addEventListener('load', () => {
    // Ask the player to report its events (onReady, onError) to this page.
    frame.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), YT_ORIGIN);
  });
  $('#radio-frame').replaceChildren(frame);
  $('#radio-now').textContent = 'via YouTube';
  tube = { frame, ready: false, timer: setTimeout(() => { if (tube && !tube.ready) fallBackToSynth('unreachable'); }, 8000) };
  syncRadio();
  announceRadio(SONG.title, 'now playing · via YouTube');
}

function stopSong() {
  if (deck) {
    deck.audio.pause();
    deck.audio.removeAttribute('src');
    deck.audio.load();
    if (deck.url) URL.revokeObjectURL(deck.url);
    deck = null;
  }
  if (tube) {
    clearTimeout(tube.timer);
    tube = null;
  }
  $('#radio-frame').replaceChildren();
}

/**
 * The video could not play here: keep the music going with the synthesised station, say why, and offer
 * the song on YouTube itself in a new tab. Error 101/150 means its owner does not allow embedding.
 */
function fallBackToSynth(reason) {
  stopSong();
  if (!sound.on || !radio.start()) { syncRadio(); return; }
  const why = reason === 101 || reason === 150 ? 'YouTube blocks it inside other sites'
    : reason === 'unplayable' ? 'that file could not be played'
    : 'YouTube could not be reached';
  const note = document.createElement('div');
  note.className = 'radio-fallback';
  note.innerHTML = `<div><strong>${radio.station.name}</strong><span class="why"></span>
    <span class="radio-actions">
      <label class="yt-link file-link">Choose song file…<input type="file" accept="audio/*" hidden></label>
      <a class="yt-link ghost-link" href="https://www.youtube.com/watch?v=${SONG.id}" target="_blank" rel="noopener noreferrer">YouTube ↗</a>
    </span></div>`;
  note.querySelector('.why').textContent = `“${SONG.title}” can't play here (${why}), so the built-in station is on. Pick your copy of the song to play it in the game.`;
  note.querySelector('input[type=file]').addEventListener('change', (event) => {
    const file = event.target.files?.[0];
    if (!file || !sound.on) return;
    const url = URL.createObjectURL(file);
    playLocal(url, 'your file', url);
  });
  $('#radio-frame').replaceChildren(note);
  $('#radio-now').textContent = 'built-in synth';
  syncRadio();
  announceRadio(radio.station.name, `“${radio.station.track}” · ${radio.station.host}`);
}

function stopRadio() {
  stopSong();
  radio.stop();
  syncRadio();
}

window.addEventListener('message', (event) => {
  if (!tube || event.origin !== YT_ORIGIN || event.source !== tube.frame.contentWindow) return;
  let data;
  try { data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data; } catch { return; }
  if (data?.event === 'onReady' || data?.event === 'initialDelivery' || data?.event === 'infoDelivery') tube.ready = true;
  if (data?.event === 'onError') fallBackToSynth(Number(data.info));
});

radioButton.addEventListener('click', () => {
  if (radioOn()) { stopRadio(); announceRadio('Radio off', ''); return; }
  if (!sound.on) { toast('Turn the sound on to hear the radio'); return; }
  startMusic();
});
soundButton.addEventListener('click', () => { if (!sound.on) stopRadio(); });
document.addEventListener('keydown', (event) => {
  if ((event.key === 'r' || event.key === 'R') && !event.target.closest('input, textarea, select')
    && !event.metaKey && !event.ctrlKey && !event.altKey) radioButton.click();
});
syncRadio();

// --- 3D view (presentation only): the WebGL dungeon, or the flat board with V / the 3D button ------------
const stageEl = $('#stage');
const viewButton = $('#view-toggle');
const syncView = () => {
  const is3d = stageEl.dataset.view === '3d';
  viewButton.setAttribute('aria-pressed', String(is3d));
  viewButton.firstElementChild.textContent = is3d ? '3D' : '2D';
  viewButton.title = is3d ? 'Switch to the flat 2D view (V)' : 'Switch to the 3D view (V)';
  dungeon?.setActive(is3d);
};
function setView(view) {
  stageEl.dataset.view = dungeon ? view : '2d';
  localStorage.setItem('delve:view', view);
  syncView();
}
stageEl.dataset.view = dungeon && localStorage.getItem('delve:view') !== '2d' ? '3d' : '2d';
viewButton.disabled = !dungeon;
if (!dungeon) viewButton.title = '3D needs WebGL, which this browser does not offer';
syncView();
viewButton.addEventListener('click', () => { setView(stageEl.dataset.view === '3d' ? '2d' : '3d'); sound.click(); });
document.addEventListener('keydown', (event) => {
  if ((event.key === 'v' || event.key === 'V') && !event.target.closest('input, textarea, select')
    && !event.metaKey && !event.ctrlKey && !event.altKey) viewButton.click();
});

// The camera drifts slightly towards the pointer, and a tile next to the flame lights up under it.
stageEl.addEventListener('pointermove', (event) => {
  if (!in3d()) return;
  const r = stageEl.getBoundingClientRect();
  if (!reducedMotion && event.pointerType === 'mouse') {
    dungeon.setPointer((event.clientX - r.left) / r.width - 0.5, (event.clientY - r.top) / r.height - 0.5);
  }
  const tile = confirmed?.state.status === 'playing' ? dungeon.pick(event.clientX, event.clientY) : null;
  const direction = tile && neighbourDirection(tile);
  dungeon.setHover(direction ? tile : null, Boolean(direction) && !isWall(tile.x, tile.y));
  stageEl.style.cursor = direction ? 'pointer' : '';
});
stageEl.addEventListener('pointerleave', () => {
  dungeon?.setPointer(0, 0);
  dungeon?.setHover(null);
});

// P5 owned (learner-01): resume the linked session after the board loads (a page reload keeps the link).
// Busy from the first moment, so nothing is read from the page before the initial load settles.
setBusy(true);
(async () => {
  try {
    const today = await getDaily();
    daily = { board: today.board, info: today.info };
    boards.set(today.info.boardId, daily);
    $('#daily-label').textContent = today.info.name;
    tickCountdown();
    setInterval(tickCountdown, 1000);
  } catch {
    $('#play-daily').hidden = true; // an older server without daily boards: classic only
  }
  try {
    if (!daily) await fetchBoard('reference');
  } catch (error) {
    showError(error);
  }
  renderStreak();
  if (linkedSessionId) {
    await loadStored(linkedSessionId);
  } else {
    setBusy(false);
    render();
    refreshLeaderboard();
  }
  leaderboardTimer = setInterval(() => { if (!document.hidden) refreshLeaderboard(); }, 15000);
})();
