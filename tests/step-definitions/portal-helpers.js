'use strict';

// Shared helpers for the step files of this pack.
//
// Not a step file: it registers no step definitions. It holds the plumbing the steps use and that a project can
// require for its own steps: the three addresses (the protected app, the sign-in portal, the mail catcher), the users
// registry and the session cache, the portal's forms (found by their labels and roles, the way a person finds them),
// its notifications, the portal's own answer about who is signed in (/api/state), one-time codes worked out from an
// account's key the way an authenticator app does, and the mail catcher.
//
// Waits: the portal is a single-page app. A step waits for what a person waits for: the answer of the request the
// form sends, the next form, the notification. Every wait is a web-first wait on a locator, a response or the page's
// address, or webship-js's smartSettle and pollPage, and its length is the pack's configured wait
// (worldParameters.portal.wait, PORTAL_WAIT), never a number written in a step.

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { friendly, failure, gotoUrl, resolveUrl, sendRequest, pollPage, fillLocator, setChecked, isTimeout } = require('webship-js/tests/step-definitions/webship');

/** White space collapsed and trimmed. */
function clean(text) {
  return String(text === null || text === undefined ? '' : text).replace(/\s+/g, ' ').trim();
}

/** A list for an error message: `"a", "b"` or `(none)`. */
function listed(values) {
  const items = [...new Set((values || []).map(clean).filter(Boolean))];
  return items.length ? items.map((item) => `"${item}"`).join(', ') : '(none)';
}

// ---------------------------------------------------------------------------
// Addresses
// ---------------------------------------------------------------------------

/** The protected app's root, without a trailing slash (`launchUrl` of cucumber.js). */
function appRoot(world) {
  return String(world.launchUrl || (world.parameters && world.parameters.launchUrl) || '').replace(/\/+$/, '');
}

/** An address of the protected app: `appUrl(world, '/secure/')`. */
function appUrl(world, href) {
  return resolveUrl(appRoot(world), String(href || '/'));
}

/** The pack's settings: `worldParameters.portal` of cucumber.js. */
function settings(world) {
  return (world.parameters && world.parameters.portal) || {};
}

/** The sign-in portal (`portal.url`, PORTAL_URL; by default the app's address with "auth." in front). */
function portalRoot(world) {
  const configured = process.env.PORTAL_URL || settings(world).url;
  if (configured) return String(configured).replace(/\/+$/, '');
  const url = new URL(appRoot(world));
  url.hostname = `auth.${url.hostname}`;
  return url.origin;
}

/** The mail catcher (`portal.mailUrl`, MAIL_URL; by default the app's address on port 8026). */
function mailRoot(world) {
  const configured = process.env.MAIL_URL || settings(world).mailUrl;
  if (configured) return String(configured).replace(/\/+$/, '');
  const url = new URL(appRoot(world));
  url.port = '8026';
  return url.origin;
}

/** The name of the portal's session cookie (`portal.sessionCookie`; by default the portal's own default). */
function sessionCookieName(world) {
  return settings(world).sessionCookie || 'authelia_session';
}

/** A wait setting in seconds, as milliseconds: the env variable, else `portal.<key>`, else the default. */
function seconds(world, env, key, fallback) {
  const fromEnv = parseFloat(process.env[env]);
  if (Number.isFinite(fromEnv) && fromEnv > 0) return fromEnv * 1000;
  const fromConfig = parseFloat(settings(world)[key]);
  return (Number.isFinite(fromConfig) && fromConfig > 0 ? fromConfig : fallback) * 1000;
}

/**
 * The wait of every step of the pack, in milliseconds: PORTAL_WAIT (seconds), else `portal.wait` of cucumber.js,
 * else 20 seconds. Keep it below webship-js's step timeout (45 s), so a failure reaches the tester as a message.
 */
function waitFor(world) {
  return seconds(world, 'PORTAL_WAIT', 'wait', 20);
}

