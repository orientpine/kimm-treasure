#!/usr/bin/env bash
# Opens the race to everyone at the public address, updates it, or puts the old page back.
#   bash deploy/open.sh --yes      open: installs the server, backs up, empties the trial records, adds the score path, publishes; the trial address leads to the page from then on
#   bash deploy/open.sh --update   while open: installs the server and publishes the page again; records stay, unless the driving or a course changed;
#                                  then it stops, and --update --empty-boards goes ahead: older runs stay in the file but leave the boards
#   bash deploy/open.sh --undo     back, also after an opening that stopped halfway: publishes the page that was there before, brings the trial back, closes the score path
#   bash deploy/open.sh --build    only builds dist-open
set -euo pipefail
cd "$(dirname "$0")/.."
root="$HOME/.local/share/kimm-kart-test"; mark="$root/opened"; page=https://github.com/orientpine/kimm-treasure.git
way() { tailscale funnel "$@" >/dev/null; }
# closing a path that is already closed is fine; one that stays open is not
# in the contest the server sends whoever comes this way on to the page
trial() { way --bg --https=443 --set-path=/kimm-kart-test http://127.0.0.1:8841/kimm-kart-test; }
shut() { way --https=443 --set-path="$1" off 2>/dev/null || true; local s; s="$(tailscale serve status --json)" || { echo "터널 상태를 읽지 못했어요."; exit 1; }; if grep -q "\"$1\"" <<<"$s"; then echo "$1 길이 닫히지 않았어요."; exit 1; fi; }
build() {
  rm -rf dist-open
  bun build ./kart.html --outdir dist-open --minify --define __LAB__=false --define "__HOME__=\"${KART_HOME:-https://ori0a83.taila51692.ts.net/kimm-kart}\"" >/dev/null
  bun tools/real_page.ts dist-open
  cp -r public/tex public/og-kart.jpg dist-open/
  if grep -qE 'has\("(auto|qa)"\)' dist-open/*.js; then echo "시험 기능이 남아 있어 멈춥니다."; exit 1; fi
}
rules() { bun -e 'import { RULES } from "./shared/tape"; console.log(RULES)'; }
server() { systemctl --user "$1" kimm-kart-test.service; }
# The server reads data/. A file named contest in there says these are contest records, and holds the rules they were driven under.
# Whole folders change places, so wherever this stops, each set of records is still in exactly one of them.
contest_in() {
  if [ -e "$root/data/contest" ]; then return; fi
  if [ -d "$root/data" ]; then mv -T "$root/data" "$b/trial"; fi
  if [ -d "$root/contest" ]; then mv -T "$root/contest" "$root/data"; echo "지난번에 열었을 때의 기록을 이어 갑니다."
  else mkdir -m 700 "$b/fresh"; rules > "$b/fresh/contest"; mv -T "$b/fresh" "$root/data"; fi
}
trial_in() {
  if [ -e "$root/data/contest" ]; then mv -T "$root/data" "$root/contest"; fi
  if [ ! -d "$root/data" ]; then if [ -d "$b/trial" ]; then mv -T "$b/trial" "$root/data"; else mkdir -m 700 "$root/data"; fi; fi
}
emptied="달리는 규칙이나 코스가 바뀌어 지금까지의 대회 순위가 모두 비워집니다. 그래도 하려면 뒤에 --empty-boards 를 붙여 주세요."
b="$(cat "$mark" 2>/dev/null || true)"
case "${1:-}" in
--build) build; ls dist-open ;;
--update)
  [ -n "$b" ] || { echo "아직 열지 않았어요."; exit 1; }
  [ -e "$b/done" ] || { echo "열거나 되돌리다가 멈춘 상태예요. 먼저 bash deploy/open.sh --undo"; exit 1; }
  if [ "$(rules)" != "$(cat "$root/data/contest")" ] && [ "${2:-}" != --empty-boards ]; then echo "$emptied"; exit 1; fi
  # the page is ready before the server changes, so only publishing it can still fail in between
  build; OPENING=1 bash deploy/kart-test.sh; rules > "$root/data/contest"; bash deploy/page.sh dist-open; trial; echo "새 판을 올렸어요." ;;
--yes)
  if [ -n "$b" ]; then if [ -e "$b/done" ]; then echo "이미 열려 있어요. 고친 판을 올리려면 --update, 되돌리려면 --undo"; else echo "열거나 되돌리다가 멈춘 상태예요. 먼저 bash deploy/open.sh --undo"; fi; exit 1; fi
  if [ -d "$root/contest" ] && [ "$(rules)" != "$(cat "$root/contest/contest")" ] && [ "${2:-}" != --empty-boards ]; then echo "$emptied"; exit 1; fi
  bash deploy/kart-test.sh; build
  b="$root/backup/open-$(date +%Y%m%d-%H%M%S)"; mkdir -p "$b"; chmod 700 "$root/backup" "$b"
  tailscale serve status --json > "$b/funnel.json"
  git ls-remote "$page" refs/heads/gh-pages | cut -f1 > "$b/page"; [ -s "$b/page" ]
  # from here on --undo works, wherever this stops
  echo "$b" > "$mark"
  trap 'server start' EXIT
  server stop; contest_in; rules > "$root/data/contest"; server start
  way --bg --https=443 --set-path=/kimm-kart http://127.0.0.1:8841/kimm-kart
  for _ in $(seq 40); do curl -fsS -m 3 https://ori0a83.taila51692.ts.net/kimm-kart/health >/dev/null 2>&1 && break; sleep .5; done
  curl -fsS -m 3 https://ori0a83.taila51692.ts.net/kimm-kart/health; echo
  bash deploy/page.sh dist-open
  trial
  touch "$b/done"
  echo "열었어요. 백업 $b"; echo "되돌리기: cd $PWD && bash deploy/open.sh --undo" ;;
--undo)
  [ -n "$b" ] || { echo "열려 있지 않아요."; exit 1; }
  sha="$(cat "$b/page")"; rm -f "$b/done"
  trial
  rm -rf .pages; git clone -qb gh-pages "$page" .pages
  ( cd .pages; git config user.name orientpine; git config user.email 32758428+orientpine@users.noreply.github.com
    # the old page comes back as a new commit; history is never rewritten
    # phones may hold the race page for ten more minutes, so the bundles it names stay
    held="$(grep -oE 'kart-[a-z0-9]+\.(js|css)' index.html | sort -u || true)"
    git rm -rq .; git checkout -q "$sha" -- .; if [ -n "$held" ]; then git checkout -q HEAD -- $held; fi
    if git diff --cached --quiet; then echo "화면은 이미 옛것이에요."; else git commit -qm 'undo: previous page'; git push -q origin gh-pages; fi )
  shut /kimm-kart
  trap 'server start' EXIT
  # contest records are set aside, so that trial runs do not mix with them
  server stop; trial_in; server start
  rm -f "$mark"; echo "되돌렸어요. 화면은 1~2분 안에 옛것으로 바뀝니다. 대회 기록은 $root/contest 에 있고, 다시 --yes 하면 이어 갑니다." ;;
*) sed -n 2,7p "$0"; exit 2 ;;
esac
