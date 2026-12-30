#!/usr/bin/env bash
# Puts the trial race in its own folder and its own sandboxed service. Touches neither the treasure game nor the funnel.
set -euo pipefail
cd "$(dirname "$0")/.."
# another trial beside the first: KART_TRIAL_NAME and KART_TRIAL_PORT (deploy/duel-test.sh)
name="${KART_TRIAL_NAME:-kimm-kart-test}"; port="${KART_TRIAL_PORT:-8841}"; root="$HOME/.local/share/$name"; units="$HOME/.config/systemd/user"
# once open, the public page talks to this same server
if [ -e "$root/opened" ] && [ -z "${OPENING:-}" ]; then echo "정식으로 열려 있어요. 고친 판은 bash deploy/open.sh --update 로 올려 주세요."; exit 1; fi
mkdir -p "$root"/{app,data,run,dist} "$units"; chmod 700 "$root/data" "$root/run"
bun run check; bun test tests
rm -rf dist-kart; bun build ./kart.html --outdir dist-kart --minify --define __LAB__=true --define '__HOME__=""'; cp -r public/tex public/og-kart.jpg dist-kart/
cp "$(readlink -f "$(command -v bun)")" "$root/bun.new"; mv "$root/bun.new" "$root/bun"
bun build server/kart.ts --target=bun --outfile="$root/app/kart.js"
bun -e 'import { RULES } from "./shared/tape"; console.log(RULES)' > "$root/rules"
rm -rf "$root/dist.new"; cp -r dist-kart "$root/dist.new"; rm -rf "$root/dist"; mv "$root/dist.new" "$root/dist"
for u in .service -port.socket -port.service; do sed "s/kimm-kart-test/$name/g; s/8841/$port/g; s#--setenv DIST_DIR#--setenv TRIAL /$name --setenv DIST_DIR#" "deploy/kimm-kart-test$u" > "$units/$name$u"; done
systemctl --user daemon-reload
systemctl --user enable "$name-port.socket" "$name.service"
systemctl --user stop "$name-port.service"
systemctl --user restart "$name-port.socket" "$name.service"
for _ in $(seq 40); do curl -fsS -m 2 "http://127.0.0.1:$port/$name/health" 2>/dev/null && exit 0; sleep .25; done
systemctl --user status "$name.service" --no-pager; exit 1
