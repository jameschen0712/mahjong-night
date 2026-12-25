#!/bin/sh
# 上線前檢查：單元測試＋正式版組建＋用正式版實際開啟的瀏覽器測試。全部通過才記下這個提交。
cd "$(dirname "$0")/.."; rm -f .git/tested
test -z "$(git status --porcelain)" || { echo '還有沒提交的修改'; exit 1; }
SRC=$(git rev-parse HEAD); D=$(mktemp -d); PORT=${PORT:-8390}
npm test > "$D/unit.log" 2>&1 || { grep -E '^not ok|^# ' "$D/unit.log"; echo '單元測試沒過'; exit 1; }
grep -E '^# (tests|pass|fail)' "$D/unit.log"
node tools/build.mjs "$D/site/mahjong-night" || exit 1
python3 -m http.server "$PORT" -d "$D/site" >/dev/null 2>&1 & S=$!; sleep 1; R=0
for t in tools/e2e/*.py; do case "$t" in */_*) continue;; esac
  if timeout 900 python3 "$t" "http://127.0.0.1:$PORT/mahjong-night/" > "$D/e2e.log" 2>&1; then echo "通過 $t"; else tail -30 "$D/e2e.log"; echo "沒過 $t"; R=1; fi; done
kill $S; rm -rf "$D"; test $R = 0 || exit 1
echo "$SRC" > .git/tested; echo "全部通過 $SRC"
