#!/bin/sh
# 上線：把 dev 目前的提交做成正式版推到 main（GitHub Pages 自動部署）。
# 用法：sh tools/release.sh "這版改了什麼"
# 一定要先單獨跑 sh tools/check.sh 並看到「全部通過」，它會記下通過的提交；提交不同就不給上線。
set -e; cd "$(dirname "$0")/.."
test -n "$1" || { echo '請寫這版改了什麼'; exit 1; }
test -z "$(git status --porcelain)" || { echo '還有沒提交的修改'; exit 1; }
SRC=$(git rev-parse HEAD)
test "$(cat .git/tested 2>/dev/null)" = "$SRC" || { echo '這個提交還沒通過測試，請先單獨執行 sh tools/check.sh'; exit 1; }
T=$(mktemp -d); git fetch -q origin main; mkdir "$T/prev"; git archive origin/main | tar x -C "$T/prev"
CODE=$(node tools/build.mjs "$T/out" "$T/prev")
GIT_INDEX_FILE="$T/idx"; export GIT_INDEX_FILE; git --work-tree="$T/out" add -A -f .; TREE=$(git write-tree); unset GIT_INDEX_FILE
C=$(git commit-tree "$TREE" -p origin/main -p "$SRC" -m "上線：$1"); git push -q origin "$SRC:refs/heads/dev" "$C:refs/heads/main"
rm -rf "$T"; echo "已推送 $C，版本 $CODE"
