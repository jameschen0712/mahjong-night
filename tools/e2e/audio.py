"""切出去再回來的聲音測試（真 AudioContext、整個遊戲、一般速度）。用法：python3 tools/e2e/audio.py <網址>
模擬 iPhone 的特性：切出去過的、或在 pointerdown 裡建的 AudioContext 狀態照樣是 running，但聽不到（level 回 0）。"""
import sys
from playwright.sync_api import sync_playwright
U = sys.argv[1]; fails = []
def ok(n, v, i=''): print(('PASS ' if v else 'FAIL ') + n, i, flush=True); v or fails.append(n)
IP = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
AN = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36'
INIT = """{const A=AudioContext,ios=/iPhone/.test(navigator.userAgent);window.__c=[];window.__by=[];
window.AudioContext=class extends A{constructor(...a){super(...a);__c.push(this);__by.push(window.event?.type||'');if(ios&&window.event?.type==='pointerdown')this.zombie=1}
 get currentTime(){return window.__noClock||this.stuck?0:super.currentTime}}
const cn=AudioNode.prototype.connect;AudioNode.prototype.connect=function(d,...r){if(d instanceof AudioDestinationNode&&d.context.__an===undefined&&d.context instanceof A){const n=d.context.__an=d.context.createAnalyser();n.fftSize=2048}
 if(d instanceof AudioDestinationNode&&d.context.__an)cn.call(this,d.context.__an);return cn.call(this,d,...r)};
window.__vis=v=>{for(const k of['hidden'])Object.defineProperty(document,k,{value:v,configurable:true});Object.defineProperty(document,'visibilityState',{value:v?'hidden':'visible',configurable:true});if(v&&ios)__c.forEach(c=>c.zombie=1);document.dispatchEvent(new Event('visibilitychange'))};
window.__level=async ms=>{let m=0,b=new Float32Array(2048);const e=performance.now()+ms;while(performance.now()<e){const c=__c.at(-1);if(c&&!c.zombie&&c.state==='running'&&!window.__noClock&&!c.stuck){c.__an.getFloatTimeDomainData(b);for(const x of b)m=Math.max(m,Math.abs(x))}await new Promise(r=>setTimeout(r,25))}return +m.toFixed(4)}}"""

