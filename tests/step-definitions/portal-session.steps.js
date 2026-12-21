'use strict';

// The sign-in portal: its sign-in form and refusals, "Remember me", who is signed in, sign-out and switching user.
// Signing in with the one-time code is in portal-one-time-code.steps.js.

const { Given, When, Then } = require('@cucumber/cucumber');
const { failure } = require('webship-js/tests/step-definitions/webship');
const h = require('./portal-helpers');

/**
 * Open the sign-in portal (its own address, without a page of the app to go back to).
 *
 * Example #1: Given I am on the sign-in portal
 * Example #2: When I open the sign-in portal
 * Example #3: Given we are on the sign-in portal
 * Example #4: When we open the sign-in portal
 * Example #5: And I open the sign-in portal
 */
Given(/^(?:I |we )*(?:am on|are on|open) the sign-in portal$/, async function () {
  await h.openPortal(this);
});

/**
 * Sign in on the portal's form with an account of the users registry (its username and password), with or without
 * "Remember me". The portal then shows what comes next: the page asked for, the request for a one-time code, or its
 * own page.
 *
 * Example #1: When I sign in as "member"
 * Example #2: When I sign in as "user"
 * Example #3: When we sign in as "administrator"
 * Example #4: And I sign in as "recovery"
 * Example #5: When I sign in as "member" and ask to be remembered
 */
When(/^(?:I |we )*sign in as "([^"]*)"( and ask to be remembered)?$/, async function (handle, remember) {
  await h.signIn(this, handle, { remember: !!remember });
});

/**
 * Sign in on the portal's form with a username and a password written in the step, for the refusals.
 *
 * Example #1: When I sign in with the username "member" and the password "not-the-password"
 * Example #2: When I sign in with the username "nobody" and the password "dD.123123ddd"
 * Example #3: When we sign in with the username "member" and the password "wrong"
 * Example #4: And I sign in with the username "user" and the password "wrong"
 * Example #5: When I sign in with the username "administrator" and the password "Not.The.Password1"
 */
When(/^(?:I |we )*sign in with the username "([^"]*)" and the password "([^"]*)"$/, async function (username, password) {
  await this.page.context().clearCookies();
  await h.submitSignIn(this, { username, password });
});

/**
 * The portal refused the sign-in with a message, and still shows its sign-in form.
 *
 * Example #1: Then the sign-in should be refused with "Incorrect username or password"
 * Example #2: Then the sign-in should be refused with "Incorrect username"
 * Example #3: And the sign-in should be refused with "Incorrect username or password"
 * Example #4: Then the sign-in should be refused with "password"
 * Example #5: But the sign-in should be refused with "Incorrect"
 */
Then(/^the sign-in should be refused with "([^"]*)"$/, async function (expected) {
  await h.expectNotification(this, expected, 'The portal says why it refused in a message at the top of the page; the step looks for a part of its text.');
  await h.expectSignInForm(this);
});

/**
 * A field of the sign-in form is marked as missing: the form was sent with it empty, and the browser refused it
 * itself (the field is required: the browser marks it invalid and moves to it) without asking the portal.
 *
 * Example #1: Then the field "Password" of the sign-in form should be marked as missing
 * Example #2: Then the field "Username" of the sign-in form should be marked as missing
 * Example #3: And the field "Password" of the sign-in form should be marked as missing
 * Example #4: And the field "Username" of the sign-in form should be marked as missing
 * Example #5: But the field "Password" of the sign-in form should be marked as missing
 */
Then(/^the field "([^"]*)" of the sign-in form should be marked as missing$/, async function (label) {
  const field = this.page.getByRole('textbox', { name: `${label} *`, exact: true });
  await h.waitOrExplain(this, field.and(this.page.locator(':invalid, [aria-invalid="true"]')), 'visible', async () => failure(this.page, `The field "${label}" of the sign-in form is not marked as missing.`, {
    found: `the field holds "${await field.inputValue({ timeout: h.waitFor(this) })}"`,
    hint: 'A field is marked when the form was sent without it: When I sign in with the username "member" and the password "".',
  }));
});

/**
 * The portal's sign-in form is (not) on the page.
 *
 * Example #1: Then I should see the sign-in form
 * Example #2: Then I should not see the sign-in form
 * Example #3: And we should see the sign-in form
 * Example #4: And we should not see the sign-in form
 * Example #5: But I should not see the sign-in form
 */
