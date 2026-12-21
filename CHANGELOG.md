# Changelog

## 2.0.0 (2026-12-21)

- First release: step definitions for apps protected by an Authelia sign-in portal 4.39: the sign-in form and its
  refusals, "Remember me", who is signed in and with how many factors, the one-time code (TOTP) as the second factor,
  the protected app (sent to the portal and back, open, refused by the access rules, asking for a second factor),
  sign-out, and the reset password flow through the local mail catcher. Proven on release 4.39.28 with the file user
  backend and SQLite, in front of the small app of `site/`, on Node.js 24 and 26.
