#!/usr/bin/env bash
# Builds the site the suite runs against: the open-source sign-in portal at a pinned release (the release's own
# binary, run as a daemon of DDEV's web container), in front of a small protected app, in a DDEV project of type php
# (nginx-fpm, no database container):
#
#   https://<project>.ddev.site        the protected app (site/app): every request is checked by the portal first
#   https://auth.<project>.ddev.site   the sign-in portal
#   https://<project>.ddev.site:8026   the project's mail catcher (the portal's reset password mails)
#
# The portal uses the file user backend (.ddev/authelia/users.yml) and SQLite (.ddev/authelia/data/), keeps its sessions
# in Redis (a daemon of the same container), the access rules of site/authelia/configuration.yml, and one-time codes as
# the second factor. The accounts of site/accounts.txt are
# written by this script; two of them get a one-time code set up with a known key, the way an authenticator app does.
#
# Settings (environment variables, all optional):
#   PROJECT_NAME        the DDEV project name                        (default autheliasteps)
#   SITE_DIR            the project folder                           (default a new temporary folder)
#   AUTHELIA_VERSION    the release of the portal                    (default 4.39.28)
#   AUTHELIA_ARCHIVE    a release archive already downloaded (authelia-v<version>-linux-amd64.tar.gz), used instead
#                       of downloading it from the release page
#   PHP_VERSION         the PHP of the web container (the app)       (default 8.3)
#   ACCOUNT_PASSWORD    the password of the accounts below           (default the workspace's shared test password)
#   ACCOUNTS_ONLY       1: build nothing, write the accounts and their one-time codes of the site in SITE_DIR again
#   COUNTS_ONLY         1: build nothing, print what the site holds, to compare runs
#   TIDY_ONLY           1: build nothing, remove the mails a stopped run left in the mail catcher
#   MEMORY_LIMIT        the memory cap of the web container          (default 1g; "" for none)
#   START_LOCK          a lock file: `ddev start` runs under `flock -x` on it (machines with several builds at once)
#
# The accounts are configuration: this script makes them and cucumber.js names them; the features never create or
# delete one. Each signs in with its username.
#   administrator  Ada Admin      groups admins, users   a one-time code set up   may open the administration
#   user           Uma User       group users            a one-time code set up   may open the reports
#   member         Max Member     group users            the password only        no second factor yet
#   recovery       Rae Recovery   group users            the password only        the account of the reset password mails
#
# Only the open-source release is used: no paid service, no sign-in to any service.
set -euo pipefail

PROJECT_NAME="${PROJECT_NAME:-autheliasteps}"
AUTHELIA_VERSION="${AUTHELIA_VERSION:-4.39.28}"
PHP_VERSION="${PHP_VERSION:-8.3}"
MEMORY_LIMIT="${MEMORY_LIMIT-1g}"
REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SITE_DIR="${SITE_DIR:-$(mktemp -d)}"
DEFAULT_PASSWORD='dD.123123ddd'

# The accounts (site/accounts.txt): username|display name|email|groups|key of the one-time code (base32, empty for none).
ACCOUNTS=()
while IFS= read -r line; do
  case "$line" in ''|'#'*) continue ;; esac
  ACCOUNTS+=("$line")
done < "$REPO_DIR/site/accounts.txt"

mkdir -p "$SITE_DIR"
cd "$SITE_DIR"

portal() { ddev exec .ddev/authelia/bin/authelia "$@" --config .ddev/authelia/configuration.yml < /dev/null; }
mail_api() { curl -fsSk --max-time 30 "$@"; }