Then(/^(?:I |we )*should( not)? see the sign-in form$/, async function (not) {
  if (!not) return h.expectSignInForm(this);
  return h.waitOrExplain(this, h.signInHeading(this), 'hidden', async () => failure(this.page, 'The sign-in form is still on the page.', {
    found: h.listed(await h.notifications(this)),
    hint: 'The portal shows the form again after a refusal: check its message with "Then the sign-in should be refused with ...".',
  }));
});

/**
 * Who the portal knows as signed in, from its own answer (/api/state): nobody, or the account of the registry with
 * the password only or with two factors (the password and a one-time code).
 *
 * Example #1: Then I should be signed in as "member"
 * Example #2: Then I should be signed in as "user" with two factors
 * Example #3: And we should be signed in as "administrator" with two factors
 * Example #4: Then I should not be signed in
 * Example #5: And we should not be signed in
 */
Then(/^(?:I |we )*should( not)? be signed in(?: as "([^"]*)"( with two factors)?)?$/, async function (not, handle, two) {
  const state = await h.portalState(this);
  if (not) {
    if (state.username) {
      throw failure(this.page, `The portal still knows "${state.username}" as signed in.`, { hint: 'Sign out first: When I sign out. A remembered session holds until it is signed out.' });
    }
    return;
  }
  if (!handle) {
    if (!state.username) throw failure(this.page, 'Nobody is signed in to the portal.', { hint: 'Sign in first: When I sign in as "member".' });
    return;
  }
  const user = h.resolveUser(this, handle);
  if (state.username !== user.username) {
    throw failure(this.page, `The portal knows ${state.username ? `"${state.username}"` : 'nobody'} as signed in, not "${user.username}" (${handle}).`, {
      hint: `Sign in first: When I sign in as "${handle}". A sign-out or another sign-in in the same browser ends the session.`,
    });
  }
  if (two && state.level < 2) {
    throw failure(this.page, `"${user.username}" is signed in with the password only, not with two factors.`, { hint: `Enter the code after the password: When I enter the one-time code of "${handle}".` });
  }
});

/**
 * The portal greets the signed-in account by its name.
 *
 * Example #1: Then the portal should greet "Uma User"
 * Example #2: Then the portal should greet "Max Member"
 * Example #3: And the portal should greet "Ada Admin"
 * Example #4: And the portal should greet "Rae Recovery"
 * Example #5: Then the portal should greet "Uma"
 */
Then(/^the portal should greet "([^"]*)"$/, async function (name) {
  const greeting = this.page.getByRole('heading', { name: `Hi ${name}`, exact: false }).first();
  await h.waitOrExplain(this, greeting, 'visible', async () => failure(this.page, `The portal does not greet "${name}".`, {
    found: h.listed(await h.portalHeadings(this)),
    hint: 'The portal greets an account by its display name ("Hi Uma User") on its own pages once the password was taken.',
  }));
});

/**
 * The portal shows a message (a part of its text): a notice after an action, or a refusal.
 *
 * Example #1: Then the portal should say "An email has been sent to your address"
 * Example #2: Then the portal should say "Password has been reset"
 * Example #3: And the portal should say "The One-Time Password might be wrong"
 * Example #4: And the portal should say "verification token might have expired"
 * Example #5: Then the portal should say "Incorrect username or password"
 */
Then(/^the portal should say "([^"]*)"$/, async function (expected) {
  await h.expectNotification(this, expected, 'The portal shows its messages at the top of the page for a few seconds; the step looks for a part of the text.');
});

/**
 * Sign out with the portal's own "Logout" button (on the portal's page, opened first), and prove the portal knows
 * nobody in this browser afterwards.
 *
 * Example #1: When I sign out
 * Example #2: When we sign out
 * Example #3: And I sign out
 * Example #4: And we sign out
 * Example #5: Then I sign out
 */
When(/^(?:I |we )*sign out$/, async function () {
  const state = await h.portalState(this);
  if (!state.username) throw failure(this.page, 'Nobody is signed in, so there is nothing to sign out of.', { hint: 'Sign in first: When I sign in as "member".' });
  await h.openPortal(this);
  const logout = this.page.getByRole('button', { name: 'Logout', exact: true });
  await h.waitOrExplain(this, logout, 'visible', async () => failure(this.page, 'The portal shows no "Logout" button.', { found: await h.shown(this), hint: 'The portal shows "Logout" on its own page while an account is signed in.' }));
  await h.press(this, logout, 'Logout');
  await h.expectSignInForm(this);
  const after = await h.portalState(this);
  if (after.username) {
    throw failure(this.page, `"${after.username}" is still signed in after the sign-out.`, { hint: 'The sign-out ends the portal\'s session for every app of its domain; check portal.url (PORTAL_URL).' });
  }
  h.forgetSessions(this, state.username);
});

