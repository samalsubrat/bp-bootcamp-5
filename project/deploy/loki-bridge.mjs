// Cloud collector bridge: the API's span records -> a hosted Loki (Grafana Cloud) over HTTPS with basic auth.
// It does what the course's collector.py does in the local pod (same records, same job/session labels), so
// the same dashboard queries work locally and in the cloud. It only runs when LOKI_URL is set.
//
//   LOKI_URL    https://logs-prod-XXX.grafana.net   (or the full .../loki/api/v1/push URL)
//   LOKI_USER   the numeric Loki user ID             (Grafana Cloud: Loki "User")
//   LOKI_TOKEN  an access-policy token with logs:write
//   BRIDGE_PORT 4319 (the API posts to http://127.0.0.1:4319/v1/action-spans)
import http from 'node:http';

const PORT = Number(process.env.BRIDGE_PORT ?? 4319);
const base = (process.env.LOKI_URL ?? '').replace(/\/+$/, '');
const PUSH = base.endsWith('/loki/api/v1/push') ? base : `${base}/loki/api/v1/push`;
const AUTH = process.env.LOKI_USER
  ? 'Basic ' + Buffer.from(`${process.env.LOKI_USER}:${process.env.LOKI_TOKEN ?? ''}`).toString('base64')
  : null;

if (!base) {
  console.error('loki-bridge: LOKI_URL is not set; nothing to do.');
  process.exit(2);
}

let pushed = 0;
let failed = 0;

/** Loki push format: streams of [nanosecond timestamp, line] grouped by low-cardinality labels. */
async function push(records) {
  const streams = new Map();
  const now = BigInt(Date.now()) * 1_000_000n;
  records.forEach((record, i) => {
    const labels = { job: String(record.job ?? 'academy-w5-actions'), session: String(record.session ?? 'cloud') };
    const key = JSON.stringify(labels);
    if (!streams.has(key)) streams.set(key, { stream: labels, values: [] });
    streams.get(key).values.push([String(now + BigInt(i)), JSON.stringify(record)]);
  });
  const headers = { 'Content-Type': 'application/json' };
  if (AUTH) headers.Authorization = AUTH;
  try {
    const response = await fetch(PUSH, {
      method: 'POST', headers, body: JSON.stringify({ streams: [...streams.values()] }),
      signal: AbortSignal.timeout(5000),
    });
    if (response.ok) { pushed += records.length; return; }
    failed += records.length;
    // Delivery failures are logged, never retried in a loop; the game keeps working without telemetry.
    console.error(`loki-bridge: push failed ${response.status}: ${(await response.text()).slice(0, 200)}`);
  } catch (error) {
    failed += records.length;
    console.error(`loki-bridge: push failed: ${error.message}`);
  }
}

http.createServer((req, res) => {
  const reply = (status, body) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  if (req.method === 'GET' && req.url === '/healthz') return reply(200, { status: 'Healthy', pushed, failed });
  if (req.method !== 'POST' || req.url !== '/v1/action-spans') return reply(404, { code: 'NOT_FOUND' });
  let raw = '';
  req.setEncoding('utf8');
  req.on('data', (chunk) => { raw += chunk; if (raw.length > 1_000_000) req.destroy(); });
  req.on('end', () => {
    let records;
    try { records = JSON.parse(raw || '[]'); } catch { return reply(400, { code: 'INVALID_REQUEST' }); }
    if (!Array.isArray(records)) records = [records];
    reply(202, { accepted: records.length }); // answer first: the API's exporter never waits on Grafana Cloud
    if (records.length) push(records);
  });
}).listen(PORT, '127.0.0.1', () => {
  console.log(`loki-bridge on http://127.0.0.1:${PORT}/v1/action-spans -> ${PUSH} (auth ${AUTH ? 'on' : 'off'})`);
});