/** The wait for a mail to come to the mail catcher: PORTAL_MAIL_WAIT, else `portal.mailWait`, else 30 seconds. */
function mailWait(world) {
  return seconds(world, 'PORTAL_MAIL_WAIT', 'mailWait', 30);
}

/** True when the page is on the portal. */
function onPortal(world) {
  try {
    return new URL(world.page.url()).origin === portalRoot(world);
  } catch {
    return false;
  }
}

/** Open an address and let the page settle (webship-js's own navigation and settle). */
async function open(world, url) {
  await gotoUrl(world.page, url);
  await world.smartSettle();
}

// ---------------------------------------------------------------------------
// Accounts and sessions
// ---------------------------------------------------------------------------

/** An account of the users registry (`worldParameters.users`), by its handle. */
function resolveUser(world, handle) {
  const users = (world.parameters && world.parameters.users) || {};
  const entry = users[handle];
  if (!entry) {
    throw friendly({
      message: `The user "${handle}" is not in the users registry. Known users: ${Object.keys(users).join(', ') || '(none)'}.`,
      hint: `Add it to worldParameters.users in cucumber.js: users: { ${handle}: { username: '${handle}', password: process.env.CMS_${String(handle).toUpperCase()}_PASSWORD, name: 'Given Family', otpSecret: null } }. The account itself is made by the build of the site, never by a feature.`,
    });
  }
  const username = entry.username || handle;
  if (!entry.password) {
    throw friendly({ message: `The user "${handle}" has no password in the users registry.`, hint: `Set worldParameters.users.${handle}.password in cucumber.js.` });
  }
  return { handle, username, password: entry.password, name: entry.name || '', email: entry.email || '', otpSecret: entry.otpSecret || null };
}

/** The portal's own answer about the session of the browser: `{ username, level }` (level 0, 1 or 2 factors). */
async function portalState(world) {
  const response = await sendRequest(world, { url: `${portalRoot(world)}/api/state`, session: true });
  if (response.status !== 200 || !response.data || typeof response.data !== 'object') {
    throw failure(world.page, `The portal answered ${response.status} at ${portalRoot(world)}/api/state.`, { hint: 'Is the portal running? Check portal.url (PORTAL_URL) in cucumber.js.' });
  }
  const data = response.data.data || {};
  return { username: data.username || '', level: Number(data.authentication_level || 0) };
}

const SESSIONS = new Map();

/** Session reuse is on unless `worldParameters.reuseSessions` is false. */
function reuseSessions(world) {
  return !(world.parameters && world.parameters.reuseSessions === false);
}

/** Take over the session an earlier sign-in of the run kept, when the portal still knows it; true when it did. */
async function restoreSession(world, user, level) {
  const key = `${portalRoot(world)}|${user.username}|${level}`;
  if (!reuseSessions(world) || !SESSIONS.has(key)) return false;
  const context = world.page.context();
  await context.clearCookies();
  await context.addCookies(SESSIONS.get(key));
  const state = await portalState(world);
  if (state.username === user.username && state.level >= level) return true;
  SESSIONS.delete(key);
  await context.clearCookies();
  return false;
}

/** Keep the session of a sign-in for the scenarios after it. */
async function keepSession(world, user, level) {
  if (!reuseSessions(world)) return;
  SESSIONS.set(`${portalRoot(world)}|${user.username}|${level}`, await world.page.context().cookies());
}

/** Forget every kept session of an account (after it signs out, its sessions are gone on the portal too). */
function forgetSessions(world, username) {
  for (const key of [...SESSIONS.keys()]) {
    if (!username || key.startsWith(`${portalRoot(world)}|${username}|`)) SESSIONS.delete(key);
  }
}

// ---------------------------------------------------------------------------
// The portal's pages
// ---------------------------------------------------------------------------

