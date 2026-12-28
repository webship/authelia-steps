'use strict';

// Does the portal lose a session it has just made? Signs in (no session cookie yet), sends requests that carry other
// session ids in the same place of their Cookie header (as other browsers do), then asks who the session is.
// Throwaway diagnostics, never merged.

const http = require('http');
const crypto = require('crypto');

const PASS = process.env.REPRO_PASSWORD;
const ROUNDS = Number(process.env.REPRO_ROUNDS || 300);
const NOISE = Number(process.env.REPRO_NOISE || 8);

function send(method, path, { cookie, body } = {}) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const headers = {
      Host: 'auth.example.test',
      'X-Original-URL': `https://auth.example.test${path}`,
      'X-Forwarded-Proto': 'https',
      'X-Forwarded-Host': 'auth.example.test',
      'X-Forwarded-URI': path,
      'X-Forwarded-For': '127.0.0.1',
      Connection: 'close',
    };
    if (cookie) headers.Cookie = cookie;
    if (data) Object.assign(headers, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) });
    const r = http.request({ host: '127.0.0.1', port: 9091, method, path, agent: false, headers }, (res) => {
      let text = '';
      res.on('data', (c) => { text += c; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text }));
    });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
}

const randomId = () => crypto.randomBytes(16).toString('hex');

async function who(sid) {
  const state = await send('GET', '/api/state', { cookie: `language=en; authelia_session=${sid}` });
  try { return JSON.parse(state.text).data.username || ''; } catch { return `? ${state.status}`; }
}

(async () => {
  let lost = 0; let lostAfterOwn = 0; let failedLogins = 0;
  for (let i = 0; i < ROUNDS; i += 1) {
    const login = await send('POST', '/api/firstfactor', { cookie: 'language=en', body: { username: 'member', password: PASS, keepMeLoggedIn: false } });
    const set = (login.headers['set-cookie'] || []).find((c) => c.startsWith('authelia_session='));
    if (login.status !== 200 || !set) { failedLogins += 1; continue; }
    const sid = set.split(';')[0].slice('authelia_session='.length);
    // The browser's own next requests (same cookies), then other browsers' requests.
    const own = await who(sid);
    if (own !== 'member') lostAfterOwn += 1;
    await Promise.all(Array.from({ length: NOISE }, () => send('GET', '/api/state', { cookie: `language=en; authelia_session=${randomId()}` })));
    const after = await who(sid);
    if (after !== 'member') lost += 1;
  }
  console.log(`rounds: ${ROUNDS}, noise per round: ${NOISE}, failed sign-ins: ${failedLogins}, lost before noise: ${lostAfterOwn}, lost after noise: ${lost}`);
})().catch((e) => { console.error(e); process.exit(1); });
