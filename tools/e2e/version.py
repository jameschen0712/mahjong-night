"""版本碼：正式版開得起來；線上換新版後，牌局中不動，回標題自動換新；不會無限重整。"""
import sys, re, urllib.request
from playwright.sync_api import sync_playwright
U = sys.argv[1]; fails = []
def ok(n, v, i=''): print(('PASS ' if v else 'FAIL ') + n, i); v or fails.append(n)
html = urllib.request.urlopen(U).read().decode(); code = re.search(r'name="build" content="(\w+)"', html)[1]
with sync_playwright() as p:
    b = p.chromium.launch(); c = b.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True); g = c.new_page(); er = []; reqs = []; loads = []
    g.on('pageerror', lambda e: er.append(str(e))); g.on('request', lambda r: reqs.append(r.url)); g.on('load', lambda: loads.append(1))
    fake = {'on': False}
    def index(r): r.fulfill(body=html.replace(f'content="{code}"', 'content="aaaabbbbcccc"') if fake['on'] else html, content_type='text/html')
    c.route(re.compile(r'/mahjong-night/(\?.*)?$'), index)
    g.goto(U); g.wait_for_function("window.__mj && __mj.screen()==='title'"); ok('開得起來', True, code)
    g.evaluate("__mj.go('table',{mode:'free',seats:['ming','grandma','meiling'],hands:{type:'hands',n:1}})"); g.wait_for_timeout(4000)
    js = [u for u in reqs if u.endswith('.js') or u.endswith('.css')]; ok('程式都來自同一版（含背景計算）', js and all(f'/b/{code}/' in u for u in js), [u for u in js if f'/b/{code}/' not in u][:3]); ok('背景計算有載入', any('worker' in u for u in js))
    n = len(loads); fake['on'] = True; g.evaluate("__mj.lookNew(true)"); g.wait_for_timeout(1200)
    ok('牌局中不重整', len(loads) == n and g.evaluate("__mj.screen()") == 'table')
    g.evaluate("void __mj.go('career')"); g.wait_for_timeout(2500); ok('回地圖時換新，停在地圖', len(loads) == n + 1 and g.evaluate("__mj.screen()") == 'career', len(loads) - n)
    m = len(loads); g.evaluate("void __mj.go('title')"); g.wait_for_timeout(800); g.evaluate("__mj.lookNew(true)"); g.wait_for_timeout(1500); ok('不會無限重整', len(loads) == m, len(loads) - m)
    ok('沒有錯誤', not er, er); b.close()
print('失敗', fails); sys.exit(bool(fails))