const SIGN_IN_HINT = 'The portal\'s sign-in form has the fields "Username" and "Password", the "Remember me" box and the "Sign in" button. Check portal.url (PORTAL_URL) and launchUrl (LAUNCH_URL) in cucumber.js.';

/** The heading of the portal's sign-in form. */
function signInHeading(world) {
  return world.page.getByRole('heading', { name: 'Sign in', exact: true });
}

/** The portal's notifications on the page now (their texts), for a failure message. */
async function notifications(world) {
  return world.page.getByRole('region', { name: 'Notifications' }).getByRole('dialog').allInnerTexts().then((all) => all.map(clean).filter(Boolean));
}

/** The headings of the page now, for a failure message. */
async function portalHeadings(world) {
  return world.page.getByRole('heading').allInnerTexts().then((all) => all.map(clean).filter(Boolean));
}

/** What the portal's page shows now (headings and messages), for a failure message. */
async function shown(world) {
  return listed([...(await portalHeadings(world)), ...(await notifications(world))]);
}

/**
 * Wait (web-first, the pack's wait) for a locator to reach a state; on a timeout throw the failure `explain()`
 * builds. Any other error is the step's own and goes through as it is.
 */
async function waitOrExplain(world, locator, state, explain) {
  try {
    await locator.waitFor({ state, timeout: waitFor(world) });
  } catch (e) {
    if (isTimeout(e)) throw await explain();
    throw e;
  }
}

/**
 * Press a button or a link the way a person does: Playwright's own checks that it is there, visible, enabled and not
 * covered, for the pack's wait; on a miss a failure that says what the page shows instead of Playwright's call log.
 * Pack-local until webship-js exports its friendly click (gap G3).
 */
async function press(world, locator, label, hint) {
  try {
    await locator.click({ timeout: waitFor(world) });
  } catch (e) {
    if (!isTimeout(e)) throw e;
    // After the wait ran out: what the page holds now, for the message.
    let state = 'not on the page';
    if (await locator.count()) state = (await locator.first().isEnabled({ timeout: waitFor(world) })) ? 'covered or hidden' : 'turned off';
    throw failure(world.page, `Could not press "${label}": it is ${state}.`, { found: await shown(world), hint: hint || 'Check that the page shows it, and that nothing covers it.' });
  }
}

/**
 * Type into a box the way a person types, key by key (the portal's code boxes move on by themselves), for the
 * pack's wait. Pack-local until webship-js exports its friendly typing helper (gap G4).
 */
async function typeInto(world, locator, text, label) {
  try {
    await locator.pressSequentially(String(text), { timeout: waitFor(world) });
  } catch (e) {
    if (!isTimeout(e)) throw e;
    throw failure(world.page, `Could not type into "${label}".`, { found: await shown(world), hint: 'The box must be on the page and take keys.' });
  }
}

/** Wait for the portal's sign-in form, or fail with what the page shows. */
async function expectSignInForm(world) {
  await waitOrExplain(world, signInHeading(world), 'visible', async () => failure(world.page, 'The portal\'s sign-in form is not on the page.', { found: await shown(world), hint: SIGN_IN_HINT }));
}

/** Wait for a notification of the portal whose text holds `expected`, and return its text. */
async function expectNotification(world, expected, hint) {
  const wanted = world.page.getByRole('region', { name: 'Notifications' }).getByRole('dialog').filter({ hasText: expected }).first();
  await waitOrExplain(world, wanted, 'visible', async () => failure(world.page, `The portal shows no message "${expected}".`, { found: listed(await notifications(world)), hint }));
  return clean(await wanted.innerText());
}

/** Wait for the answer of a request of the page, for the pack's wait; on a timeout fail with what the page shows. */
async function answerOf(world, test, what) {
  try {
    return await world.page.waitForResponse(test, { timeout: waitFor(world) });
  } catch (e) {
    if (isTimeout(e)) throw failure(world.page, `The portal did not answer ${what}.`, { found: await shown(world), hint: 'Is the portal running? A form the browser refuses to send (a required field left empty) sends nothing.' });
    throw e;
  }
}

