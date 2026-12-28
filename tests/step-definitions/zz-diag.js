'use strict';

// Diagnostics for the reset password session question (throwaway branch, never merged): for every request of the
// main page to the portal's API, the session cookie the browser sends, the one the answer sets, the cookie jar after
// the answer, and the answer's body for the reset password requests. Cookie values are shown as a short hash only.

const crypto = require('crypto');
const { Before } = require('@cucumber/cucumber');
const { onNewPage } = require('webship-js/tests/step-definitions/webship');

const NAME = 'authelia_session';
const short = (v) => (v ? crypto.createHash('sha256').update(String(v)).digest('hex').slice(0, 8) : '-');
const now = () => new Date().toISOString().slice(11, 23);

Before(function (scope) {
  console.log(`[diag] ${now()} SCENARIO ${scope.pickle.name}`);
});

function sentSessions(header) {
  return String(header || '').split(/;\s*/).filter((c) => c.startsWith(`${NAME}=`)).map((c) => short(c.slice(NAME.length + 1)));
}

onNewPage((world, page) => {
  page.on('request', async (request) => {
    let url;
    try { url = new URL(request.url()); } catch { return; }
    if (!url.host.startsWith('auth.') || !url.pathname.startsWith('/api/')) return;
    let cookie = '';
    try { cookie = (await request.allHeaders()).cookie || ''; } catch { cookie = '?'; }
    console.log(`[diag] ${now()} REQ ${request.method()} ${url.pathname} sent=[${sentSessions(cookie).join(',')}]`);
  });
  page.on('response', async (response) => {
    let url;
    try { url = new URL(response.url()); } catch { return; }
    if (!url.host.startsWith('auth.') || !url.pathname.startsWith('/api/')) return;
    let set = [];
    try { set = await response.headerValues('set-cookie'); } catch { set = ['?']; }
    const setShort = set.filter((c) => c.startsWith(`${NAME}=`)).map((c) => short(c.split(';')[0].slice(NAME.length + 1)));
    let body = '';
    if (/reset-password|identity/.test(url.pathname)) {
      try { body = (await response.text()).replace(/\s+/g, ' ').slice(0, 160); } catch { body = '?'; }
    }
    let jar = [];
    try { jar = (await page.context().cookies()).filter((c) => c.name === NAME).map((c) => `${short(c.value)}@${c.domain}`); } catch { jar = ['?']; }
    console.log(`[diag] ${now()} RES ${response.status()} ${response.request().method()} ${url.pathname} set=[${setShort.join(',')}] jar=[${jar.join(',')}] ${body}`);
  });
  page.on('framenavigated', (frame) => {
    if (frame !== page.mainFrame()) return;
    try { const u = new URL(frame.url()); console.log(`[diag] ${now()} NAV ${u.host}${u.pathname}`); } catch { /* about:blank */ }
  });
});
