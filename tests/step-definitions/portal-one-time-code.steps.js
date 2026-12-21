'use strict';

// The second factor: the portal asks for a one-time code after the password, and the code is worked out from the
// account's key (otpSecret in the users registry) the way an authenticator app works it out.

const { Given, When, Then } = require('@cucumber/cucumber');
const { friendly, failure } = require('webship-js/tests/step-definitions/webship');
const h = require('./portal-helpers');

/** The key of an account's one-time codes, or a failure that says where to set it. */
function keyOf(world, handle) {
  const user = h.resolveUser(world, handle);
  if (!user.otpSecret) {
    throw friendly({
      message: `The users registry has no otpSecret for "${handle}".`,
      hint: `Set worldParameters.users.${handle}.otpSecret in cucumber.js to the account's key (base32, as an authenticator app gets it); the build of the site sets the account's one-time code up with it.`,
    });
  }
  return { user, key: user.otpSecret };
}

/** Type the fresh code of an account and check the portal took it. */
async function enterCodeOf(world, handle) {
  const { user, key } = keyOf(world, handle);
  const { code, counter } = h.freshCode(world, key);
  const response = await h.typeCode(world, code);
  h.markUsed(key, counter);
  if (response.status() !== 200) {
    throw failure(world.page, `The portal refused the one-time code of "${handle}" (${user.username}) with ${response.status()}.`, {
      found: h.listed(await h.notifications(world)),
      hint: 'The code is worked out from otpSecret in cucumber.js and the clock of this machine: check that the key is the one the build set up, and that the clock of this machine and of the portal agree.',
    });
  }
  return user;
}

/**
 * The portal asks for a one-time code (the second factor of an account that has one set up).
 *
 * Example #1: Then I should be asked for a one-time code
 * Example #2: Then we should be asked for a one-time code
 * Example #3: And I should be asked for a one-time code
 * Example #4: And we should be asked for a one-time code
 * Example #5: But I should be asked for a one-time code
 */
Then(/^(?:I |we )*should be asked for a one-time code$/, async function () {
  await h.expectCodeForm(this);
});

/**
 * Type the one-time code of an account of the registry, worked out from its key at this moment. A code an earlier
 * scenario or run already typed is never typed again: the next window's code is typed, which the portal also takes.
 *
 * Example #1: When I enter the one-time code of "user"
 * Example #2: When I enter the one-time code of "administrator"
 * Example #3: And we enter the one-time code of "user"
 * Example #4: When we enter the one-time code of "administrator"
 * Example #5: And I enter the one-time code of "administrator"
 */
When(/^(?:I |we )*enter the one-time code of "([^"]*)"$/, async function (handle) {
  await enterCodeOf(this, handle);
});

/**
 * Type a one-time code written in the step (for the refusals).
 *
 * Example #1: When I enter the one-time code "000000"
 * Example #2: When I enter the one-time code "123456"
 * Example #3: And we enter the one-time code "999999"
 * Example #4: When we enter the one-time code "111111"
 * Example #5: And I enter the one-time code "424242"
 */
When(/^(?:I |we )*enter the one-time code "(\d{6,8})"$/, async function (code) {
  await h.typeCode(this, code);
});

/**
 * The portal refused the one-time code with a message, and still asks for one.
 *
 * Example #1: Then the one-time code should be refused with "The One-Time Password might be wrong"
 * Example #2: Then the one-time code should be refused with "might be wrong"
 * Example #3: And the one-time code should be refused with "The One-Time Password might be wrong"
 * Example #4: But the one-time code should be refused with "wrong"
 * Example #5: Then the one-time code should be refused with "One-Time Password"
 */
Then(/^the one-time code should be refused with "([^"]*)"$/, async function (expected) {
  await h.expectNotification(this, expected, 'The portal says why it refused the code in a message at the top of the page; the step looks for a part of its text.');
  await h.expectCodeForm(this);
});

/**
 * The page asked for needs a second factor that the account has not set up: the portal asks to register a device.
 *
 * Example #1: Then I should be asked to register a device for the second factor
 * Example #2: Then we should be asked to register a device for the second factor
 * Example #3: And I should be asked to register a device for the second factor
 * Example #4: And we should be asked to register a device for the second factor
 * Example #5: But I should be asked to register a device for the second factor
 */
Then(/^(?:I |we )*should be asked to register a device for the second factor$/, async function () {
  await h.waitOrExplain(this, this.page.getByRole('button', { name: 'Register device', exact: true }), 'visible', async () => failure(this.page, 'The portal does not ask to register a device.', {
    found: await h.shown(this),
    hint: 'The portal asks to register a device when a page needs a second factor and the signed-in account has none set up; an account with a one-time code is asked for the code instead.',
  }));
});

/**
 * The account is signed in on the portal with two factors (the password and a one-time code), the way a scenario
 * starts: a session kept from an earlier sign-in of the run is taken over when the portal still knows it.
 *
 * Example #1: Given I am signed in as "user" with a one-time code
 * Example #2: Given I am signed in as "administrator" with a one-time code
 * Example #3: Given we are signed in as "user" with a one-time code
 * Example #4: And I am signed in as "administrator" with a one-time code
 * Example #5: Given we are signed in as "administrator" with a one-time code
 */
Given(/^(?:I |we )*(?:am|are) signed in as "([^"]*)" with a one-time code$/, async function (handle) {
  const { user } = keyOf(this, handle);
  if (await h.restoreSession(this, user, 2)) return;
  await h.signIn(this, handle, { fresh: true });
  // Without a page asking for it, the portal asks for the second factor on its own page once the password is taken.
  await enterCodeOf(this, handle);
  await h.keepSession(this, user, 2);
});
