'use strict';

// The app behind the portal: a page asked for sends a visitor to the portal and back, a page the rules refuse is
// refused, a page for every visitor is open. The app's own pages are read with webship-js's built-in steps.

const { When, Then } = require('@cucumber/cucumber');
const playwright = require('playwright');
const { failure, isTimeout } = require('webship-js/tests/step-definitions/webship');
const h = require('./portal-helpers');

/** The path and query of an address of the app, for messages. */
function pathOf(world, url) {
  try {
    const parsed = new URL(url);
    return parsed.origin === h.appRoot(world) ? `${parsed.pathname}${parsed.search}` : url;
  } catch {
    return url;
  }
}

/**
 * The first answer of the app to a request for a page, before any redirect, as this browser (its cookies) or as a
 * new visitor. webship-js's sendRequest follows redirects, and the redirect to the portal is what is checked here.
 */
async function firstAnswer(world, href, { visitor = false } = {}) {
  const url = h.appUrl(world, href);
  const own = visitor ? await playwright.request.newContext({ ignoreHTTPSErrors: true }) : null;
  try {
    const response = await (own || world.page.context().request).get(url, { maxRedirects: 0, failOnStatusCode: false, ignoreHTTPSErrors: true, timeout: h.waitFor(world) });
    return { status: response.status(), location: response.headers().location || '' };
  } catch (error) {
    if (!isTimeout(error)) throw error;
    throw failure(world.page, `The app gave no answer for ${pathOf(world, url)} in ${h.waitFor(world) / 1000} s.`, {
      hint: 'The app asks the portal about every request: check that both answer (the portal\'s /api/health) and the log of the web container. A slow machine needs a longer portal.wait (PORTAL_WAIT) in cucumber.js.',
    });
  } finally {
    if (own) await own.dispose();
  }
}

/** " (sent to <location>)" for a message, or nothing. */
function sentTo(answer) {
  return answer.location ? ` (sent to ${answer.location})` : '';
}

/**
 * Open a page of the protected app (a path of launchUrl, or a whole address). A visitor without a session lands on
 * the portal; the step ends wherever the browser ends.
 *
 * Example #1: When I open the protected page "/"
 * Example #2: When I open the protected page "/secure/"
 * Example #3: When we open the protected page "/admin/"
 * Example #4: And I open the protected page "/public/"
 * Example #5: Given I open the protected page "/secure/?report=yearly"
 */
When(/^(?:I |we )*open the protected page "([^"]*)"$/, async function (href) {
  await h.open(this, h.appUrl(this, href));
});

/**
 * The browser was sent to the portal's sign-in form, with the page of the app it asked for to go back to.
 *
 * Example #1: Then I should be sent to the sign-in portal
 * Example #2: Then we should be sent to the sign-in portal
 * Example #3: And I should be sent to the sign-in portal
 * Example #4: And we should be sent to the sign-in portal
 * Example #5: But I should be sent to the sign-in portal
 */
Then(/^(?:I |we )*should be sent to the sign-in portal$/, async function () {
  if (!h.onPortal(this)) {
    throw failure(this.page, `The browser is not on the sign-in portal (${h.portalRoot(this)}).`, { hint: 'A page the rules protect sends a visitor without a session to the portal; a page for every visitor does not. Open a protected page first: When I open the protected page "/".' });
  }
  if (!new URL(this.page.url()).searchParams.get('rd')) {
    throw failure(this.page, 'The portal was opened without the page of the app to go back to (no "rd" in its address).', { hint: 'Open a page of the app, not the portal itself: When I open the protected page "/".' });
  }
  await h.expectSignInForm(this);
});

/**
 * The browser is on a page of the app (a path of launchUrl), not on the portal.
 *
 * Example #1: Then I should be on the protected page "/secure/"
 * Example #2: Then I should be on the protected page "/"
 * Example #3: And we should be on the protected page "/admin/"
 * Example #4: Then we should be on the protected page "/public/"
 * Example #5: And I should be on the protected page "/secure/?report=yearly"
 */