/**
 * Follow the protected app's own sign-out link (a link that leads to the portal's sign-out and back), and wait for
 * the page it leads back to.
 *
 * Example #1: When I follow the sign-out link "Sign out"
 * Example #2: When we follow the sign-out link "Sign out"
 * Example #3: And I follow the sign-out link "Log out"
 * Example #4: When I follow the sign-out link "Logout"
 * Example #5: And we follow the sign-out link "Sign out"
 */
When(/^(?:I |we )*follow the sign-out link "([^"]*)"$/, async function (text) {
  const state = await h.portalState(this);
  const link = this.page.getByRole('link', { name: text, exact: true }).filter({ visible: true }).first();
  await h.waitOrExplain(this, link, 'visible', async () => failure(this.page, `The page has no link "${text}".`, {
    found: h.listed(await this.page.getByRole('link').allInnerTexts()),
    hint: 'Name the sign-out link as the app shows it.',
  }));
  await h.press(this, link, text);
  await this.page.waitForURL((url) => url.origin !== h.portalRoot(this), { timeout: h.waitFor(this) });
  await this.smartSettle();
  if (state.username) h.forgetSessions(this, state.username);
});

/**
 * The portal's "Switch User": the signed-in account leaves and the sign-in form comes back.
 *
 * Example #1: When I switch user
 * Example #2: When we switch user
 * Example #3: And I switch user
 * Example #4: And we switch user
 * Example #5: Then I switch user
 */
When(/^(?:I |we )*switch user$/, async function () {
  const state = await h.portalState(this);
  const button = this.page.getByRole('button', { name: 'Switch User', exact: true });
  await h.waitOrExplain(this, button, 'visible', async () => failure(this.page, 'The page shows no "Switch User".', {
    found: await h.shown(this),
    hint: 'The portal offers "Switch User" on its own page while the password was taken and a second factor is asked for.',
  }));
  await h.press(this, button, 'Switch User');
  await h.expectSignInForm(this);
  if (state.username) h.forgetSessions(this, state.username);
});

/**
 * The portal's session cookie is (not) kept beyond the session: "Remember me" gives the cookie the long life of the
 * portal's remember-me setting (weeks or months), without it the cookie ends with the session (an hour or so).
 * A cookie that lives longer than `portal.rememberedAfter` hours (24 by default) counts as remembered.
 *
 * Example #1: Then my session should be remembered
 * Example #2: Then my session should not be remembered
 * Example #3: And our session should be remembered
 * Example #4: And our session should not be remembered
 * Example #5: But my session should not be remembered
 */
Then(/^(?:my|our) session should( not)? be remembered$/, async function (not) {
  const name = h.sessionCookieName(this);
  const cookies = (await this.page.context().cookies()).filter((c) => c.name === name);
  if (!cookies.length) {
    throw failure(this.page, `The browser holds no session cookie "${name}".`, { hint: 'Sign in first: When I sign in as "member". A portal with another session cookie name is named in portal.sessionCookie of cucumber.js.' });
  }
  const hours = Number(h.settings(this).rememberedAfter) || 24;
  const left = Math.max(...cookies.map((c) => (c.expires > 0 ? c.expires * 1000 - Date.now() : 0))) / 3600000;
  const remembered = left > hours;
  const life = left > 0 ? `${left.toFixed(1)} hours` : 'the life of the browser';
  if (!not && !remembered) throw failure(this.page, `The session cookie "${name}" lives ${life}: the session is not remembered.`, { hint: 'Tick "Remember me": When I sign in as "member" and ask to be remembered.' });
  if (not && remembered) throw failure(this.page, `The session cookie "${name}" lives ${life}: the session is remembered.`, { hint: 'Sign in without "Remember me": When I sign in as "member".' });
});

/**
 * The account is signed in on the portal with the password only, the way a scenario starts: a session kept from an
 * earlier sign-in of the run is taken over when the portal still knows it, else the sign-in form is used.
 *
 * Example #1: Given I am signed in as "member"
 * Example #2: Given I am signed in as "user"
 * Example #3: Given we are signed in as "administrator"
 * Example #4: And I am signed in as "recovery"
 * Example #5: Given we are signed in as "member"
 */
Given(/^(?:I |we )*(?:am|are) signed in as "([^"]*)"$/, async function (handle) {
  const user = h.resolveUser(this, handle);
  if (await h.restoreSession(this, user, 1)) return;
  await h.signIn(this, handle, { fresh: true });
  await h.keepSession(this, user, 1);
});

