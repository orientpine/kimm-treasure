#!/usr/bin/env bash
# Opens the race to everyone at the public address, or puts the old page back.
#   bash deploy/open.sh --yes     open: backs up, empties the trial records, adds the score path, publishes, closes the trial path
#   bash deploy/open.sh --undo    back: publishes the page that was there before, reopens the trial path, closes the score path
#   bash deploy/open.sh --build   only builds dist-open
set -euo pipefail
cd "$(dirname "$0")/.."
root="$HOME/.local/share/kimm-kart-test"; mark="$root/opened"; page=https://github.com/orientpine/kimm-treasure.git
way() { tailscale funnel "$@" >/dev/null 2>&1; }
build() {
  rm -rf dist-open
  bun build ./kart.html --outdir dist-open --minify --define __LAB__=false --define "__HOME__=\"${KART_HOME:-https://ori0a83.taila51692.ts.net/kimm-kart}\"" >/dev/null
  bun tools/real_page.ts dist-open
  cp -r public/tex public/og-kart.jpg dist-open/
  if grep -qE 'has\("(auto|qa)"\)' dist-open/*.js; then echo "시험 기능이 남아 있어 멈춥니다."; exit 1; fi
}
case "${1:-}" in
--build) build; ls dist-open ;;
--yes)
  bun run check; bun test tests; build
  b="$root/backup/open-$(date +%Y%m%d-%H%M%S)"; mkdir -p "$b"; chmod 700 "$root/backup" "$b"
  tailscale serve status --json > "$b/funnel.json"
  git ls-remote "$page" refs/heads/gh-pages | cut -f1 > "$b/page"
  systemctl --user stop kimm-kart-test.service
  mv "$root"/data/kart.sqlite* "$b/" 2>/dev/null || true
  systemctl --user start kimm-kart-test.service
  way --bg --https=443 --set-path=/kimm-kart http://127.0.0.1:8841/kimm-kart
  for _ in $(seq 40); do curl -fsS -m 3 https://ori0a83.taila51692.ts.net/kimm-kart/health >/dev/null 2>&1 && break; sleep .5; done
  curl -fsS -m 3 https://ori0a83.taila51692.ts.net/kimm-kart/health; echo
  echo "$b" > "$mark"
  bash deploy/page.sh dist-open
  way --https=443 --set-path=/kimm-kart-test off
  echo "열었어요. 백업 $b"; echo "되돌리기: cd $PWD && bash deploy/open.sh --undo" ;;
--undo)
  b="$(cat "$mark")"; sha="$(cat "$b/page")"
  way --bg --https=443 --set-path=/kimm-kart-test http://127.0.0.1:8841/kimm-kart-test
  rm -rf .pages; git clone -qb gh-pages "$page" .pages; cd .pages
  git config user.name orientpine; git config user.email 32758428+orientpine@users.noreply.github.com
  # the old page comes back as a new commit; history is never rewritten
  git rm -rq .; git checkout -q "$sha" -- .; git commit -qm 'undo: previous page'; git push -q origin gh-pages
  way --https=443 --set-path=/kimm-kart off
  rm -f "$mark"; echo "되돌렸어요. 화면은 1~2분 안에 옛것으로 바뀝니다. 그동안의 경주 기록은 $root/data 에 그대로 있습니다." ;;
*) sed -n 2,5p "$0"; exit 2 ;;
esac
