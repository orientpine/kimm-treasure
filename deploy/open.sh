#!/usr/bin/env bash
# Opens the race to everyone at the public address, updates it, or puts the old page back.
#   bash deploy/open.sh --yes      open: installs the server, backs up, empties the trial records, adds the score path, publishes, closes the trial path
#   bash deploy/open.sh --update   while open: installs the server and publishes the page again; records stay, unless the driving or a course changed;
#                                  then it stops, and --update --empty-boards goes ahead: older runs stay in the file but leave the boards
#   bash deploy/open.sh --undo     back: publishes the page that was there before, reopens the trial path, closes the score path
#   bash deploy/open.sh --build    only builds dist-open
set -euo pipefail
cd "$(dirname "$0")/.."
root="$HOME/.local/share/kimm-kart-test"; mark="$root/opened"; page=https://github.com/orientpine/kimm-treasure.git
way() { tailscale funnel "$@" >/dev/null; }
# closing a path that is already closed is fine; one that stays open is not
shut() { way --https=443 --set-path="$1" off 2>/dev/null || true; local s; s="$(tailscale serve status --json)" || { echo "터널 상태를 읽지 못했어요."; exit 1; }; if grep -q "\"$1\"" <<<"$s"; then echo "$1 길이 닫히지 않았어요."; exit 1; fi; }
build() {
  rm -rf dist-open
  bun build ./kart.html --outdir dist-open --minify --define __LAB__=false --define "__HOME__=\"${KART_HOME:-https://ori0a83.taila51692.ts.net/kimm-kart}\"" >/dev/null
  bun tools/real_page.ts dist-open
  cp -r public/tex public/og-kart.jpg dist-open/
  if grep -qE 'has\("(auto|qa)"\)' dist-open/*.js; then echo "시험 기능이 남아 있어 멈춥니다."; exit 1; fi
}
case "${1:-}" in
--build) build; ls dist-open ;;
--update)
  [ -e "$mark" ] || { echo "아직 열지 않았어요."; exit 1; }
  if [ "$(bun -e 'import { RULES } from "./shared/tape"; console.log(RULES)')" != "$(cat "$root/rules")" ] && [ "${2:-}" != --empty-boards ]; then
    echo "달리는 규칙이나 코스가 바뀌어 지금 순위가 모두 비워집니다. 그래도 올리려면: bash deploy/open.sh --update --empty-boards"; exit 1
  fi
  # checks, tests and installs the server first, so that page and server share the same rules
  OPENING=1 bash deploy/kart-test.sh; build; bash deploy/page.sh dist-open; shut /kimm-kart-test; echo "새 판을 올렸어요." ;;
--yes)
  if [ -e "$mark" ]; then echo "이미 열려 있어요. 고친 판을 올리려면 --update, 되돌리려면 --undo"; exit 1; fi
  bash deploy/kart-test.sh; build
  b="$root/backup/open-$(date +%Y%m%d-%H%M%S)"; mkdir -p "$b"; chmod 700 "$root/backup" "$b"
  tailscale serve status --json > "$b/funnel.json"
  git ls-remote "$page" refs/heads/gh-pages | cut -f1 > "$b/page"; [ -s "$b/page" ]
  # from here on --undo works, wherever this stops
  echo "$b" > "$mark"
  trap 'systemctl --user start kimm-kart-test.service' EXIT
  systemctl --user stop kimm-kart-test.service
  if [ -e "$root/data/kart.sqlite" ]; then mv "$root"/data/kart.sqlite* "$b/"; fi; touch "$b/emptied"
  # opening again after --undo goes on with the contest records of before
  if [ -e "$root/contest/kart.sqlite" ]; then mv "$root"/contest/kart.sqlite* "$root/data/"; echo "지난번에 열었을 때의 기록을 이어 갑니다."; fi
  systemctl --user start kimm-kart-test.service
  way --bg --https=443 --set-path=/kimm-kart http://127.0.0.1:8841/kimm-kart
  for _ in $(seq 40); do curl -fsS -m 3 https://ori0a83.taila51692.ts.net/kimm-kart/health >/dev/null 2>&1 && break; sleep .5; done
  curl -fsS -m 3 https://ori0a83.taila51692.ts.net/kimm-kart/health; echo
  bash deploy/page.sh dist-open
  shut /kimm-kart-test
  echo "열었어요. 백업 $b"; echo "되돌리기: cd $PWD && bash deploy/open.sh --undo" ;;
--undo)
  [ -e "$mark" ] || { echo "열려 있지 않아요."; exit 1; }
  b="$(cat "$mark")"; sha="$(cat "$b/page")"
  way --bg --https=443 --set-path=/kimm-kart-test http://127.0.0.1:8841/kimm-kart-test
  rm -rf .pages; git clone -qb gh-pages "$page" .pages
  ( cd .pages; git config user.name orientpine; git config user.email 32758428+orientpine@users.noreply.github.com
    # the old page comes back as a new commit; history is never rewritten
    git rm -rq .; git checkout -q "$sha" -- .
    if git diff --cached --quiet; then echo "화면은 이미 옛것이에요."; else git commit -qm 'undo: previous page'; git push -q origin gh-pages; fi )
  shut /kimm-kart
  # contest records are set aside, so that trial runs do not mix with them
  trap 'systemctl --user start kimm-kart-test.service' EXIT
  systemctl --user stop kimm-kart-test.service
  mkdir -p "$root/contest"; chmod 700 "$root/contest"
  if [ -e "$b/emptied" ] && [ -e "$root/data/kart.sqlite" ]; then mv "$root"/data/kart.sqlite* "$root/contest/"; fi
  rm -f "$mark"; echo "되돌렸어요. 화면은 1~2분 안에 옛것으로 바뀝니다. 그동안의 경주 기록은 $root/contest 에 있고, 다시 --yes 하면 이어 갑니다." ;;
*) sed -n 2,7p "$0"; exit 2 ;;
esac
