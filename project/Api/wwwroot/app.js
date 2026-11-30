// Supplied page logic: renders confirmed state only. Busy/error is UI state, separate from
// the game's playing/won/lost status. No automatic state-changing retries.
import { getBoard, createSession, loadSession, sendAction, requestHint } from './client.js';

const $ = (selector) => document.querySelector(selector);
let board = null;
let confirmed = null; // the last envelope the server confirmed
let busy = false;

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

function cellLabel(x, y, state) {
  if (board.walls.some((w) => w.x === x && w.y === y)) return 'wall';
  if (state && state.position.x === x && state.position.y === y) return 'you';
  const collected = state?.collected ?? [];
  if (board.treasures.some((t) => t.x === x && t.y === y && !collected.includes(t.id))) return 'T';
  if (board.exit.x === x && board.exit.y === y) return 'exit';
  return '';
}

function render() {
  const grid = $('#board');
  grid.replaceChildren();
  const s = confirmed?.state;
  if (board) {
    for (let y = 0; y < board.height; y += 1) {
      for (let x = 0; x < board.width; x += 1) {
        const cell = document.createElement('div');
        const label = cellLabel(x, y, s);
        cell.className = 'cell' + (label === 'wall' ? ' wall' : '') + (label === 'you' ? ' player' : '');
        cell.dataset.x = String(x);
        cell.dataset.y = String(y);
        cell.textContent = label === 'wall' ? '' : label;
        grid.append(cell);
      }
    }
  }
  const show = (field, value) => { $(`[data-field="${field}"]`).textContent = value; };
  show('position', s ? `(${s.position.x},${s.position.y})` : '-');
  show('movesRemaining', s ? String(s.movesRemaining) : '-');
  show('score', s ? String(s.score) : '-');
  show('collected', s ? (s.collected.length ? s.collected.join(', ') : 'none') : '-');
  show('status', s ? s.status : '-');
  if (confirmed) $('#session-id').value = confirmed.sessionId;
  renderOutcome(s);
  writeSessionLink();
  syncControls();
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
  for (const button of document.querySelectorAll('button')) {
    button.disabled = busy || (complete && button.hasAttribute('data-direction'));
  }
}

function setBusy(value) {
  busy = value;
  syncControls();
}
// <<< P5 owned

function showError(error) {
  const box = $('#error');
  if (!error) { box.hidden = true; box.textContent = ''; return; }
  box.hidden = false;
  box.textContent = `${error.code ?? 'ERROR'}: ${error.message}` + (error.requestId ? ` (request ${error.requestId})` : '');
}

/** Runs one request; confirmed state is assigned only after the awaited request succeeds. */
async function perform(work) {
  setBusy(true);
  showError(null);
  try {
    confirmed = await work();
  } catch (error) {
    showError(error); // recoverable: the previous confirmed state stays on screen
  } finally {
    setBusy(false);
    render();
  }
}

// >>> P5 owned (learner-01): load with recovery guidance for a missing session
/** Loads a stored session; a missing one explains the recovery instead of showing stale state. */
function loadStored(sessionId) {
  return perform(async () => {
    try {
      return await loadSession(sessionId);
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

$('#new-game').addEventListener('click', () => perform(() => createSession()));
$('#load-session').addEventListener('click', () => loadStored($('#session-id').value.trim()));
for (const button of document.querySelectorAll('[data-direction]')) {
  button.addEventListener('click', () => {
    if (!confirmed) { showError({ code: 'NO_SESSION', message: 'Choose New game or Load session first.' }); return; }
    const fail = $('#fail-next').checked;
    $('#fail-next').checked = false; // the failure hook applies to one request only
    perform(() => sendAction(confirmed.sessionId, button.dataset.direction, fail));
  });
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
  } catch (error) {
    box.hidden = true;
    showError(error);
  } finally {
    setBusy(false);
  }
});

// P5 owned (learner-01): resume the linked session after the board loads (a page reload keeps the link).
getBoard().then((b) => {
  board = b;
  if (linkedSessionId) return loadStored(linkedSessionId);
  render();
}).catch(showError);