/** Open the portal's own address. */
async function openPortal(world, href = '/') {
  await open(world, resolveUrl(portalRoot(world), href));
}

/**
 * Send the portal's sign-in form with a username and a password (on the portal's page the browser is on, with the
 * page of the app it came from; the portal is opened when the browser is elsewhere). Returns the answer of the
 * request the form sends: 200 when the password was taken, 401 when it was refused; null when a field was left
 * empty (the form refuses it itself and sends nothing).
 */
async function submitSignIn(world, { username, password, remember = false, fresh = false }) {
  const page = world.page;
  if (fresh || !onPortal(world)) await openPortal(world);
  await expectSignInForm(world);
  await fillLocator(page, page.getByRole('textbox', { name: 'Username *', exact: true }), username, 'Username');
  await fillLocator(page, page.getByRole('textbox', { name: 'Password *', exact: true }), password, 'Password');
  if (remember) await setChecked(page.getByRole('checkbox', { name: 'Remember me', exact: true }), true, { timeout: waitFor(world) });
  const button = page.getByRole('button', { name: 'Sign in', exact: true });
  if (!username || !password) {
    // The form itself refuses an empty field and sends nothing: there is no answer to wait for.
    await press(world, button, 'Sign in');
    await world.smartSettle();
    return null;
  }
  const answered = answerOf(world, (r) => r.request().method() === 'POST' && /\/api\/firstfactor$/.test(new URL(r.url()).pathname), 'the sign-in');
  await press(world, button, 'Sign in');
  const response = await answered;
  await world.smartSettle();
  return response;
}

/**
 * Sign in with an account of the registry on the form, and fail with the portal's refusal when it refuses. `fresh`
 * opens the portal's own address first (a scenario that starts signed in); without it the form of the page the
 * browser is on is used (the portal a page of the app sent the browser to).
 */
async function signIn(world, handle, { remember = false, fresh = false } = {}) {
  const user = resolveUser(world, handle);
  await world.page.context().clearCookies();
  const response = await submitSignIn(world, { username: user.username, password: user.password, remember, fresh });
  if (!response || response.status() !== 200) {
    throw failure(world.page, `The portal refused the sign-in of "${handle}" (${user.username})${response ? ` with ${response.status()}` : ''}.`, {
      found: listed(await notifications(world)),
      hint: 'Check the username and the password of the account in worldParameters.users, and that the build of the site wrote the account (ACCOUNTS_ONLY=1 .github/scripts/build-ddev-site.sh writes them again).',
    });
  }
  // The session is open once the portal has moved on from its sign-in form (to the page asked for, or to the request
  // for a second factor), and the portal itself names the account.
  await waitOrExplain(world, signInHeading(world), 'hidden', async () => failure(world.page, `The portal took the password of "${handle}" but still shows its sign-in form.`, {
    found: await shown(world),
    hint: 'The portal moves on from its form once the session is open; a message at the top of the page says why it did not.',
  }));
  const state = await portalState(world);
  if (state.username !== user.username) {
    throw failure(world.page, `The portal took the password of "${handle}", but knows ${state.username ? `"${state.username}"` : 'nobody'} as signed in.`, {
      hint: 'The session cookie of the portal must reach the app\'s domain: check portal.url (PORTAL_URL) and launchUrl (LAUNCH_URL), and the portal\'s session domain.',
    });
  }
  return user;
}

/** The portal's one-time code boxes (six boxes in one group). */
function codeBoxes(world) {
  return world.page.getByRole('group', { name: 'Enter One-Time Password' });
}

