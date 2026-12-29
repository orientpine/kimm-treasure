#!/usr/bin/env bash
# Opens the contest with an empty board: every nickname and run so far moves to a dated backup, nothing is deleted.
# Undo: stop the service, move the files back from the printed folder, start it again.
set -euo pipefail
root="$HOME/.local/share/kimm-treasure"
if [ "${1:-}" != "--yes" ]; then
  echo "지금 기록을 모두 백업으로 옮기고 순위를 비웁니다. 하려면: bash deploy/reset.sh --yes"
  exit 2
fi
backup="$root/backup/$(date +%Y%m%d-%H%M%S)"
mkdir -p "$backup"
chmod 700 "$root/backup" "$backup"
[ -e "$root/data/game.sqlite" ] || { echo "비울 기록이 없습니다."; exit 1; }
trap 'systemctl --user start kimm-treasure.service' EXIT
systemctl --user stop kimm-treasure.service
mv "$root"/data/game.sqlite* "$backup/"
systemctl --user start kimm-treasure.service
for _ in $(seq 40); do curl -fsS -m 2 http://127.0.0.1:8830/kimm-treasure/health >/dev/null 2>&1 && break; sleep .25; done
curl -fsS -m 2 http://127.0.0.1:8830/kimm-treasure/health
echo
echo "비웠어요. 이전 기록: $backup"