Then(/^(?:I |we )*should be on the protected page "([^"]*)"$/, async function (href) {
  const wanted = h.appUrl(this, href);
  try {
    await this.page.waitForURL((url) => url.href === wanted, { timeout: h.waitFor(this) });
  } catch (e) {
    throw failure(this.page, `The browser is not on the page ${pathOf(this, wanted)} of the app.`, {
      found: h.onPortal(this) ? `the portal, which shows ${await h.shown(this)}` : pathOf(this, this.page.url()),
      hint: 'After the sign-in the portal sends the browser back to the page it asked for; a page that needs a second factor asks for the code first: When I enter the one-time code of "user".',
    });
  }
  await this.smartSettle();
});

/**
 * The app opens a page to the signed-in account (200 with no trip to the portal), or the portal's rules refuse it
 * (403), whatever the app shows on the refusal page.
 *
 * Example #1: Then the page "/secure/" should be open to me
 * Example #2: Then the page "/admin/" should be refused to me
 * Example #3: And the page "/" should be open to us
 * Example #4: But the page "/admin/" should be refused to us
 * Example #5: Then the page "/public/" should be open to me
 */
Then(/^the page "([^"]*)" should be (open|refused) to (?:me|us)$/, async function (href, outcome) {
  const answer = await firstAnswer(this, href);
  const wanted = outcome === 'open' ? 200 : 403;
  if (answer.status !== wanted) {
    let hint = 'The account may open this page: check the access rules of the portal and the account\'s groups.';
    if (answer.status === 302) hint = 'The portal wants a sign-in, or a second factor for this page: Given I am signed in as "user" with a one-time code.';
    else if (answer.status === 403) hint = 'The portal\'s rules refuse this page to the account (its groups).';
    throw failure(this.page, `The page ${href} answered ${answer.status}${sentTo(answer)}, not ${wanted} (${outcome}).`, { hint });
  }
});

/**
 * A page of the app asks the signed-in account for a second factor: the account signed in with the password only,
 * and the page sends it back to the portal for the one-time code instead of opening.
 *
 * Example #1: Then the page "/secure/" should ask me for a second factor
 * Example #2: Then the page "/admin/" should ask me for a second factor
 * Example #3: And the page "/secure/" should ask us for a second factor
 * Example #4: But the page "/secure/?report=yearly" should ask me for a second factor
 * Example #5: Then the page "/reports" should ask us for a second factor
 */
Then(/^the page "([^"]*)" should ask (?:me|us) for a second factor$/, async function (href) {
  const state = await h.portalState(this);
  if (!state.username) {
    throw failure(this.page, 'Nobody is signed in, so no page asks for a second factor yet.', { hint: 'Sign in with the password first: Given I am signed in as "member".' });
  }
  const answer = await firstAnswer(this, href);
  if (answer.status !== 302 || !answer.location.startsWith(h.portalRoot(this))) {
    throw failure(this.page, `The page ${href} answered ${answer.status}${sentTo(answer)} to "${state.username}", not a redirect to the portal for a second factor.`, {
      hint: answer.status === 200 ? 'The page needs one factor only, or the account is already signed in with two.' : 'The portal\'s rules refuse this page to the account (403).',
    });
  }
});

/**
 * A page of the app for a new visitor (no session): open to every visitor without a trip to the portal, or sent to
 * the sign-in portal.
 *
 * Example #1: Then the page "/public/" should be open to every visitor
 * Example #2: Then the page "/" should send visitors to the sign-in portal
 * Example #3: And the page "/app.css" should be open to every visitor
 * Example #4: And the page "/admin/" should send visitors to the sign-in portal
 * Example #5: But the page "/secure/" should send visitors to the sign-in portal
 */
Then(/^the page "([^"]*)" should (be open to every visitor|send visitors to the sign-in portal)$/, async function (href, outcome) {
  const answer = await firstAnswer(this, href, { visitor: true });
  if (outcome.startsWith('be open')) {
    if (answer.status !== 200) {
      throw failure(this.page, `The page ${href} answered ${answer.status}${sentTo(answer)} to a new visitor, not 200.`, { hint: 'A page for every visitor has a bypass rule in the portal\'s access rules.' });
    }
    return;
  }
  if (answer.status !== 302 || !answer.location.startsWith(h.portalRoot(this))) {
    throw failure(this.page, `The page ${href} answered ${answer.status}${sentTo(answer)} to a new visitor, not a redirect to the sign-in portal (${h.portalRoot(this)}).`, { hint: 'A page the portal protects answers a visitor without a session with a redirect to the portal; a page with a bypass rule answers 200.' });
  }
});