def run(b, name, ua):
    ios = name == 'iPhone'; T = lambda s: f'{name} {s}'
    c = b.new_context(viewport={'width': 390, 'height': 660 if ios else 844}, has_touch=True, is_mobile=True, user_agent=ua); g = c.new_page(); er = []; g.on('pageerror', lambda e: er.append(str(e))); g.add_init_script(INIT); w = g.wait_for_timeout
    def load():
        g.wait_for_function("window.__mj&&__mj.screen()"); g.evaluate("async()=>{window.A=await import(new URL('audio.js',document.querySelector('script[type=module][src]').src).href)}")
    D = lambda: g.evaluate("({...A._stats(),n:__c.length})"); tip = lambda: g.locator('.snd-tip').count(); level = lambda ms=1500: g.evaluate("ms=>__level(ms)", ms); vis = lambda v: g.evaluate("v=>__vis(v)", v)
    corner = lambda: g.touchscreen.tap(3, 300)
    def leave(ms=1500): vis(True); w(ms); vis(False); w(400)
    def back():   # 回來後恢復：iPhone 點一下，Android 不用點
        if ios: corner()
        w(1500)
    def ask():   # 等到輪自己打牌；中途問吃碰就按「過」
        for _ in range(150):
            q = g.evaluate("(()=>{const s=__mj.state();return s?.over?'over':s?.ask==null?'':s.s.phase})()")
            if q == 'turn': return w(400)
            if q == 'claim' and g.locator('.acts .no').count(): g.locator('.acts .no').first.tap()
            w(400)
        raise Exception('等不到輪自己打牌：' + str(q))
    hand = lambda i: g.evaluate("i=>{const r=[...document.querySelectorAll('.ht')].at(i).getBoundingClientRect();return[r.x+r.width/2,r.y+r.height/2]}", i)

    # ── 標題 ──
    g.goto(U); load(); w(800); ok(T('沒碰之前不開聲音'), D()['n'] == 0)
    g.evaluate("document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerType:'touch'}))"); w(100); ok(T('按下瞬間不建立'), D()['n'] == 0)
    corner(); w(2500); ok(T('第一次點擊有音樂'), level() > .01, D()); ok(T('只建一個，而且在放開手指時建'), g.evaluate("__by") in (['touchend'], ['click']), g.evaluate("__by"))
    w(3500); s0 = D(); vis(True); w(300); s1 = D(); w(1500); s2 = D(); ok(T('背景：聲音停、計時器停、不再排音'), s1['state'] == s2['state'] == 'suspended' and not s2['timer'] and s1['step'] == s2['step'], (s1['step'], s2['step'])); vis(False); w(400)
    if ios:
        ok(T('回來顯示提示'), tip() == 1); g.evaluate("document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerType:'touch'}))"); w(150); ok(T('按下瞬間不重建'), D()['n'] == 1)
        corner(); w(1500); ok(T('放開後重建一次、提示收掉'), D()['n'] == 2 and tip() == 0, (D()['n'], tip()))
    else: w(1200); ok(T('不用點就恢復、沒有提示、沒有重建'), tip() == 0 and D()['n'] == 1)
    ok(T('回來後有音樂'), level() > .01); d = D(); ok(T('同一首、從原本小節接著放'), d['song'] == 'title' and s0['step'] - 16 <= d['step'] <= s0['step'] + 60, (s0['step'], d['step']))

    # ── 牌局中（一般速度） ──
    g.evaluate("__mj.go('table',{mode:'free',seats:['ming','grandma','meiling'],hands:{type:'hands',n:1}})"); w(6000); ask()
    ok(T('牌局有配樂'), D()['song'] == 'yard' and level() > .01, D()['song'])
    leave()
    if ios:
        ok(T('牌局中顯示提示'), tip() == 1)
        ok(T('提示不擋觸控、沒壓到按鈕與手牌'), g.evaluate("""()=>{const t=document.querySelector('.snd-tip'),r=t.getBoundingClientRect(),h=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return !t.contains(h)&&![...document.querySelectorAll('button,.ht,.rv .t:not(.gone)')].some(b=>{const q=b.getBoundingClientRect();return q.width&&q.right>r.left+1&&q.left<r.right-1&&q.bottom>r.top+1&&q.top<r.bottom-1})}"""))
    n0 = D()['n']; ask(); g.evaluate("A.setVolumes({music:0})"); left = g.evaluate("__mj.state().s.log.length"); x, y = hand(0)
    g.touchscreen.tap(x, y); w(700); x, y = hand(0) if not g.locator('.ht.sel').count() else g.evaluate("(()=>{const r=document.querySelector('.ht.sel').getBoundingClientRect();return[r.x+r.width/2,r.y+r.height/2]})()")
    g.evaluate("window.__l=__level(1500);0"); g.touchscreen.tap(x, y); lv = g.evaluate("__l"); ok(T('回來後第一下就能選牌，再點打得出去'), g.evaluate("__mj.state().s.log.length") > left); ok(T('打牌音效正常（只留音效）'), lv > .02 and D()['n'] == n0 + ios, (lv, D()['n'] - n0))
    g.evaluate("A.setVolumes({music:.6})"); w(1500); ok(T('音樂音量調回來繼續'), level() > .01)
    # 快速切換：完全不停、以及間隔 60 毫秒
    for _ in range(5): vis(True); vis(False)
    back(); ok(T('快速切換 5 次（連續）'), level() > .01 and D()['state'] == 'running' and tip() == 0, D())
    for _ in range(5): vis(True); w(60); vis(False); w(60)
    back(); ok(T('快速切換 5 次（間隔 0.06 秒）'), level() > .01 and tip() == 0, D())
    vis(True); vis(False); vis(True); w(1200); ok(T('快速切換後停在背景，仍然安靜'), D()['state'] == 'suspended' and not D()['timer']); vis(False); w(300); back()
    # 一般速度連續打，中途切出去三次
    g.evaluate("__mj.autoplay(true)"); good = []
    for _ in range(3):
        w(5000); leave(900); back(); good.append(level(2500) > .01 and D()['state'] == 'running')
    ok(T('自動打牌中切出去三次都有聲音'), all(good), good); g.evaluate("__mj.autoplay(false)")
    # 重新整理續玩
    over = g.evaluate("__mj.state().over"); g.reload(); load(); w(2500); ok(T('重新整理後還沒點之前不開聲音'), D()['n'] == 0 and tip() == 0); corner(); w(2500); ok(T('重新整理後第一次點擊就有聲音'), level() > .01 and D()['song'] == ('title' if over and g.evaluate("__mj.screen()") == 'title' else 'yard'), D())

    # ── 系統造成的狀況 ──
    g.evaluate("dispatchEvent(new Event('pagehide'));dispatchEvent(new Event('pageshow'))"); w(500); back(); ok(T('pagehide／pageshow'), level() > .01 and tip() == 0)
    n = D()['n']; g.evaluate("__c.at(-1).stuck=1"); w(5200); corner(); w(1300); ok(T('假的 running（時鐘不走）抓得到'), D()['stale'] == 'dead' and tip() == 1, D()); corner(); w(1500); ok(T('假的 running 點一下恢復'), D()['n'] == n + 1 and level() > .01)
    g.evaluate("__c.at(-1).close()"); w(400); ok(T('被系統關掉會提示'), tip() == 1); corner(); w(1500); ok(T('被系統關掉也能恢復'), level() > .01 and tip() == 0)
    g.evaluate("(()=>{const c=__c.at(-1);c.zombie=1;Object.defineProperty(c,'state',{get:()=>'interrupted',configurable:true});c.suspend().then(()=>c.onstatechange?.())})()"); w(1300)
    if ios: ok(T('來電（interrupted）會提示'), tip() == 1)
    corner(); w(1500)
    if not ios: corner(); w(1500)
    ok(T('來電後點一下恢復'), D()['state'] == 'running' and tip() == 0, D())
    if ios: ok(T('來電後真的有聲音'), level() > .01)
    # 完全起不來的環境（某些內建瀏覽器）：不會每點一下就重建一次
    g.evaluate("window.__noClock=1"); w(5200); n = D()['n']
    for _ in range(9): corner(); w(1100)
    ok(T('永遠沒聲音時會退避、提示收掉'), D()['n'] - n <= 3 and tip() == 0, D()['n'] - n); g.evaluate("window.__noClock=0"); leave(400); corner(); w(1500); ok(T('退避後切出去再回來會重新試'), level() > .01 and tip() == 0)
    ms = g.evaluate("(()=>{__vis(true);__vis(false);const t=performance.now();document.dispatchEvent(new Event('touchend'));return performance.now()-t})()"); w(1500); ok(T('重建不卡') if ios else T('手勢處理很快'), ms < 60 and level() > .01, f'{ms:.1f}ms')

    # ── 靜音 ──
    g.evaluate("__mj.go('title')"); w(1500); mute = g.locator('[data-mute]'); mute.tap(); w(600); ok(T('全部靜音：引擎睡著、計時器停'), D()['state'] == 'suspended' and not D()['timer'], D()['state'])
    leave(500); ok(T('靜音時不提示'), tip() == 0); mute.tap(); w(1800); ok(T('按開聲音那一下就有聲音'), level() > .01 and tip() == 0, D())
    g.evaluate("A.setVolumes({music:0})"); w(1500); a = D(); w(800); ok(T('音樂 0：配樂計時器停、音效還在'), not a['timer'] and D()['step'] == a['step'] and g.evaluate("(()=>{const p=__level(600);A.sfx('discard');return p})()") > .02)
    g.evaluate("A.setVolumes({music:.6,sfx:0})"); w(1500); g.evaluate("A.sfx('discard')"); w(60); ok(T('音效 0：只有音樂'), D()['sfx'] == 0 and level() > .01)
    if ios: ok(T('所有建立都在 touchend／click'), set(g.evaluate("__by")) <= {'touchend', 'click'}, g.evaluate("__by"))
    ok(T('沒有錯誤'), not er, er); c.close()

with sync_playwright() as p:
    b = p.chromium.launch(args=['--autoplay-policy=user-gesture-required'])
    for name, ua in (('iPhone', IP), ('Android', AN)):
        try: run(b, name, ua)
        except Exception as e: ok(f'{name} 中途停住', False, str(e)[:600])
    b.close()
print('失敗', fails); sys.exit(bool(fails))
