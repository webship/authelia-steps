'use strict';

// The reset password flow: ask for the mail on the portal, open the link of the mail in the local mail catcher, set
// the new password. The mails a scenario asked for are removed from the catcher at its end (After hook below).

const { When, Then, Before, After } = require('@cucumber/cucumber');
const { failure, fillLocator } = require('webship-js/tests/step-definitions/webship');
const h = require('./portal-helpers');

Before(function () {
  this.__portalMailSince = Date.now();
  this.__portalMailTo = new Set();
});

After(async function () {
  if (!this.page || !this.__portalMailTo || !this.__portalMailTo.size) return;
  await h.deleteMails(this, await h.mailsSince(this, [...this.__portalMailTo], this.__portalMailSince));
});

/**
 * Ask the portal for the reset password mail of an account of the registry: "Reset password?" on the sign-in form,
 * the username, "Reset". Ends on the message the portal shows.
 *
 * Example #1: When I ask to reset the password of "recovery"
 * Example #2: When we ask to reset the password of "recovery"
 * Example #3: And I ask to reset the password of "member"
 * Example #4: When I ask to reset the password of "user"
 * Example #5: And we ask to reset the password of "recovery"
 */
When(/^(?:I |we )*ask to reset the password of "([^"]*)"$/, async function (handle) {
  const user = h.resolveUser(this, handle);
  const page = this.page;
  await h.openPortal(this, '/reset-password/step1');
  const heading = page.getByRole('heading', { name: 'Reset password', exact: true });
  await h.waitOrExplain(this, heading, 'visible', async () => failure(page, 'The portal shows no "Reset password" form.', {
    found: await h.shown(this),
    hint: 'The sign-in form offers "Reset password?" when the portal lets accounts reset their password (its password_reset is not disabled).',
  }));
  this.__portalMailTo.add(user.email || user.username);
  this.__portalResetAsked = Date.now();
  await fillLocator(page, page.getByRole('textbox', { name: 'Username', exact: true }), user.username, 'Username');
  const answered = h.answerOf(this, (r) => r.request().method() === 'POST' && /\/api\/reset-password\/identity\/start$/.test(new URL(r.url()).pathname), 'the reset password request');
  await h.press(this, page.getByRole('button', { name: 'Reset', exact: true }), 'Reset');
  await answered;
  await this.smartSettle();
});

/**
 * A mail whose subject holds a text came to an account of the registry (to its email address) since the scenario
 * started, in the local mail catcher.
 *
 * Example #1: Then a mail "Reset your password" should come to "recovery"
 * Example #2: Then a mail "Password changed successfully" should come to "recovery"
 * Example #3: And a mail "Reset your password" should come to "recovery"
 * Example #4: And a mail "Password changed" should come to "recovery"
 * Example #5: Then a mail "Reset your password" should come to "member"
 */
