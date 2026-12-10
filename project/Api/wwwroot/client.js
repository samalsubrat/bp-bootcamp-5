// HTTP client for the session API. All paths are relative and same-origin.

/**
 * Supplied request helper: sends fetch, awaits the response, reads JSON and throws on a
 * non-success status. A fulfilled fetch promise is not HTTP success: a 409 still resolves fetch.
 */
export async function request(path, body, fail = false) {
  const headers = { Accept: 'application/json' };
  const init = { method: body === undefined ? 'GET' : 'POST', headers };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  if (fail) headers['X-Training-Failure'] = 'after-write';

  // P5 gap 3 (learner-01): a request that never reaches the server gets a code the page can explain.
  let response;
  try {
    response = await fetch(path, init);
  } catch {
    const error = new Error('The server could not be reached.');
    error.code = 'NETWORK_ERROR';
    throw error;
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(data?.message ?? `HTTP ${response.status}`);
    error.status = response.status;
    error.code = data?.code ?? 'HTTP_ERROR';
    error.requestId = data?.requestId ?? response.headers.get('X-Request-Id');
    throw error;
  }
  return data;
}

export async function getBoard(boardId = 'reference') {
  return await request(`/api/boards/${encodeURIComponent(boardId)}`);
}

export async function createSession(boardId = 'reference') {
  return await request('/api/sessions', { boardId });
}

// >>> Daily challenge: board metadata, today's board, par route and the verified leaderboard.
export async function getBoardInfo(boardId) {
  return await request(`/api/boards/${encodeURIComponent(boardId)}/info`);
}

export async function getDaily() {
  return await request('/api/daily');
}

/** The par route; the server only reveals it once the session is complete. */
export async function getSolution(sessionId) {
  return await request(`/api/sessions/${encodeURIComponent(sessionId)}/solution`);
}

/** Sends only a display name: the server reads moves and score from the stored session. */
export async function submitScore(sessionId, name) {
  return await request(`/api/sessions/${encodeURIComponent(sessionId)}/score`, { name });
}

export async function getLeaderboard(boardId, top = 10) {
  return await request(`/api/leaderboard/${encodeURIComponent(boardId)}?top=${top}`);
}
// <<< Daily challenge

export async function loadSession(sessionId) {
  return await request(`/api/sessions/${encodeURIComponent(sessionId)}`);
}

/** Sends only the action; the server loads the authoritative state and decides the outcome. */
export async function sendAction(sessionId, direction, fail = false) {
  return await request(`/api/sessions/${sessionId}/actions`, { type: 'move', direction }, fail);
}

/** Asks for advice about the stored session. The server ignores any client state; advice never moves. */
export async function requestHint(sessionId) {
  return await request(`/api/sessions/${encodeURIComponent(sessionId)}/hint`, {});
}
