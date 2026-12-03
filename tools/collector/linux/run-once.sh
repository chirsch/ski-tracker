#!/usr/bin/env bash
# One collector run right now, as the timer would run it (same user, env file
# and virtual screen), with output in this terminal. Run as root:
#   bash run-once.sh                      # all mountains
#   bash run-once.sh gore whiteface stowe # just these
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "Run as root." >&2; exit 1; }
cd /opt/ski-tracker/tools/collector
# Read the root-only env file here, then drop to the ski user with it.
set -a
# shellcheck disable=SC1091
. /etc/ski-collector.env
set +a
exec runuser -u ski -- env HOME=/home/ski \
  timeout 15m \
  /usr/bin/xvfb-run --auto-servernum "--server-args=-screen 0 1280x800x24 -nolisten tcp" \
  /usr/local/bin/node collect.ts "$@"
