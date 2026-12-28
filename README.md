<p align="center"><img src="https://raw.githubusercontent.com/webship/authelia-steps/2.0.x/assets/logo.svg" alt="Authelia logo" width="160"></p>

# authelia-steps

[![Test](https://github.com/webship/authelia-steps/actions/workflows/test.yml/badge.svg)](https://github.com/webship/authelia-steps/actions/workflows/test.yml)

<!-- links:start -->
**Links:** [npm](https://www.npmjs.com/package/@webship-js/authelia-steps) · [GitHub](https://github.com/webship/authelia-steps) · [Issues](https://github.com/webship/authelia-steps/issues) · [Changelog](https://github.com/webship/authelia-steps/blob/2.0.x/CHANGELOG.md) · [Webship-js](https://webship.co/docs/webship-js/2.0.x)
<!-- links:end -->

Cucumber step definitions for testing apps protected by an Authelia sign-in portal (4.39), with
[webship-js](https://webship.co/docs/webship-js/2.0.x), a BDD browser automation harness built on Playwright and
Cucumber-js. The pack covers what the portal does for every app behind it:

- **the sign-in portal**: its sign-in form, a refused password, a field left empty, "Remember me", who the portal knows
  as signed in and with how many factors, its greeting and its messages;
- **the second factor**: the one-time code (TOTP) worked out from the account's key the way an authenticator app does
  it, a wrong code refused, an account without a code asked to register a device;
- **the protected app**: a visitor sent to the portal and back to the page asked for, a page open to every visitor, a
  page that asks for a second factor, a page the access rules refuse to an account outside a group;
- **sign-out**: the portal's own "Logout", the app's sign-out link, "Switch User";
- **the reset password flow**: the mail in the local mail catcher, its link, a new password refused by the password
  policy or because the two fields differ, the link that works once only.

Each step waits for what a person waits for (the answer of the portal to the form, the next form, its message, the
mail). No step waits on the clock, and every wait has the length set in `cucumber.js` (`worldParameters.portal`).

No step phrase names the system: a scenario reads `When I enter the one-time code of "user"` and
`Then the page "/admin/" should be refused to me`.

Authelia is under the Apache-2.0 licence. The pack's test site (in [`site/`](site)) is made up: a small PHP app with
four pages, the portal's access rules for them, and four accounts.

CI builds that site with [DDEV](https://ddev.com) on the runner, runs the whole suite against it twice on every push and
pull request (Node.js 24 and 26), checks after each run that the site holds what it held before, then runs the
assertions that must fail. See [The test site](#the-test-site) and
[`.github/workflows/test.yml`](.github/workflows/test.yml).

## Logging in first

Most scenarios start by signing in, so these are the steps to know first:

| Step | What it does |
| --- | --- |
| `Given I am signed in as "member"` | Signs in with the password, as an account of the users registry by its handle. The first time in a run through the sign-in form, then its session is put back |
| `Given I am signed in as "user" with a one-time code` | The same with both factors: the password, then the one-time code of the account's key |
| `When I sign in as "member"` / `… and ask to be remembered` | A new session through the sign-in form (on the portal the app sent the browser to); fails with the portal's message when it refuses |
| `When I enter the one-time code of "user"` | The code of the account's key for now, typed into the code boxes |
| `When I sign in with the username "member" and the password "…"` | Sends the sign-in form as typed and asserts nothing: for scenarios about the sign-in itself |
| `Then I should be signed in as "user" with two factors` / `should be signed in as "member"` / `should not be signed in` | What the portal itself knows of the browser's session |
| `When I sign out` | The portal's "Logout"; proves the portal knows nobody afterwards |

```gherkin
Scenario: A visitor is sent to the portal and back
  When I open the protected page "/"
  Then I should be sent to the sign-in portal
  When I sign in as "member"
  Then I should be on the protected page "/"
  And I should see "Signed in as Max Member"
  When I sign out
  Then I should not be signed in
```

## From nothing to a green run

What the machine needs: Docker, [DDEV](https://ddev.com), git, curl, and Node.js 24 or later with npm. The site runs in
one DDEV project with no database container (the web container holds the app, the portal, its sessions and the mail
catcher, about 250 MB of memory).

**1. The site.** Either way makes the same site: the portal 4.39.28 (its own release binary, checked against the
release's checksum) with the file user backend, SQLite and its sessions in Redis, in front of the small app of
[`site/app`](site/app), with the accounts `administrator`, `user`, `member` and `recovery` (each `@example.com`) and
one-time codes set up for the first two (see [The test site](#the-test-site)).

The pack's own build script (the one CI runs) makes it in a DDEV project; its accounts have the password
`dD.123123ddd`:

```bash
git clone https://github.com/webship/authelia-steps.git
SITE_DIR="$PWD/authelia-site" authelia-steps/.github/scripts/build-ddev-site.sh
```

The app answers at `https://autheliasteps.ddev.site`, the portal at `https://auth.autheliasteps.ddev.site`, the mail
catcher at `https://autheliasteps.ddev.site:8026`.

In the [Webship Workspace](https://github.com/webship/workspace) (container-based, DDEV by default), its plugin for this
system builds the same site in a sites folder and wires this pack into the testing setup of the site. Its accounts are
the same four, with the same one-time code keys and the workspace's shared password. A new workspace has the `dev/`
sites folder:

```bash
bash core/scripts/plugins.sh --require @webship.co/workspace-authelia --with-needs
bash core/scripts/plugins.sh --activate authelia --with-needs
bash core/scripts/plugins.sh --install authelia
bash dev/cmd-authelia-project.sh autheliasite --install --add-users
bash dev/cmd-tools-testing.sh autheliasite --run
```

That app answers at `https://autheliasite.ddev.site`, its portal at `https://auth.autheliasite.ddev.site`.

**2. A test project.**

```bash
mkdir portal-tests && cd portal-tests
npm init -y
npm install --save-dev webship-js @webship-js/authelia-steps
npx init-webship-js
```

**3. `cucumber.js`.** Add the pack's step definitions after webship-js's own, and give the world its parameters. These
keys take the place of the starter's own `requireModule`, `require`, `tags` and `launchUrl` (keep one of each: in a
JavaScript object the last one wins):

```javascript
requireModule: ['tsx/cjs'],
require: [
  'node_modules/webship-js/tests/step-definitions/**/*.js',
  'node_modules/@webship-js/authelia-steps/tests/step-definitions/**/*.js',
],
tags: process.env.CUCUMBER_TAGS || 'not @wip and not @must-fail',
worldParameters: {
  // The browser logs "Failed to load resource ... status of N" for a page that answers with an error status (the 403
  // page of a refused page, a 401 of the portal's API after a refused password), and the portal's own page logs
  // "AxiosError: Request failed with status code 401" for a refused password or code.
  javascript: { mode: 'warn', levels: ['error'], ignore: 'status of (401|403|404)|AxiosError: Request failed with status code (400|401|403)' },
  launchUrl: process.env.LAUNCH_URL || 'https://autheliasteps.ddev.site',
  // The pack's settings (see "Settings" below).
  portal: { url: process.env.PORTAL_URL || null, mailUrl: process.env.MAIL_URL || null, sessionCookie: 'authelia_session', rememberedAfter: 24, wait: 20, mailWait: 30 },
  users: {
    administrator: { username: 'administrator', password: process.env.CMS_ADMINISTRATOR_PASSWORD || 'dD.123123ddd', name: 'Ada Admin', email: 'administrator@example.com', otpSecret: 'WEBSHIPADMINISTRATORONETIMECODEA' },
    user: { username: 'user', password: process.env.CMS_USER_PASSWORD || 'dD.123123ddd', name: 'Uma User', email: 'user@example.com', otpSecret: 'WEBSHIPUSERACCOUNTONETIMECODEAAA' },
    member: { username: 'member', password: process.env.CMS_MEMBER_PASSWORD || 'dD.123123ddd', name: 'Max Member', email: 'member@example.com' },
    recovery: { username: 'recovery', password: process.env.CMS_RECOVERY_PASSWORD || 'dD.123123ddd', name: 'Rae Recovery', email: 'recovery@example.com' },
  },
  // … webship-js's own parameters (minWaitTime, screenshot …)
},
```

This repository's own [`cucumber.js`](cucumber.js) is a whole example.

**4. A feature.** Copy one of the pack's features (they ship in
`node_modules/@webship-js/authelia-steps/tests/features/`) into your `tests/features/`, or write one:

```gherkin
Feature: The second factor
  Scenario: The reports ask for the one-time code
    When I open the protected page "/secure/"
    And I sign in as "user"
    Then I should be asked for a one-time code
    When I enter the one-time code of "user"
    Then I should be on the protected page "/secure/"
    And I should be signed in as "user" with two factors
```

**5. Run.** Set `LAUNCH_URL` to the app's address (the default is the build script's), and run:

```bash
LAUNCH_URL=https://autheliasteps.ddev.site npx cucumber-js
LAUNCH_URL=https://autheliasite.ddev.site npx cucumber-js         # the Workspace's site
npx cucumber-js tests/features/two-factor.feature                 # one feature
```

## Install

```bash
npm install --save-dev webship-js @webship-js/authelia-steps
```

Then add its steps to `cucumber.js`, after those of webship-js, as in [From nothing to a green run](#from-nothing-to-a-green-run).

The session phrases (`I sign out`, `I should see the sign-in form`, `I enter the one-time code of "…"` …) are the ones
other step packs use for their own sign-in. To test the portal and an app behind it with the app's own pack, load each
pack in a profile of its own in `cucumber.js`, one per site.

In the [Webship Workspace](https://webship.co/docs/webship-workspace/1.0.x) (container-based, DDEV by default), the
[`@webship.co/workspace-authelia`](https://github.com/webship/workspace-authelia) plugin builds a site and wires this
pack into its tests: see [its Install section](https://github.com/webship/workspace-authelia#install).

## Settings

The pack's settings live in one block, `worldParameters.portal` of `cucumber.js`; an environment variable wins over each.

| Setting | Variable | Default | What it is |
| --- | --- | --- | --- |
| `url` | `PORTAL_URL` | the app's address with `auth.` in front | The sign-in portal |
| `mailUrl` | `MAIL_URL` | the app's address on port 8026 (DDEV's mail catcher) | The mail catcher the portal sends its mails to |
| `sessionCookie` | `PORTAL_SESSION_COOKIE` | `authelia_session` | The name of the portal's session cookie |
| `rememberedAfter` | | `24` | A session cookie that lives longer than this many hours counts as remembered |
| `wait` | `PORTAL_WAIT` | `20` here; unset, webship-js's `timeouts.step` (10 s) | How long a step waits for the page, in seconds; keep it below webship-js's step timeout (45 s) |
| `mailWait` | `PORTAL_MAIL_WAIT` | `30` here; unset, webship-js's `timeouts.page` (30 s) | How long a step waits for a mail, in seconds |

The accounts are `worldParameters.users`, by handle: `username`, `password`, `name`, `email`, and `otpSecret` (the
base32 key of the one-time codes, as an authenticator app holds it) for an account with a second factor. The
`CMS_<HANDLE>_USERNAME`, `_PASSWORD` and `_OTP_SECRET` variables replace them in this repository's `cucumber.js`.

## Steps

Each step's JSDoc in [`tests/step-definitions/`](tests/step-definitions) gives five ways to write it and what it says
when it fails.

### The sign-in portal

| Step | What it does |
| --- | --- |
| `Given I am on the sign-in portal` / `When I open the sign-in portal` | The portal's own address |
| `When I sign in as "member"` / `… and ask to be remembered` | The sign-in form with an account of the registry; "Remember me" ticked or not |
| `When I sign in with the username "…" and the password "…"` | The sign-in form as typed; an empty field is sent empty |
| `Then the sign-in should be refused with "Incorrect username or password"` | The portal's message, and the sign-in form still there |
| `Then the field "Password" of the sign-in form should be marked as missing` | A required field the form refused itself, without asking the portal |
| `Then I should see the sign-in form` / `should not see` | The sign-in form |
| `Then I should be signed in as "member"` / `… with two factors` / `Then I should be signed in` / `should not be signed in` | What the portal knows of the session (its own state answer) |
| `Then the portal should greet "Uma User"` | The portal's greeting, by the account's display name |
| `Then the portal should say "…"` | A message of the portal (a part of its text) |
| `Then my session should be remembered` / `should not be remembered` | The life of the session cookie: weeks with "Remember me", the session's hour without |

### The second factor

| Step | What it does |
| --- | --- |
| `Then I should be asked for a one-time code` | The code boxes of the portal |
| `When I enter the one-time code of "user"` | The code of the account's key for now (RFC 6238), one the portal has not taken yet; fails when the portal refuses it |
| `When I enter the one-time code "000000"` | A code as written, for the refusals |
| `Then the one-time code should be refused with "…"` | The portal's message, and the code boxes still there |
| `Then I should be asked to register a device for the second factor` | An account without a second factor, on a page that needs one |
| `Given I am signed in as "user" with a one-time code` | Both factors, the session kept for the next scenarios |

### The protected app

| Step | What it does |
| --- | --- |
| `When I open the protected page "/secure/"` | A page of the app (a path of `launchUrl`) |
| `Then I should be sent to the sign-in portal` | The sign-in form of the portal, with the page of the app to go back to |
| `Then I should be on the protected page "/secure/"` | The browser back on the page of the app |
| `Then the page "/secure/" should be open to me` / `Then the page "/admin/" should be refused to me` | The app's first answer to the signed-in browser: 200, or 403 from the access rules |
| `Then the page "/secure/" should ask me for a second factor` | The page sends a password-only session back to the portal |
| `Then the page "/public/" should be open to every visitor` / `Then the page "/" should send visitors to the sign-in portal` | The answer to a new visitor with no session |

### Sign-out

| Step | What it does |
| --- | --- |
| `When I sign out` | The portal's "Logout", and the portal knows nobody afterwards |
| `When I follow the sign-out link "Sign out"` | The app's own link to the portal's sign-out, and the page it leads back to |
| `When I switch user` | The portal's "Switch User" |

### The reset password flow

| Step | What it does |
| --- | --- |
| `When I ask to reset the password of "recovery"` | The portal's "Reset password" form with the account's username |
| `Then a mail "Reset your password" should come to "recovery"` | A mail of this scenario in the mail catcher, to the address of an account (by its handle) |
| `When I open the reset link of the mail to "recovery"` / `When I open the same reset link again` | The link of the newest reset mail |
| `When I set the new password of "recovery"` | The account's own password from the registry, in both fields |
| `When I set the new password "…" repeated as "…"` | Both fields as written, for the refusals |
| `Then the new password should be refused with "…"` | The password policy's message, or "Passwords do not match" |
| `Then the password should be reset` | The portal's "Password has been reset" on its sign-in form |

The mails a scenario asked for are removed from the mail catcher at its end.

## Rules of a suite

- **Accounts are configuration.** The build makes them; a scenario never creates or deletes one.
- **A reset sets the account's own password again.** The reset scenarios use the account `recovery`, and the new
  password is the one of the users registry, so the next sign-in works.
- **A one-time code is typed once.** The portal refuses a code it took; the steps keep the time windows already used
  (in a file of the temporary folder) and type a code no run typed yet. A scenario that needs both factors again reuses
  the session kept by `Given I am signed in as "…" with a one-time code`.
- **Mail only goes to the mail catcher.** The accounts have `example.com` addresses.

## What the site does that a suite meets

- The portal is a single-page app: the sign-in form sends a request of its own, and the steps wait for its answer.
- The portal answers a wrong username and a wrong password with the same message.
- The code boxes take the digits in the first box and send the code by themselves when the last one is in.
- A session without "Remember me" still has a cookie with an end: the session's expiration (an hour here).
- The portal sends its mails a moment after the request: the steps wait for a mail that came after it.
- The new password form is turned on only once the portal checked the link; a used link is refused.
- The browser refuses an empty sign-in field itself (the fields are required), so the portal is never asked.

## Users and groups

| User | Groups | Second factor | What they can open |
| --- | --- | --- | --- |
| `administrator` | admins, users | one-time code | everything, the administration with both factors |
| `user` | users | one-time code | the home page with the password, the reports with both factors; not the administration |
| `member` | users | none | the home page; asked to register a device for the reports |
| `recovery` | users | none | the home page; the account of the reset password scenarios |

## The test site

The build script [`.github/scripts/build-ddev-site.sh`](.github/scripts/build-ddev-site.sh) makes the site in a DDEV
project of type `php` served by nginx, PHP 8.3, no database container, the web container capped at 1 GB:

1. the portal's own release binary (`authelia-v4.39.28-linux-amd64.tar.gz`), checked against the release's
   `checksums.sha256`, run as a daemon of the web container ([`site/ddev/config.authelia.yaml`](site/ddev/config.authelia.yaml)),
   beside Redis for its sessions (the Debian package of the web image, in memory only: in its own memory store the
   portal now and then lost a session it had just made);
2. its configuration ([`site/authelia/configuration.yml`](site/authelia/configuration.yml)): the file user backend,
   SQLite, one-time codes, the password policy, mail to the project's mail catcher, and the access rules: `/public/`
   for every visitor, `/secure/` with two factors, `/admin/` with two factors for the group admins only, the rest with
   the password;
3. nginx in front of the app ([`site/ddev/nginx-site.conf`](site/ddev/nginx-site.conf)): every request is checked by
   the portal first, and the app reads who is signed in from the headers the portal adds;
4. the app ([`site/app`](site/app)): Home, Reports, Administration and a public page, each showing who is signed in;
5. the accounts of [`site/accounts.txt`](site/accounts.txt), with password hashes made from a file only its owner
   reads, and their one-time codes set up with the portal's own command line.

The site files ship in the npm package too (`site/`): the Webship Workspace's builder takes them from there.

Settings: `PROJECT_NAME`, `SITE_DIR`, `AUTHELIA_VERSION`, `AUTHELIA_ARCHIVE`, `PHP_VERSION`, `ACCOUNT_PASSWORD`,
`MEMORY_LIMIT`, `START_LOCK`; `ACCOUNTS_ONLY=1` writes the accounts and their codes again, `COUNTS_ONLY=1` prints what
the site holds, `TIDY_ONLY=1` empties the mail catcher.

## Not covered

- WebAuthn and passkeys, mobile push (Duo), OpenID Connect clients, LDAP, the portal's settings pages (registering a
  device by mail), the regulation (a ban after failed attempts), other proxies than nginx, other languages than English.

## Licence

MIT, see [LICENSE](LICENSE).

---

Logo: [Simple Icons](https://simpleicons.org) 16.37.0, the Authelia icon (its source is the Authelia repository, Apache-2.0;
[branding guide](https://www.authelia.com/reference/guides/branding)), coloured #113155.
