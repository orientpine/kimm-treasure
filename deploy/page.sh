#!/usr/bin/env bash
# Publishes dist/ as the whole public page. Phones may hold the previous index.html for ten minutes, so the bundles it names stay for one more release.
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf .pages
git clone -qb gh-pages --depth 1 https://github.com/orientpine/kimm-treasure.git .pages
cd .pages
git config user.name orientpine
git config user.email 32758428+orientpine@users.noreply.github.com
{ printf '.nojekyll\nCNAME\n'; grep -oE '(index|kart)-[a-z0-9]+\.(js|css)' index.html || true; } > .git/keep
# the treasure page also fetches its robot by name; nothing in the race page does
if grep -q 'index-[a-z0-9]*\.js' index.html; then echo robot.glb >> .git/keep; fi
git ls-files | { grep -vxFf .git/keep || true; } | xargs -r -d '\n' git rm -q --
cp -r "../${1:-dist}/." .
git add -A
if git diff --cached --quiet; then echo "이미 같은 판이 올라가 있습니다."; exit 0; fi
git commit -qm deploy
git push -q origin gh-pages
