# 產生主畫面圖示：用遊戲的 SVG 牌面排圖，Chromium 截圖成 PNG。用法：python3 tools/build-icons.py（需要 playwright）
import functools, http.server, os, threading
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory=ROOT)); threading.Thread(target=srv.serve_forever, daemon=True).start()
HTML = '''<style>*{margin:0;box-sizing:border-box}body{width:512px;height:512px;overflow:hidden;background:transparent}
.i{position:relative;width:512px;height:512px;overflow:hidden;border-radius:%(r)dpx;background:radial-gradient(circle at 50%% 34%%,#ffcf7a 0,#c9702c 24%%,#4b2a55 58%%,#1c1f3d 100%%)}
.c{position:absolute;left:-40px;right:-40px;top:352px;height:260px;border-radius:50%% 50%% 0 0/26%% 26%% 0 0;background:#1c6b57;border-top:12px solid #1a1420;box-shadow:inset 0 12px 0 #2c927a}
.g{position:absolute;inset:0;transform:scale(%(k)s)}.t{position:absolute;filter:drop-shadow(0 12px 0 rgba(26,20,32,.55))}.t svg{display:block;width:100%%;height:auto}</style>
<div class="i"><div class="c"></div><div class="g"><div class="t" style="width:186px;left:34px;top:150px;rotate:-14deg" id="a"></div><div class="t" style="width:186px;left:292px;top:150px;rotate:14deg" id="b"></div><div class="t" style="width:252px;left:130px;top:82px" id="m"></div></div></div>'''
JS = '''async()=>{const T=await import('/js/art/tiles-art.js');T.mountSprite();m.innerHTML=T.tileFace(31);a.innerHTML=T.tileFace(0);b.innerHTML=T.tileFace(9)}'''
with sync_playwright() as p:
    b = p.chromium.launch()
    for name, size, r, k in [('icon-192', 192, 104, 1), ('icon-512', 512, 104, 1), ('icon-maskable-512', 512, 0, .8), ('apple-touch-icon', 180, 0, .94)]:
        pg = b.new_page(viewport={'width': 512, 'height': 512}, device_scale_factor=size / 512)
        pg.goto(f'http://127.0.0.1:{srv.server_port}/docs/'); pg.set_content(HTML % {'r': r, 'k': k}); pg.evaluate(JS); pg.wait_for_timeout(200)
        pg.screenshot(path=f'{ROOT}/icons/{name}.png', omit_background=True); pg.close()
    b.close()
