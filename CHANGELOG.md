# Changelog

## 2.0.2 (2026-12-28)

- When the portal refuses a new password, the failure says what the portal answered, and the hint of the refusal step
  says where each message comes from (#7).
- The test site keeps the portal's sessions in Redis: in its own memory store the portal now and then lost a session it
  had just made, so a sign-in or a reset failed at random (#9).
- Requires webship-js ^2.0.25.

## 2.0.1 (2026-12-21)

- The steps use the step-pack helpers of webship-js 2.0.22 instead of the pack's own copies: `clickLocator` for every
  press, `resolveUser` for the accounts (WEBSHIP_USER_<HANDLE>_USERNAME and _PASSWORD now work too), and `waitBudget` when `portal.wait` or `portal.mailWait` is not set (#5).
- Requires webship-js ^2.0.22.

## 2.0.0 (2026-12-21)

- First release: step definitions for apps protected by an Authelia sign-in portal 4.39: the sign-in form and its
  refusals, "Remember me", who is signed in and with how many factors, the one-time code (TOTP) as the second factor,
  the protected app (sent to the portal and back, open, refused by the access rules, asking for a second factor),
  sign-out, and the reset password flow through the local mail catcher. Proven on release 4.39.28 with the file user
  backend and SQLite, in front of the small app of `site/`, on Node.js 24 and 26.
