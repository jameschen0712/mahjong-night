"""手機操作：縮放與長按、各尺寸版面、提示不擋牌、轉向、背景暫停、省電、一般速度打完一場、重新整理續玩、重打、教學。
用法：python3 tools/e2e/touch.py <網址> [截圖資料夾]"""
import sys, os, time
from playwright.sync_api import sync_playwright
U = sys.argv[1]; SHOT = sys.argv[2] if len(sys.argv) > 2 else None; fails = []
def ok(n, v, i=''): print(('PASS ' if v else 'FAIL ') + n, '' if v and not isinstance(i, str) else i, flush=True); v or fails.append(n)
SIZES = [(390, 660), (375, 553), (360, 640), (390, 844), (844, 390), (667, 320)]
MOD = "p=>import(new URL(p,document.querySelector('script[type=module][src]').src).href)"   # 正式版的程式在 b/<碼>/ 底下
# 每個看得到的點：往上找到捲動區為止，要有人擋掉「點兩下放大」；不可選字；輸入框字要夠大
ZOOM = """()=>{const bad=new Set(),W=innerWidth,H=innerHeight;for(let x=6;x<W;x+=22)for(let y=6;y<H;y+=22){const e=document.elementFromPoint(x,y);if(!e)continue;let a='auto';for(let n=e;n;n=n.parentElement){const c=getComputedStyle(n);if(c.display!=='inline'&&c.touchAction!=='auto'){a=c.touchAction;break}}
 if(a==='auto')bad.add('zoom '+e.tagName+'.'+(e.className.baseVal??e.className));if(!e.closest('input,textarea,.copy')&&getComputedStyle(e).userSelect!=='none')bad.add('select '+e.tagName+'.'+(e.className.baseVal??e.className))}
 for(const i of document.querySelectorAll('input:not([type=range]):not([type=checkbox]),textarea'))if(parseFloat(getComputedStyle(i).fontSize)<16||getComputedStyle(i).userSelect==='none')bad.add('input');return [...bad].slice(0,5)}"""
OVER = """()=>{const W=innerWidth,o=[];if(document.scrollingElement.scrollWidth>W)o.push('整頁超寬');for(const e of document.querySelectorAll('#screen button,#screen h1,#screen h2,#screen p,#screen .card,#sheets button,#sheets p')){if(e.closest('[hidden],.bg'))continue;const r=e.getBoundingClientRect();if(r.width&&(r.left<-1||r.right>W+1))o.push((e.className||e.tagName)+' '+Math.round(r.left)+'~'+Math.round(r.right))}
 for(const e of document.querySelectorAll('#screen,.sheet-body,.over-in,.over-l,.over-r'))if(e.clientWidth&&e.scrollWidth>e.clientWidth+1)o.push('可橫捲 '+e.className);const s=document.querySelector('#screen'),t=s.querySelector('.tb');if(t){const H=innerHeight;for(const e of t.querySelectorAll('.hand .ht,.acts .btn,.tb-tools button')){const r=e.getBoundingClientRect();if(r.width&&(r.bottom>H+1||r.top<-1))o.push('出界 '+e.className)}}return o.slice(0,5)}"""
# 浮出來的提示和「手牌、吃碰胡按鈕、結算」有沒有疊到
HIT = """()=>{const vis=e=>{const c=getComputedStyle(e);return !e.closest('[hidden]')&&c.visibility!=='hidden'&&+c.opacity>.05},R=e=>e.getBoundingClientRect(),o=[];const tips=[...document.querySelectorAll('#toast.on,.fx-speech,.snd-tip,[data-sound-tip]')].filter(vis);const over=document.querySelector('[data-over]:not([hidden])'),keep=[...document.querySelectorAll(over?'.over .rtop h2,.over .rtop>p,.over .pay,.over .sum h2,.over-foot .btn':'.hand .ht .t,.acts .btn')].filter(vis);
 for(const t of tips)for(const k of keep){const a=R(t),b=R(k),w=Math.min(a.right,b.right)-Math.max(a.left,b.left),h=Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top);if(w>3&&h>3)o.push((t.id||t.className)+'×'+k.className+' '+Math.round(w)+'x'+Math.round(h)+' '+t.textContent.slice(0,12))}return o}"""
