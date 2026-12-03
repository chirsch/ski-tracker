#!/usr/bin/env bash
# One collector run right now, exactly as the timer would run it (same user,
# env file and virtual screen), with output in this terminal. Run as root:
#   bash run-once.sh                      # all mountains
#   bash run-once.sh gore whiteface stowe # just these
set -euo pipefail
exec systemd-run --quiet --wait --pipe --collect \
  --unit="ski-collector-manual-$$" \
  -p User=ski -p Group=ski \
  -p WorkingDirectory=/opt/ski-tracker/tools/collector \
  -p EnvironmentFile=/etc/ski-collector.env \
  -p RuntimeMaxSec=15min \
  /usr/bin/xvfb-run --auto-servernum "--server-args=-screen 0 1280x800x24 -nolisten tcp" \
  /usr/local/bin/node collect.ts "$@"