/** Wait for the portal to ask for a one-time code, or fail with what it shows. */
async function expectCodeForm(world) {
  await waitOrExplain(world, codeBoxes(world), 'visible', async () => failure(world.page, 'The portal does not ask for a one-time code.', {
    found: await shown(world),
    hint: 'The portal asks for a one-time code after the password, when the page asked for needs a second factor and the account has one set up; an account without one is asked to register a device instead.',
  }));
}

/**
 * Type a one-time code into the portal's code boxes as a person types it (the first box takes the digits and moves
 * on by itself), and wait for the answer of the request the portal sends when the last digit is in.
 */
async function typeCode(world, code) {
  await expectCodeForm(world);
  const answered = answerOf(world, (r) => r.request().method() === 'POST' && /\/api\/secondfactor\/totp$/.test(new URL(r.url()).pathname), 'the one-time code');
  await typeInto(world, codeBoxes(world).getByRole('textbox').first(), code, 'Enter One-Time Password');
  const response = await answered;
  await world.smartSettle();
  return response;
}

// ---------------------------------------------------------------------------
// One-time codes (RFC 6238), the way an authenticator app works them out
// ---------------------------------------------------------------------------

const PERIOD_SECONDS = 30;

/** The bytes of a base32 key (spaces, dashes and padding allowed). */
function base32Bytes(key) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const text = String(key).toUpperCase().replace(/[\s=-]/g, '');
  let bits = '';
  for (const char of text) {
    const index = alphabet.indexOf(char);
    if (index < 0) throw friendly({ message: `The key "${key}" is not base32: "${char}" is not one of A to Z and 2 to 7.`, hint: 'Give the key as an authenticator app gets it (otpSecret in the users registry).' });
    bits += index.toString(2).padStart(5, '0');
  }
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}

/** The code of a key for a window (counter) of 30 seconds. */
function codeFor(key, counter, digits = 6) {
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const hash = crypto.createHmac('sha1', base32Bytes(key)).update(message).digest();
  const offset = hash[hash.length - 1] & 15;
  return String((hash.readUInt32BE(offset) & 0x7fffffff) % (10 ** digits)).padStart(digits, '0');
}

// The windows whose code a run already typed, per key, kept in one file of the temporary folder: the portal refuses
// a code it took once, so a second run within the same window must not type it again.
const USED_FILE = path.join(os.tmpdir(), 'webship-portal-one-time-codes.json');

function keyId(key) {
  return crypto.createHash('sha256').update(String(key)).digest('hex').slice(0, 16);
}

function usedWindows() {
  if (!fs.existsSync(USED_FILE)) return {};
  try {
    return JSON.parse(fs.readFileSync(USED_FILE, 'utf8'));
  } catch {
    return {};
  }
}

function currentWindow() {
  return Math.floor(Date.now() / 1000 / PERIOD_SECONDS);
}

/** Remember that the code of a window was typed (the windows older than the portal still takes are dropped). */
function markUsed(key, counter) {
  const all = usedWindows();
  const now = currentWindow();
  all[keyId(key)] = [...new Set([...(all[keyId(key)] || []), counter])].filter((c) => c >= now - 2);
  fs.writeFileSync(USED_FILE, JSON.stringify(all));
}

function isUsed(key, counter) {
  return (usedWindows()[keyId(key)] || []).includes(counter);
}

/**
 * A code of the key that the portal takes now and that no run typed yet. The portal takes the codes of the window
 * before and after the current one too (its skew), so three codes are at hand in each window: the current one, the
 * next one, then the one before it. All three typed: none is at hand until the next window, and the step fails and
 * says so (the portal itself refuses a code typed twice).
 */
function freshCode(world, key) {
  const now = currentWindow();
  for (const counter of [now, now + 1, now - 1]) {
    if (!isUsed(key, counter)) return { code: codeFor(key, counter), counter };
  }
  throw failure(world.page, 'Every one-time code the portal takes now was typed already in this window.', {
    hint: `The portal takes each code once. Wait for the next window of ${PERIOD_SECONDS} seconds, or sign in with a session kept from an earlier scenario ("I am signed in as ... with a one-time code" keeps it).`,
  });
}