# The users file of the portal, with password hashes made from a file only its owner reads (never a command line).
write_users() {
  local password_file hash line username name email groups key group
  password_file="$(mktemp)"
  chmod 600 "$password_file"
  printf '%s\n' "${ACCOUNT_PASSWORD:-$DEFAULT_PASSWORD}" > "$password_file"
  {
    echo '# The accounts of the test site, written by the build script. The portal rewrites a password here when it is reset.'
    echo 'users:'
    for line in "${ACCOUNTS[@]}"; do
      IFS='|' read -r username name email groups key <<< "$line"
      hash="$(openssl passwd -6 -stdin < "$password_file")"
      echo "  ${username}:"
      echo "    disabled: false"
      echo "    displayname: '${name}'"
      echo "    password: '${hash}'"
      echo "    email: '${email}'"
      echo "    groups:"
      for group in ${groups//,/ }; do echo "      - '${group}'"; done
    done
  } > .ddev/authelia/users.yml.new
  rm -f "$password_file"
  mv .ddev/authelia/users.yml.new .ddev/authelia/users.yml
}

# The one-time codes of the accounts that have a key: set up again with that key (the portal's own CLI, SQLite).
write_codes() {
  local line username name email groups key
  for line in "${ACCOUNTS[@]}"; do
    IFS='|' read -r username name email groups key <<< "$line"
    portal storage user totp delete "$username" > /dev/null 2>&1 || true
    [ -z "$key" ] && continue
    portal storage user totp generate "$username" --secret "$key" --issuer "Webship test portal" > /dev/null
    echo "  ${username}: a one-time code is set up"
  done
}

wait_for_portal() {
  local i
  for i in $(seq 1 60); do
    if curl -fsSk --max-time 5 "${PORTAL_URL}/api/health" 2> /dev/null | grep -q OK; then return 0; fi
    sleep 2
  done
  echo "The portal did not answer at ${PORTAL_URL}/api/health." >&2
  (ddev exec 'tail -n 40 /var/log/supervisor/portal.log 2>/dev/null' < /dev/null || true) >&2
  return 1
}

# The accounts of the users file: the keys of its first level under "users:" (the portal writes the file again with
# its own indent when a password is reset).
account_names() {
  awk '/^users:/ { inside = 1; next } inside && /^[^ #]/ { inside = 0 }
       inside && match($0, /^ +[A-Za-z0-9_.@-]+:[ ]*$/) { n = $0; sub(/[^ ].*/, "", n); d = length(n);
         if (!indent) indent = d; if (d == indent) { k = $0; gsub(/[ :]/, "", k); print k } }' .ddev/authelia/users.yml
}

counts() {
  local line username name email groups key
  echo "accounts:"
  for line in "${ACCOUNTS[@]}"; do
    IFS='|' read -r username name email groups key <<< "$line"
    if account_names | grep -qx "$username"; then echo "  ${username} ${email} ${groups}"; else echo "  ${username} (not there)"; fi
  done
  echo "accounts in the users file: $(account_names | wc -l)"
  echo "one-time codes:"
  portal storage user totp export csv --file /dev/stdout 2> /dev/null | tail -n +2 | grep -v "^Successfully" | cut -d, -f2 | sort | sed 's/^/  /'
  echo "mails in the catcher: $(mail_api "${MAIL_URL}/api/v1/messages?limit=1" | python3 -c 'import json,sys; print(json.load(sys.stdin)["messages_count"])')"
}

if [ -f .ddev/config.yaml ]; then
  APP_URL="https://${PROJECT_NAME}.ddev.site"
  PORTAL_URL="https://auth.${PROJECT_NAME}.ddev.site"
  MAIL_URL="https://${PROJECT_NAME}.ddev.site:8026"
fi
if [ "${ACCOUNTS_ONLY:-}${COUNTS_ONLY:-}${TIDY_ONLY:-}" != "" ] && [ ! -f .ddev/config.yaml ]; then
  echo "SITE_DIR=${SITE_DIR} holds no site: give SITE_DIR the folder of the built site." >&2
  exit 1
fi
if [ "${ACCOUNTS_ONLY:-}" = "1" ]; then write_users; write_codes; exit 0; fi
if [ "${COUNTS_ONLY:-}" = "1" ]; then counts; exit 0; fi
if [ "${TIDY_ONLY:-}" = "1" ]; then mail_api -X DELETE "${MAIL_URL}/api/v1/messages" > /dev/null; echo "The mail catcher is empty."; exit 0; fi

# The protected app.
rm -rf app
cp -R "$REPO_DIR/site/app" app

# Node.js 24, the line of the Webship Workspace (the site itself needs none).
ddev config --project-type=php --docroot=app --project-name="$PROJECT_NAME" --php-version="$PHP_VERSION" \
  --nodejs-version=24 --webserver-type=nginx-fpm --omit-containers=db --additional-hostnames="auth.${PROJECT_NAME}" < /dev/null
APP_HOST="${PROJECT_NAME}.ddev.site"
PORTAL_HOST="auth.${PROJECT_NAME}.ddev.site"
APP_URL="https://${APP_HOST}"
PORTAL_URL="https://${PORTAL_HOST}"
MAIL_URL="https://${APP_HOST}:8026"

mkdir -p .ddev/nginx_full .ddev/authelia/secrets .ddev/authelia/data
sed -e "s#@APP_HOST@#${APP_HOST}#g" -e "s#@PORTAL_HOST@#${PORTAL_HOST}#g" "$REPO_DIR/site/ddev/nginx-site.conf" > .ddev/nginx_full/nginx-site.conf
cp "$REPO_DIR/site/ddev/config.authelia.yaml" .ddev/config.authelia.yaml
# The release's binary, checked against the checksum the release page publishes.
mkdir -p .ddev/authelia/bin
ARCHIVE="authelia-v${AUTHELIA_VERSION}-linux-amd64.tar.gz"
RELEASE="https://github.com/authelia/authelia/releases/download/v${AUTHELIA_VERSION}"
if [ -n "${AUTHELIA_ARCHIVE:-}" ]; then
  cp "$AUTHELIA_ARCHIVE" ".ddev/authelia/${ARCHIVE}"
else
  curl -4 -fsSL --retry 5 --retry-all-errors -o ".ddev/authelia/${ARCHIVE}" "${RELEASE}/${ARCHIVE}"
fi
curl -4 -fsSL --retry 5 --retry-all-errors -o .ddev/authelia/checksums.sha256 "${RELEASE}/checksums.sha256"
(cd .ddev/authelia && grep " ${ARCHIVE}\$" checksums.sha256 | sha256sum -c - > /dev/null) || { echo "The release archive does not match the release's checksum." >&2; exit 1; }
tar -xzf ".ddev/authelia/${ARCHIVE}" -C .ddev/authelia/bin
rm -f ".ddev/authelia/${ARCHIVE}" .ddev/authelia/checksums.sha256
rm -f .ddev/authelia/bin/*.service .ddev/authelia/bin/*.conf .ddev/authelia/bin/config.template.yml
sed -e "s#@PORTAL_URL@#${PORTAL_URL}#g" -e "s#@APP_URL@#${APP_URL}/#g" -e "s#@COOKIE_DOMAIN@#${APP_HOST}#g" \
  "$REPO_DIR/site/authelia/configuration.yml" > .ddev/authelia/configuration.yml
# The secrets of the portal: random, made here, read by the portal only.
for secret in jwt session storage; do
  [ -s ".ddev/authelia/secrets/${secret}" ] || (umask 077; openssl rand -hex 48 > ".ddev/authelia/secrets/${secret}")
done
chmod 700 .ddev/authelia/secrets
write_users
if [ -n "$MEMORY_LIMIT" ]; then
  cat > .ddev/docker-compose.memory.yaml <<YAML
# The memory cap of the web container of this project (the app, nginx, the mail catcher and the portal).
services:
  web:
    mem_limit: ${MEMORY_LIMIT}
YAML
fi

if [ -n "${START_LOCK:-}" ]; then
  flock -x "$START_LOCK" ddev start -y < /dev/null
else
  ddev start -y < /dev/null
fi
wait_for_portal
write_codes

if [ -n "${GITHUB_ENV:-}" ]; then
  echo "LAUNCH_URL=$APP_URL" >> "$GITHUB_ENV"
fi
echo "Built the portal ${AUTHELIA_VERSION} at ${PORTAL_URL}, protecting ${APP_URL} (mail: ${MAIL_URL})"
