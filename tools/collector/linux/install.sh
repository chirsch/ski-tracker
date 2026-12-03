#!/usr/bin/env bash
# Sets up the Ski Tracker collector on a Debian 12 LXC (or any Debian/Ubuntu
# box with systemd). Run as root inside the container:
#
#   curl -fsSLO https://raw.githubusercontent.com/chirsch/ski-tracker/main/tools/collector/linux/install.sh
#   less install.sh        # read it first
#   bash install.sh
#
# Safe to re-run: it updates what's there and never overwrites
# /etc/ski-collector.env. It does NOT enable the hourly timer; that's the
# cutover step, done by hand (see README).
set -euo pipefail

REPO_URL="${REPO_URL:-https://github.com/chirsch/ski-tracker.git}"
REPO_BRANCH="${REPO_BRANCH:-main}"
APP_DIR=/opt/ski-tracker
COLLECTOR_DIR="$APP_DIR/tools/collector"
ENV_FILE=/etc/ski-collector.env
NODE_MAJOR="${NODE_MAJOR:-24}"

[ "$(id -u)" -eq 0 ] || { echo "Run as root." >&2; exit 1; }
say() { printf '\n==> %s\n' "$*"; }

say "System packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -y -q --no-install-recommends \
  ca-certificates curl git xz-utils xvfb xauth fonts-liberation fonts-noto-color-emoji

say "Node.js $NODE_MAJOR (official build, checksum verified)"
need_node=1
if command -v /usr/local/bin/node >/dev/null 2>&1; then
  have="$(/usr/local/bin/node -p 'process.versions.node.split(".")[0]')"
  [ "$have" = "$NODE_MAJOR" ] && need_node=0 && echo "node $(/usr/local/bin/node -v) already installed"
fi
if [ "$need_node" = 1 ]; then
  case "$(uname -m)" in
    x86_64) arch=x64 ;; aarch64) arch=arm64 ;; *) echo "unsupported arch $(uname -m)" >&2; exit 1 ;;
  esac
  base="https://nodejs.org/dist/latest-v${NODE_MAJOR}.x"
  tmp="$(mktemp -d)"
  curl -fsSL "$base/SHASUMS256.txt" -o "$tmp/SHASUMS256.txt"
  file="$(grep -oE "node-v[0-9.]+-linux-${arch}\.tar\.xz" "$tmp/SHASUMS256.txt" | head -1)"
  curl -fsSL "$base/$file" -o "$tmp/$file"
  (cd "$tmp" && grep " $file\$" SHASUMS256.txt | sha256sum -c -)
  tar -xJf "$tmp/$file" -C /usr/local --strip-components=1 --no-same-owner
  rm -rf "$tmp"
  echo "installed node $(/usr/local/bin/node -v)"
fi

say "User 'ski'"
id ski >/dev/null 2>&1 || useradd --system --create-home --home-dir /home/ski --shell /usr/sbin/nologin ski

say "Repository at $APP_DIR"
if [ -d "$APP_DIR/.git" ]; then
  runuser -u ski -- git -C "$APP_DIR" fetch -q origin "$REPO_BRANCH"
  runuser -u ski -- git -C "$APP_DIR" checkout -q "$REPO_BRANCH"
  runuser -u ski -- git -C "$APP_DIR" merge -q --ff-only "origin/$REPO_BRANCH"
else
  install -d -o ski -g ski "$APP_DIR"
  runuser -u ski -- git clone -q --branch "$REPO_BRANCH" "$REPO_URL" "$APP_DIR"
fi
echo "at $(runuser -u ski -- git -C "$APP_DIR" log --oneline -1)"

say "Collector dependencies and Chromium"
cd "$COLLECTOR_DIR"
runuser -u ski -- env HOME=/home/ski PATH="/usr/local/bin:$PATH" npm install --no-fund --no-audit --omit=dev
# System libraries Chromium needs (root), then the browser itself (as ski).
env PATH="/usr/local/bin:$PATH" ./node_modules/.bin/playwright install-deps chromium
runuser -u ski -- env HOME=/home/ski PATH="/usr/local/bin:$PATH" ./node_modules/.bin/playwright install chromium

say "Config file $ENV_FILE"
if [ -f "$ENV_FILE" ]; then
  echo "exists; left as is"
else
  install -m 600 -o root -g root linux/ski-collector.env.example "$ENV_FILE"
  echo "created from the example; fill in SKI_INGEST_URL and SKI_INGEST_SECRET"
fi
chmod 600 "$ENV_FILE"; chown root:root "$ENV_FILE"

say "systemd units"
install -m 644 linux/ski-collector.service /etc/systemd/system/ski-collector.service
install -m 644 linux/ski-collector.timer /etc/systemd/system/ski-collector.timer
systemctl daemon-reload

cat <<MSG

Done. Next:
  1. nano $ENV_FILE
     (ingest URL + secret, optional Uptime Kuma push URL)
  2. Test one mountain per site family, output in this terminal:
     bash $COLLECTOR_DIR/linux/run-once.sh gore whiteface belleayre stowe killington loon stratton
     Each line should end in ok/unchanged with 200, not "challenge".
  3. Cutover, after disabling the Windows task:
     systemctl enable --now ski-collector.timer
MSG