// ---------------------------------------------------------------------------
// Mail (the mail catcher's API)
// ---------------------------------------------------------------------------

/**
 * Wait for a mail to an address whose subject holds a text and that came after a time, and return it (the newest):
 * the mail catcher is opened in a page of its own (a person opens their mailbox beside the portal), and its API is
 * asked from that page until the mail is there (webship-js's pollPage, for the pack's mail wait).
 */
async function waitForMail(world, address, subject, since) {
  const mailbox = await world.page.context().newPage();
  try {
    await gotoUrl(mailbox, `${mailRoot(world)}/`);
    const probe = async ({ to, text, after }) => {
      const response = await fetch(`/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}&limit=20`);
      if (!response.ok) return false;
      const json = await response.json();
      const found = (json.messages || []).find((m) => String(m.Subject || '').includes(text) && Date.parse(m.Created) >= after);
      if (found) window.__webshipPortalMail = found.ID;
      return !!found;
    };
    const came = await pollPage(mailbox, probe, { to: address, text: subject, after: since || 0 }, mailWait(world));
    if (!came) {
      const seen = await mailbox.evaluate(async (to) => {
        const response = await fetch(`/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}&limit=5`);
        return response.ok ? ((await response.json()).messages || []).map((m) => m.Subject) : [];
      }, address);
      throw failure(world.page, `No mail "${subject}" came to ${address} in the mail catcher (${mailRoot(world)}).`, {
        found: `the latest mails to ${address}: ${listed(seen)}`,
        hint: 'The portal sends its mails to the mail catcher of the site (the notifier of its configuration). Check portal.mailUrl (MAIL_URL) in cucumber.js, and ask for the mail first ("I ask to reset the password of ...").',
      });
    }
    const id = await mailbox.evaluate(() => window.__webshipPortalMail);
    const message = await mailbox.evaluate(async (messageId) => (await fetch(`/api/v1/message/${messageId}`)).json(), id);
    return { id, subject: message.Subject, text: message.Text || '', html: message.HTML || '' };
  } finally {
    await mailbox.close();
  }
}

/** The ids of the mails to some addresses that came after a time. */
async function mailsSince(world, addresses, since) {
  const ids = [];
  for (const address of addresses) {
    const response = await sendRequest(world, { url: `${mailRoot(world)}/api/v1/search?query=${encodeURIComponent(`to:"${address}"`)}&limit=50` });
    if (response.status !== 200 || !response.data || !Array.isArray(response.data.messages)) continue;
    for (const m of response.data.messages) if (Date.parse(m.Created) >= since) ids.push(m.ID);
  }
  return ids;
}

/** Delete mails of the mail catcher by their ids. */
async function deleteMails(world, ids) {
  if (!ids || !ids.length) return;
  await sendRequest(world, { method: 'DELETE', url: `${mailRoot(world)}/api/v1/messages`, headers: { 'Content-Type': 'application/json' }, data: { IDs: ids } });
}

module.exports = {
  clean,
  listed,
  settings,
  appRoot,
  appUrl,
  portalRoot,
  mailRoot,
  sessionCookieName,
  waitFor,
  mailWait,
  onPortal,
  open,
  openPortal,
  resolveUser,
  portalState,
  SESSIONS,
  restoreSession,
  keepSession,
  forgetSessions,
  SIGN_IN_HINT,
  signInHeading,
  notifications,
  portalHeadings,
  shown,
  waitOrExplain,
  press,
  typeInto,
  expectSignInForm,
  expectNotification,
  answerOf,
  submitSignIn,
  signIn,
  codeBoxes,
  expectCodeForm,
  typeCode,
  base32Bytes,
  codeFor,
  markUsed,
  isUsed,
  freshCode,
  waitForMail,
  mailsSince,
  deleteMails,
};