HIDE = "h=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>h});Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>h?'hidden':'visible'});document.dispatchEvent(new Event('visibilitychange'))}"
MYTURN = "()=>__mj.state()?.ask!=null&&__mj.state().s.phase==='turn'"
FREE = "{mode:'free',seats:['ming','grandma','meiling'],hands:{type:'hands',n:%d},seed:%d}"
with sync_playwright() as p:
    b = p.chromium.launch(); er = []
    def page(w=390, h=844, state=None):
        c = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2, has_touch=True, is_mobile=True, storage_state=state); g = c.new_page()
        g.on('pageerror', lambda e: er.append(str(e))); g.goto(U); g.wait_for_function("window.__mj&&__mj.screen()==='title'"); return c, g
    def go(g, n, a='{}'): g.evaluate(f"__mj.go('{n}',{a})"); g.wait_for_function(f"__mj.screen()==='{n}'"); g.wait_for_timeout(350)
    def shot(g, n): SHOT and g.screenshot(path=f'{SHOT}/{n}.png')
    def toast(g, t): g.evaluate("([f,t])=>eval(f)('./ui/app.js').then(m=>m.toast(t,4000))", [MOD, t]); g.wait_for_timeout(420)
    if SHOT: os.makedirs(SHOT, exist_ok=True)

    # ── 1. 每個尺寸、每一頁 ──
    for w, h in SIZES:
        c, g = page(w, h); k = f'{w}x{h}'; bad = {}
        def look(n):
            z, o = g.evaluate(ZOOM), g.evaluate(OVER); (z or o) and bad.update({n: z + o}); shot(g, f'{k}-{n}')
        look('title'); g.evaluate("__mj.speed(20);__mj.autoplay(true)"); g.evaluate(f"__mj.go('table',{FREE % (3, 5)})"); g.wait_for_function("__mj.state()?.status==='over'", timeout=90000); g.evaluate("__mj.speed(1);__mj.autoplay(false)"); g.wait_for_timeout(400); look('summary')
        toast(g, '測試提示：不可以蓋住結果'); ok(f'{k} 提示不蓋總成績', not g.evaluate(HIT), g.evaluate(HIT))
        for n, a in [('career', '{}'), ('story', "{part:'before',venue:'yard'}"), ('free', '{}'), ('log', '{}'), ('report', '{}'), ('settings', '{}'), ('rules', '{}'), ('wardrobe', '{}'), ('tutorial', '{}')]:
            go(g, n, a); look(n)
            if n == 'career': g.locator('.cr-card').first.tap(); g.wait_for_timeout(350); look('career-sheet')
        for d in ['discard', 'wait', 'tai', 'defense']: go(g, 'drill', f"{{kind:'{d}'}}"); g.wait_for_selector('.dr-q', timeout=20000); look('drill-' + d)
        go(g, 'log'); g.locator('.lg-row').first.tap(); g.wait_for_selector('.rp-foot'); look('replay')
        go(g, 'table', FREE % (1, 11)); g.wait_for_function(MYTURN, timeout=90000); g.wait_for_timeout(600); look('table')
        g.locator('.hand .ht').nth(4).tap(); toast(g, '摸到不能胡的牌會自動打出，再點一次取消'); look('table-toast'); ok(f'{k} 提示不蓋手牌與按鈕', not g.evaluate(HIT), g.evaluate(HIT))
        ids = g.evaluate("JSON.stringify(__mj.state().s.hands[0])"); g.set_viewport_size({'width': h, 'height': w}); g.wait_for_timeout(500); o1 = g.evaluate(OVER); g.set_viewport_size({'width': w, 'height': h}); g.wait_for_timeout(500)
        ok(f'{k} 轉向再轉回來，牌局不亂', not o1 and not g.evaluate(OVER) and ids == g.evaluate("JSON.stringify(__mj.state().s.hands[0])") and g.locator('.hand .ht').count() == 17 - 3 * g.evaluate("__mj.state().s.melds[0].length"), o1)
        for a in ['menu', 'coach']: g.locator(f'[data-a={a}]').tap(); g.wait_for_timeout(350); look('sheet-' + a); g.locator('.sheet-head [data-close]').tap(); g.wait_for_timeout(150)
        ok(f'{k} 所有頁面：不放大、不選字、不超出畫面', not bad, bad); c.close()

    # ── 2. 真的去點兩下、雙指縮放 ──
    c, g = page(); s = c.new_cdp_session(g); g.evaluate("addEventListener('contextmenu',e=>setTimeout(()=>window.__cm=e.defaultPrevented))"); scale = lambda: round(g.evaluate("visualViewport.scale"), 2)
    def dbl(x, y):
        for _ in range(2): s.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]}); s.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []}); g.wait_for_timeout(70)
        g.wait_for_timeout(350)
    res = []
    for n in ['title', 'rules', 'settings', 'tutorial', 'table']:
        go(g, n, FREE % (1, 11) if n == 'table' else '{}'); n == 'table' and g.wait_for_function(MYTURN, timeout=90000)
        dbl(195, 330); a = scale(); s.send('Input.synthesizePinchGesture', {'x': 195, 'y': 400, 'scaleFactor': 2, 'gestureSourceType': 'touch'}); res.append((n, a, scale()))
    ok('點兩下、雙指都不會放大', all(x[1] == x[2] == 1 for x in res), res)
    ok('長按選單被擋下、輸入框例外', g.evaluate("(()=>{const f=e=>{const v=new MouseEvent('contextmenu',{bubbles:true,cancelable:true});e.dispatchEvent(v);return v.defaultPrevented};const i=document.createElement('input');document.body.append(i);const r=[f(document.querySelector('.hand .ht')),f(document.querySelector('.tb')),f(i)];i.remove();return String(r)})()") == 'true,true,false')

    # ── 3. 手牌：拖曳不誤觸 ──
    n0 = "__mj.state().s.rivers[0].length"; r0 = g.evaluate(n0); bx = g.locator('.hand .ht').nth(5).bounding_box(); x, y = bx['x'] + bx['width'] / 2, bx['y'] + bx['height'] / 2
    def drag(dx, dy):
        s.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]})
        for i in range(1, 9): s.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x + dx * i / 8, 'y': y + dy * i / 8}]}); g.wait_for_timeout(16)
        s.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []}); g.wait_for_timeout(250)
    drag(70, 0); drag(0, -25); drag(0, 20); ok('橫滑、輕拉、往下拖都不會打出牌', g.evaluate(n0) == r0)
    drag(0, -120); g.wait_for_timeout(300); ok('往上拖出去才打牌', g.evaluate(n0) == r0 + 1 or g.evaluate("__mj.state().s.log.filter(x=>x.seat===0&&x.action.t==='discard').length") == 1)

    # ── 4. 切到背景：牌局停住，回來繼續 ──
    g.evaluate(HIDE, True); g.wait_for_timeout(1500); l1 = g.evaluate("__mj.state().s.log.length"); g.wait_for_timeout(3500); l2 = g.evaluate("__mj.state().s.log.length"); g.evaluate(HIDE, False)
    g.wait_for_function("n=>__mj.state().ask!=null||__mj.state().s.log.length>n||__mj.state().status!=='hand'", arg=l2, timeout=20000); ok('背景時牌局停住，回來繼續', l1 == l2, f'{l1} {l2}')

    # ── 5. 省電：沒人碰的時候不重畫 ──
    go(g, 'table', FREE % (1, 11)); g.wait_for_function(MYTURN, timeout=90000); g.wait_for_timeout(21500)
    q = g.evaluate("""()=>new Promise(ok=>{const o=requestAnimationFrame;let n=0;window.requestAnimationFrame=f=>{n++;return o(f)};setTimeout(()=>{window.requestAnimationFrame=o;ok([n,document.getAnimations().filter(a=>a.playState==='running').length])},3000)})""")
    ok('放著 20 秒後：沒有影格迴圈、沒有動畫在跑', q == [0, 0], str(q)); g.mouse.move(5, 5); g.touchscreen.tap(195, 300); g.wait_for_timeout(600)
    n = g.evaluate("()=>new Promise(ok=>{const o=requestAnimationFrame;let n=0;window.requestAnimationFrame=f=>{n++;return o(f)};setTimeout(()=>{window.requestAnimationFrame=o;ok(n)},1500)})"); ok('一碰就醒來', n > 5, str(n))

    # ── 6. 背景執行緒與主執行緒評分相同 ──
    r = g.evaluate("""async f=>{const I=eval(f),[B,C,E]=await Promise.all([I('./brain.js'),I('./coach.js'),I('./engine.js')]);const s=structuredClone(__mj.state().s),v=E.view(s,0),l=E.legal(s,0);let same=0;for(const a of l){const w=await B.brain.judge(v,l,a),m=C.judge(v,l,a),w2=await B.brain.judge(v,l,a);same+=JSON.stringify(w)===JSON.stringify(m)&&JSON.stringify(w)===JSON.stringify(w2)}return [B.usingWorker(),same,l.length]}""", MOD)
    ok('背景算和前景算的評分一字不差', r[0] and r[1] == r[2], str(r))

    # ── 7. 一般速度從頭打完一場（兩局），中途重新整理 ──
    def step(g):
        """像真人一樣用手指點：能胡就胡，其他吃碰先過，輪到自己就點兩下剛摸的牌"""
        a = g.evaluate("()=>{const s=__mj.state();return s&&s.ask!=null?[s.ask,s.s.phase,__mj.legal().map(a=>a.t)]:null}")
        if not a: g.wait_for_timeout(120); return
        g.wait_for_timeout(260); win = g.locator('.acts .win')
        try:
            if win.count(): win.first.tap(timeout=1500)
            elif a[1] == 'turn':
                e = g.locator('.hand .ht').last; e.tap(timeout=1500); g.wait_for_timeout(130); g.evaluate("a=>__mj.state()?.ask===a", a[0]) and e.tap(timeout=1500)
            else: g.locator('.acts .no').tap(timeout=1500)
        except Exception as x: g.wait_for_timeout(200)
        g.wait_for_timeout(120)
    go(g, 'title'); go(g, 'table', FREE % (2, 21)); t0 = time.time(); hits = set(); re = False; seen = 0; last = (0, time.time()); stuck = False
    while time.time() - t0 < 420:
        st = g.evaluate("()=>{const s=__mj.state();return s&&[s.status,s.handNo,s.s.log.length,s.over]}"); [hits.add(x) for x in g.evaluate(HIT)]
        if not st: g.wait_for_timeout(200); continue
        if st[:3] != last[0]: last = (st[:3], time.time())
        elif time.time() - last[1] > 25: stuck = True; break
        if st[0] == 'over': break
        if not re and st[1] == 1 and st[2] > 24 and g.evaluate(MYTURN):
            key = "()=>{const s=__mj.state();return JSON.stringify([s.handNo,s.points,s.s.hands,s.s.log.length,s.s.wall])}"; x = g.evaluate(key); g.reload(); g.wait_for_function(MYTURN, timeout=20000); ok('重新整理直接回到同一手', g.evaluate(key) == x); re = True; continue
        if st[3]: g.wait_for_timeout(900); [hits.add(x) for x in g.evaluate(HIT)]; shot(g, f'play-result{st[1]}'); g.locator('.over-foot [data-a=next]').tap(); g.wait_for_timeout(300); continue
        step(g)
    st = g.evaluate("[__mj.state()?.status,__mj.state()?.handNo]"); ok('一般速度從頭打完一場', st == ['over', 2] and not stuck, f'{st} {time.time() - t0:.0f} 秒'); ok('整場的泡泡與提示都沒蓋到手牌、按鈕、結果', not hits, list(hits)[:6]); ok('中途有重新整理過', re)

    # ── 8. 從牌譜重打（一般速度） ──
    g.wait_for_timeout(500); g.locator('.over-foot [data-a=home]').tap(); g.wait_for_function("__mj.screen()==='title'"); go(g, 'log'); g.wait_for_selector('.lg-row'); n = g.locator('.lg-row').count(); ok('兩局都存進牌譜（最後一手不用按結算）', n >= 2, str(n)); g.locator('.lg-row').first.tap(); g.wait_for_selector('.rp-foot'); m = g.evaluate("+document.querySelector('[data-bar]').max")
    g.evaluate("n=>{const b=document.querySelector('[data-bar]');b.value=n;b.dispatchEvent(new Event('input'))}", max(0, m - 10)); g.locator('[data-retry]').tap(); g.wait_for_function("__mj.screen()==='table'"); g.wait_for_function("__mj.state()?.mode==='retry'"); g.wait_for_timeout(600); t1 = time.time()
    while time.time() - t1 < 200:
        st = g.evaluate("()=>{const s=__mj.state();return s&&[s.status,s.over]}")
        if st and st[0] == 'over' and st[1]: break
        if st and st[1]: g.wait_for_timeout(500); g.locator('.over-foot [data-a=next]').tap(); g.wait_for_timeout(300); continue
        step(g)
    ok('重打到比較畫面', g.locator('.over .cmp2').count() == 1, f'{time.time() - t1:.0f} 秒'); shot(g, 'play-retry'); g.locator('.over-foot [data-a=done]').tap(); g.wait_for_timeout(500); ok('重打完可以離開', g.evaluate("__mj.screen()") != 'table')

    # 有一桌還沒打完時去重打：不可以把那一桌弄丟
    go(g, 'title'); go(g, 'table', FREE % (2, 31)); g.wait_for_function(MYTURN, timeout=90000); go(g, 'title'); go(g, 'log'); g.wait_for_selector('.lg-row'); g.locator('.lg-row').first.tap(); g.wait_for_selector('.rp-foot'); g.locator('.rp-foot [data-retry]').tap(); g.wait_for_timeout(900)
    r = g.evaluate("__mj.state()?.mode"); go(g, 'title'); ok('重打不會動到還沒打完的那一桌', r == 'retry' and g.locator('[data-resume]').count() == 1, str(r))

    # 從地圖出去、看完故事再回地圖兩次：按一次返回就回首頁
    go(g, 'career')
    for _ in range(2): g.evaluate("__mj.go('story',{part:'before',venue:'yard',next:{name:'career',params:{}}})"); g.wait_for_function("__mj.screen()==='story'"); g.wait_for_timeout(350); g.locator('[data-skip]').tap(); g.wait_for_function("__mj.screen()==='career'"); g.wait_for_timeout(350)
    g.locator('[data-back]').first.tap(); g.wait_for_timeout(500); ok('從地圖按一次返回就回首頁', g.evaluate("__mj.screen()") == 'title')

    # ── 9. 教學從頭到尾 ──
    go(g, 'tutorial'); n = g.evaluate("async f=>(await eval(f)('./content.js')).TUTORIAL.length", MOD); z = []
    for i in range(n):
        st = g.evaluate("async([f,i])=>{const s=(await eval(f)('./content.js')).TUTORIAL[i],a=s.action;return {t:a.type,k:a.kinds||[],ids:a.ids||[]}}", [MOD, i])
        if st['t'] in ('tapTile', 'discard'): g.evaluate("s=>{const e=[...document.querySelectorAll('.tu-hand [data-t]')].find(e=>s.ids.length?s.ids.some(x=>x>>2===e.dataset.t>>2):s.k.includes(e.dataset.t>=136?+e.dataset.t-102:e.dataset.t>>2));e.setAttribute('data-hit','1')}", st); g.locator('[data-hit]').tap()
        elif st['t'] == 'pickWaits': [g.locator(f'[data-c="{k}"]').tap() for k in st['k']]; g.locator('[data-ok]').tap()
        else: g.locator('[data-do]').tap()
        g.wait_for_timeout(250); z += g.evaluate(ZOOM)
        if not g.locator('[data-next]').count(): break
        g.locator('[data-next]').tap(); g.wait_for_timeout(200)
    ok('教學走完', g.locator('[data-first]').count() == 1, f'停在第 {i + 1} 步'); ok('教學每一步都不會放大', not z, z[:3])
    errs = g.evaluate("__mj.errors"); ok('沒有程式錯誤', not er and not errs, str(er + errs)); b.close()
print('失敗', fails); sys.exit(bool(fails))
