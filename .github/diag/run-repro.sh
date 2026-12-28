#!/usr/bin/env bash
# Runs the release binary of the portal alone (memory or Redis sessions) and session-repro.js against it.
set -euo pipefail
STORE="$1"   # memory | redis
V=4.39.28
D="$RUNNER_TEMP/portal-$STORE"
rm -rf "$D"; mkdir -p "$D"; cd "$D"
if [ ! -x "$RUNNER_TEMP/bin/authelia" ]; then
  mkdir -p "$RUNNER_TEMP/bin"
  curl -4 -fsSL --retry 5 -o "$RUNNER_TEMP/a.tgz" "https://github.com/authelia/authelia/releases/download/v${V}/authelia-v${V}-linux-amd64.tar.gz"
  curl -4 -fsSL --retry 5 -o "$RUNNER_TEMP/sums" "https://github.com/authelia/authelia/releases/download/v${V}/checksums.sha256"
  (cd "$RUNNER_TEMP" && grep " authelia-v${V}-linux-amd64.tar.gz\$" sums | awk '{print $1"  a.tgz"}' | sha256sum -c -)
  tar -xzf "$RUNNER_TEMP/a.tgz" -C "$RUNNER_TEMP/bin"
  ls -la "$RUNNER_TEMP/bin"
fi
export REPRO_PASSWORD="Repro.Password.1"
HASH="$(printf '%s\n' "$REPRO_PASSWORD" | openssl passwd -6 -stdin)"
cat > users.yml <<YAML
users:
  member:
    disabled: false
    displayname: 'Max Member'
    password: '${HASH}'
    email: 'member@example.test'
    groups: ['users']
YAML
SESSION_STORE=""
if [ "$STORE" = redis ]; then SESSION_STORE=$'  redis:\n    host: 127.0.0.1\n    port: 6379'; fi
cat > configuration.yml <<YAML
server:
  address: 'tcp://127.0.0.1:9091'
log:
  level: 'info'
webauthn:
  disable: true
ntp:
  disable_startup_check: true
  disable_failure: true
authentication_backend:
  password_reset:
    disable: true
  file:
    path: '${D}/users.yml'
access_control:
  default_policy: 'one_factor'
session:
  secret: '$(openssl rand -hex 32)'
  cookies:
    - domain: 'example.test'
      authelia_url: 'https://auth.example.test'
${SESSION_STORE}
regulation:
  max_retries: 0
storage:
  encryption_key: '$(openssl rand -hex 32)'
  local:
    path: '${D}/db.sqlite3'
notifier:
  disable_startup_check: true
  filesystem:
    filename: '${D}/notification.txt'
identity_validation:
  reset_password:
    jwt_secret: '$(openssl rand -hex 32)'
YAML
"$RUNNER_TEMP/bin/authelia" --config configuration.yml > portal.log 2>&1 &
PID=$!
for i in $(seq 1 30); do curl -fsS http://127.0.0.1:9091/api/health > /dev/null 2>&1 && break; sleep 1; done
curl -fsS http://127.0.0.1:9091/api/health || { tail -30 portal.log; exit 1; }
echo
echo "== sessions in: $STORE"
REPRO_ROUNDS=300 REPRO_NOISE=8 node "$GITHUB_WORKSPACE/.github/diag/session-repro.js"
kill "$PID"; wait "$PID" 2>/dev/null || true
grep -c "level=error" portal.log || true