Then(/^a mail "([^"]*)" should come to "([^"]*)"$/, async function (subject, handle) {
  const user = h.resolveUser(this, handle);
  const address = user.email || user.username;
  this.__portalMailTo.add(address);
  await h.waitForMail(this, address, subject, this.__portalMailSince);
});

/**
 * Open the reset password link of the newest reset mail to an account (its link to the portal's new password form),
 * in the browser, as a person clicks it in their mail.
 *
 * Example #1: When I open the reset link of the mail to "recovery"
 * Example #2: When we open the reset link of the mail to "recovery"
 * Example #3: And I open the reset link of the mail to "recovery"
 * Example #4: And we open the reset link of the mail to "member"
 * Example #5: Then I open the reset link of the mail to "recovery"
 */
When(/^(?:I |we )*open the reset link of the mail to "([^"]*)"$/, async function (handle) {
  const user = h.resolveUser(this, handle);
  const address = user.email || user.username;
  this.__portalMailTo.add(address);
  const mail = await h.waitForMail(this, address, '', this.__portalResetAsked || this.__portalMailSince);
  const link = (mail.text.match(/https?:\/\/\S+\/reset-password\/step2\?\S+/) || mail.html.match(/https?:\/\/[^"'\s<>]+\/reset-password\/step2\?[^"'\s<>]+/) || [])[0];
  if (!link) {
    throw failure(this.page, `The mail "${mail.subject}" to ${address} has no reset password link.`, { hint: `Ask for the reset mail first: When I ask to reset the password of "${handle}".` });
  }
  this.__portalResetLink = link.replace(/&amp;/g, '&');
  await h.open(this, this.__portalResetLink);
});

/**
 * Open again the reset link opened before in the scenario (a link of the mail is good for one reset only).
 *
 * Example #1: When I open the same reset link again
 * Example #2: When we open the same reset link again
 * Example #3: And I open the same reset link again
 * Example #4: And we open the same reset link again
 * Example #5: Then I open the same reset link again
 */
When(/^(?:I |we )*open the same reset link again$/, async function () {
  if (!this.__portalResetLink) {
    throw failure(this.page, 'No reset link was opened in this scenario.', { hint: 'Open the link of the mail first: When I open the reset link of the mail to "recovery".' });
  }
  await h.open(this, this.__portalResetLink);
});

/** The new password form (step 2), once the portal checked the link and turned its fields on. */
async function newPasswordForm(world) {
  const page = world.page;
  const field = page.getByRole('textbox', { name: 'New password', exact: true });
  await h.waitOrExplain(world, field.and(page.locator(':enabled')), 'visible', async () => failure(page, 'The new password form is not ready.', {
    found: h.listed(await h.notifications(world)),
    hint: 'The form opens from the link of the newest reset mail; a link already used, or an old one, is refused. Ask again: When I ask to reset the password of "recovery".',
  }));
  return { first: field, second: page.getByRole('textbox', { name: 'Repeat new password', exact: true }) };
}

/**
 * What the portal answered to the new password, as a line for a failure (`the portal answered "..."`), or '' when it
 * took it or sent no answer to read. Its messages close after a few seconds; its answer stays.
 */
async function refusalOf(response) {
  let answer = null;
  try {
    answer = await response.json();
  } catch {
    return '';
  }
  if (!answer || typeof answer !== 'object' || answer.status === 'OK') return '';
  return `the portal answered "${h.clean(answer.message || answer.status)}"`;
}

/**
 * Fill in the two fields of the new password form and press "Reset". When the two match, the portal is sent the
 * password and its answer is returned, and what it answered when it refused is kept for the steps after
 * (`world.__portalResetRefusal`); when they differ the form refuses them itself and sends nothing (null).
 */
async function setNewPassword(world, password, repeated) {
  const page = world.page;
  const form = await newPasswordForm(world);
  world.__portalResetRefusal = '';
  await fillLocator(page, form.first, password, 'New password');
  await fillLocator(page, form.second, repeated, 'Repeat new password');
  const reset = page.getByRole('button', { name: 'Reset', exact: true });
  if (password !== repeated) {
    await h.press(world, reset, 'Reset', 'The form turns "Reset" on once the link of the mail was checked.');
    await world.smartSettle();
    return null;
  }
  const answered = h.answerOf(world, (r) => r.request().method() === 'POST' && /\/api\/reset-password$/.test(new URL(r.url()).pathname), 'the new password');
  await h.press(world, reset, 'Reset', 'The form turns "Reset" on once the link of the mail was checked.');
  const response = await answered;
  world.__portalResetRefusal = await refusalOf(response);
  await world.smartSettle();
  return response;
}

/**
 * Set the new password of an account on the portal's new password form: the account's own password of the registry,
 * in both fields (a suite gives the account back the password it had).
 *
 * Example #1: When I set the new password of "recovery"
 * Example #2: When we set the new password of "recovery"
 * Example #3: And I set the new password of "recovery"
 * Example #4: And we set the new password of "member"
 * Example #5: Then I set the new password of "recovery"
 */
When(/^(?:I |we )*set the new password of "([^"]*)"$/, async function (handle) {
  const user = h.resolveUser(this, handle);
  await setNewPassword(this, user.password, user.password);
});

/**
 * Set a new password written in the step, in the first field, and another (or the same) in the second, for the
 * refusals.
 *
 * Example #1: When I set the new password "short1A!" repeated as "short1A!"
 * Example #2: When I set the new password "Long.Password1" repeated as "Long.Password2"
 * Example #3: And we set the new password "nouppercase1!" repeated as "nouppercase1!"
 * Example #4: When we set the new password "NoNumber.Here" repeated as "NoNumber.Here"
 * Example #5: And I set the new password "" repeated as ""
 */
When(/^(?:I |we )*set the new password "([^"]*)" repeated as "([^"]*)"$/, async function (password, repeated) {
  await setNewPassword(this, password, repeated);
});

/**
 * The portal refused the new password with a message: its own (a notification) or the form's (under a field).
 *
 * Example #1: Then the new password should be refused with "does not meet the password policy requirements"
 * Example #2: Then the new password should be refused with "Passwords do not match"
 * Example #3: And the new password should be refused with "Must be at least 10 characters in length"
 * Example #4: But the new password should be refused with "password policy"
 * Example #5: Then the new password should be refused with "do not match"
 */
Then(/^the new password should be refused with "([^"]*)"$/, async function (expected) {
  const page = this.page;
  const message = page.getByRole('region', { name: 'Notifications' }).getByRole('dialog').filter({ hasText: expected })
    .or(page.getByText(expected, { exact: false }).filter({ visible: true }));
  await h.waitOrExplain(this, message.first(), 'visible', async () => failure(page, `The portal does not refuse the new password with "${expected}".`, {
    found: [h.listed([...(await h.notifications(this)), ...(await page.getByRole('alert').allInnerTexts())]), this.__portalResetRefusal].filter(Boolean).join('; '),
    hint: 'Both refusals are messages at the top of the page: "Passwords do not match" is the form\'s own, the password policy refusal is the portal\'s answer. The lines under the field are what the policy asks.',
  }));
  await newPasswordForm(this);
});

/**
 * The password was reset: the portal shows its sign-in form again with its message.
 *
 * Example #1: Then the password should be reset
 * Example #2: Then the password should have been reset
 * Example #3: And the password should be reset
 * Example #4: And the password should have been reset
 * Example #5: But the password should be reset
 */
Then(/^the password should (?:be|have been) reset$/, async function () {
  await h.expectNotification(this, 'Password has been reset', 'After the new password is taken the portal shows its sign-in form with the message "Password has been reset".', this.__portalResetRefusal);
  await h.expectSignInForm(this);
});
