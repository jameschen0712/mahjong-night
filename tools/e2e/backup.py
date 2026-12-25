"""備份：手機走分享選單、不能分享時下載、複製文字；清除後讀回來一樣。"""
import sys
from playwright.sync_api import sync_playwright
U = sys.argv[1]; fails = []
def ok(n, v, i=''): print(('PASS ' if v else 'FAIL ') + n, i); v or fails.append(n)
with sync_playwright() as p:
    b = p.chromium.launch()
    for share in (True, False):
        c = b.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True, accept_downloads=True); g = c.new_page(); er = []; g.on('pageerror', lambda e: er.append(str(e)))
        g.add_init_script("window.__got=null;" + ("navigator.canShare=()=>true;navigator.share=async o=>{if(!navigator.userActivation.isActive)throw new Error('no gesture');window.__got=await o.files[0].text();window.__name=o.files[0].name}" if share else "navigator.canShare=undefined;navigator.share=undefined"))
        g.goto(U); g.wait_for_function("window.__mj&&__mj.screen()==='title'")
        g.evaluate("__mj.go('table',{mode:'free',seats:['ming','grandma','meiling'],hands:{type:'hands',n:1}})"); g.wait_for_timeout(1500); g.evaluate("__mj.speed(4);__mj.autoplay(true)")
        g.wait_for_function("(JSON.parse(localStorage['tingpai-night-v1']||'{}').stats||{}).hands>=1", timeout=90000); g.wait_for_timeout(1500); g.evaluate("__mj.autoplay(false);__mj.go('settings')"); g.wait_for_timeout(900)
        xp = g.evaluate("JSON.parse(localStorage['tingpai-night-v1']).xp"); g.locator('[data-export]').tap(); g.wait_for_timeout(500)
        if share: g.locator('[data-give]').tap(); g.wait_for_timeout(700); text = g.evaluate('__got'); ok('分享選單拿到檔案', bool(text), g.evaluate('window.__name'))
        else:
            with g.expect_download() as d: g.locator('[data-give]').tap()
            text = open(d.value.path(), encoding='utf8').read(); ok('不能分享時下載', len(text) > 1000, d.value.suggested_filename)
        g.wait_for_timeout(500); g.locator('[data-clear]').tap(); g.wait_for_timeout(400); g.locator('.confirm [data-y]').tap(); g.wait_for_timeout(1500)
        ok('清除後歸零', g.evaluate("JSON.parse(localStorage['tingpai-night-v1']).xp") == 0); g.evaluate("__mj.go('settings')"); g.wait_for_timeout(900)
        g.set_input_files('[data-file]', files=[{'name': 'b.txt', 'mimeType': 'text/plain', 'buffer': text.encode()}]); g.wait_for_timeout(500); g.locator('.confirm [data-y]').tap(); g.wait_for_timeout(1500)
        ok('讀回來一樣', g.evaluate("JSON.parse(localStorage['tingpai-night-v1']).xp") == xp, xp); g.evaluate("__mj.go('log')"); g.wait_for_timeout(900); ok('牌譜也回來', g.locator('#screen').inner_text().count('局') > 0)
        ok('沒有錯誤', not er, er); c.close()
    b.close()
print('失敗', fails); sys.exit(bool(fails))
