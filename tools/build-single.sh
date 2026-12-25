#!/bin/sh
# 產生單一檔案離線版 dist/聽牌夜.html（雙擊就能開；不能登入，所以不包 Firebase）
set -e; cd "$(dirname "$0")/.."; mkdir -p dist
npx --yes esbuild js/main.js --bundle --format=iife --minify --charset=utf8 --define:import.meta.url='""' --external:*/cloud-backend.js --outfile=dist/app.js --log-level=error
python3 - <<'P'
import re
t=open('index.html').read();j=open('dist/app.js').read().replace('</script','<\\/script')
t=re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>'+open(m[1]).read()+'</style>',t)
t=re.sub(r'<link rel="(manifest|apple-touch-icon)"[^>]*>\n','',t)   # 單檔版沒有旁邊的檔案
t=re.sub(r'<script>\n// 程式沒抓到.*?</script>\n<script type="module" src="js/main.js"[^>]*></script>',lambda m:'<script>'+j+'</script>',t,flags=re.S)
open('dist/聽牌夜.html','w').write(t);print(len(t.encode()))
P
rm dist/app.js
