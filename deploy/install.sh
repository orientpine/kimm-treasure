#!/usr/bin/env bash
# Installs or updates the sandboxed score server as user services. Never touches the funnel.
set -euo pipefail
cd "$(dirname "$0")/.."
root="$HOME/.local/share/kimm-treasure"
units="$HOME/.config/systemd/user"
mkdir -p "$root/app" "$root/data" "$root/run" "$units"
chmod 700 "$root/data" "$root/run"
cp "$(readlink -f "$(command -v bun)")" "$root/bun.new"
mv "$root/bun.new" "$root/bun"
bun build server/main.ts --target=bun --outfile="$root/app/server.js"
install -m 644 deploy/kimm-treasure.service deploy/kimm-treasure-port.socket deploy/kimm-treasure-port.service "$units/"
systemctl --user daemon-reload
systemctl --user enable kimm-treasure-port.socket
systemctl --user stop kimm-treasure-port.service
systemctl --user restart kimm-treasure-port.socket
systemctl --user enable kimm-treasure.service
systemctl --user restart kimm-treasure.service
for _ in $(seq 40); do curl -fsS -m 2 http://127.0.0.1:8830/kimm-treasure/health 2>/dev/null && exit 0; sleep .25; done
systemctl --user status kimm-treasure.service --no-pager; exit 1
