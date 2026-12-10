// Supplied page logic: renders confirmed state only. Busy/error is UI state, separate from
// the game's playing/won/lost status. No automatic state-changing retries.
// Daily challenge redesign: the same contract, presented as a game. Every effect below is triggered by
// a state the server has already confirmed; the page never predicts or applies a move itself.
import {
  getBoard, getBoardInfo, getDaily, createSession, loadSession, sendAction, requestHint,
  getSolution, submitScore, getLeaderboard,
} from './client.js';
import { sound, burst, confetti, reducedMotion } from './fx.js';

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
  clearRoute();
  builtFor = board.id;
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
  const name = info.kind === 'daily' ? `${info.name}` : info.kind === 'practice' ? info.name : 'Classic treasure hunt';
  $('#board-name').textContent = name;
  const gold = board.treasures.reduce((sum, t) => sum + t.value, 0);
  $('#board-sub').textContent =
    `${board.width}×${board.height} · ${board.treasures.length} ${board.treasures.length === 1 ? 'gem' : 'gems'} · ${gold} gold · ${board.initialMoves} moves of oil`;
  const par = $('#par-chip');
  par.hidden = false;
  par.textContent = `par ${info.par}`;

  // Intro card: describes the board on screen when no game is running.
  const intro = info.kind === 'daily';
  $('#intro-kicker').textContent = intro ? `${info.name} · ${formatDate(info.date)}` : 'Classic';
  $('#intro-title').textContent = intro ? "Today's dungeon is open" : 'The original treasure hunt';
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
  clearHint();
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

function cellCenter(x, y) {
  const cell = cellAt(x, y);
  if (!cell) return null;
  const r = cell.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

function floatText(x, y, text, tone = 'gold') {
  const el = document.createElement('div');
  el.className = `float-text ${tone}`;
  el.textContent = text;
  el.style.setProperty('--fx', x);
  el.style.setProperty('--fy', y);
  $('#stage').append(el);
  setTimeout(() => el.remove(), 1200);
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
    clearHint();
  }
  const fresh = s.collected.filter((id) => !b.collected.includes(id));
  for (const id of fresh) {
    const t = current.board.treasures.find((tr) => tr.id === id);
    const at = t && cellCenter(t.x, t.y);
    if (at) burst(at.x, at.y, gemColor(t.value));
    if (t) floatText(t.x, t.y, `+${t.value}`);
    sound.gem();
    const slot = document.querySelector(`.gem-slot[data-treasure="${id}"]`);
    slot?.classList.add('pop');
    setTimeout(() => slot?.classList.remove('pop'), 600);
  }
  const allNow = current.board.treasures.every((t) => s.collected.includes(t.id));
  const allBefore = current.board.treasures.every((t) => b.collected.includes(t.id));
  if (allNow && !allBefore && s.status === 'playing') {
    setTimeout(() => sound.unlock(), 250);
    toast('The portal is open. Find the exit!');
  }
  if (b.status === 'playing' && s.status === 'won') {
    sound.win();
    confetti();
    const exit = cellCenter(current.board.exit.x, current.board.exit.y);
    if (exit) burst(exit.x, exit.y, '#4fd1c5', 60);
    recordDailyWin();
  } else if (b.status === 'playing' && s.status === 'lost') {
    sound.lose();
  } else if (s.status === 'playing' && s.movesRemaining <= 3) {
    sound.tick();
  }
}

/** A rejected move: the server said no, so the sprite only nudges towards the wall and back. */
function bump(direction) {
  sound.bump();
  const stage = $('#stage');
  if (direction) $('#player').dataset.bump = direction;
  stage.classList.remove('shake');
  void stage.offsetWidth; // restart the animation
  stage.classList.add('shake');
  setTimeout(() => { stage.classList.remove('shake'); delete $('#player').dataset.bump; }, 380);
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
  const cell = event.target.closest?.('.cell');
  if (!cell) return;
  const { x, y } = confirmed.state.position;
  const tx = Number(cell.dataset.x) - x;
  const ty = Number(cell.dataset.y) - y;
  const hit = Object.entries(DIRS).find(([, [ddx, ddy]]) => ddx === tx && ddy === ty);
  if (hit) move(hit[0]);
});

// --- Hint (advice only) -----------------------------------------------------------------------------
function clearHint() {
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
  const ghost = $('#ghost');
  ghost.hidden = false;
  let i = 0;
  const place = () => {
    ghost.style.setProperty('--gx', points[i][0]);
    ghost.style.setProperty('--gy', points[i][1]);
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
  $('#daily-meta').textContent = `par ${daily.info.par} · new dungeon in ${hh}:${mm}:${ss}`;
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
