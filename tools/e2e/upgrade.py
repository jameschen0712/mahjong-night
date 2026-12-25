"""升級：舊版（db0ab08，第一次上線的版本）玩家帶著真的打出來的存檔換到新版、再連發幾版、退回舊版，什麼都不能少。
同一個網址要先放舊版再換新版，所以自己起站（表頭和 GitHub Pages 一樣快取 10 分鐘）；網址參數只用來確認測的是同一份程式。
單獨執行：python3 tools/e2e/upgrade.py <新版網址>"""
import sys, os, re, json, time, shutil, subprocess, tempfile, threading, hashlib, mimetypes, urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
sys.dont_write_bytecode = True; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from _cloud_server import Server, AUTH_KEY, auth_user
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..')); TMP = tempfile.mkdtemp(prefix='mj-up-'); fails = []; OLD = 'db0ab08'
UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
def ok(n, v, i=''): print(('PASS ' if v else 'FAIL ') + n, i if not v or not isinstance(i, (list, dict)) else '', flush=True); v or fails.append(n)
class H(BaseHTTPRequestHandler):
    site = None; down = False; protocol_version = 'HTTP/1.1'
    def log_message(s, *a): pass
    def do_GET(s):
        p = s.path.split('?')[0].removeprefix('/mahjong-night/') or 'index.html'; f = os.path.join(H.site, p)
        if H.down: s.close_connection = True; s.connection.close(); return
        b = open(f, 'rb').read() if os.path.isfile(f) else None; tag = b is not None and '"' + hashlib.md5(b).hexdigest() + '"'
        code = 404 if b is None else 304 if s.headers.get('If-None-Match') == tag else 200; body = b'' if code == 304 else b if b is not None else b'404'
        s.send_response(code)
        if tag: s.send_header('ETag', tag); s.send_header('Cache-Control', 'max-age=600')
        s.send_header('Content-Type', 'text/javascript' if p.endswith('.js') else mimetypes.guess_type(p)[0] or 'application/octet-stream'); s.send_header('Content-Length', str(len(body))); s.end_headers(); s.wfile.write(body)
def build(n, prev, word=None):
    """第 n 版；word：把標題的一個字改掉，做出不同的版本"""
    src = ROOT
    if word:
        src = f'{TMP}/src{n}'; os.makedirs(src)
        for x in ['js', 'tools', 'icons', 'index.html', 'manifest.webmanifest', 'README.md', *[f for f in os.listdir(ROOT) if f.endswith('.css')]]: (shutil.copytree if os.path.isdir(f'{ROOT}/{x}') else shutil.copy)(f'{ROOT}/{x}', f'{src}/{x}')
        f = src + '/js/ui/title.js'; t = open(f).read(); assert '繼續生涯' in t; open(f, 'w').write(t.replace('繼續生涯', word))
    out = f'{TMP}/v{n}'; return out, subprocess.check_output(['node', src + '/tools/build.mjs', out, prev], text=True).strip()
os.makedirs(TMP + '/old'); subprocess.run(f'git -C "{ROOT}" archive {OLD} | tar x -C "{TMP}/old"', shell=True, check=True)
V1, C1 = build(1, TMP + '/old')
if len(sys.argv) > 1: c = re.search(r'name="build" content="(\w+)"', urllib.request.urlopen(sys.argv[1]).read().decode())[1]; ok('測的是同一份程式', c == C1, (c, C1))
class Srv(ThreadingHTTPServer): daemon_threads = True; handle_error = lambda s, *a: None   # 測試關掉分頁時的斷線不用報
H.site = TMP + '/old'; srv = Srv(('127.0.0.1', 0), H); threading.Thread(target=srv.serve_forever, daemon=True).start(); U = f'http://127.0.0.1:{srv.server_port}/mahjong-night/'
DUMP = """()=>new Promise(ok=>{const ls={};for(const k in localStorage)if(k.startsWith('tingpai-')&&typeof localStorage[k]==='string')ls[k]=localStorage[k];const q=indexedDB.open('tingpai-night',1);q.onsuccess=()=>{const r=q.result.transaction('hands').objectStore('hands').getAll();r.onsuccess=()=>{q.result.close();ok({ls,hands:r.result})}}})"""
PUT = """o=>new Promise(ok=>{const q=indexedDB.open('tingpai-night',1);q.onupgradeneeded=()=>q.result.createObjectStore('hands',{keyPath:'id'});q.onsuccess=()=>{const t=q.result.transaction('hands','readwrite');for(const h of o.hands)t.objectStore('hands').put(h);t.oncomplete=()=>{q.result.close();ok()}}})"""
KEY = 'tingpai-night-v1'; save = lambda d: json.loads(d['ls'][KEY]); core = lambda x: {k: v for k, v in x.items() if k not in ('savedAt', 'at', 'retry', 'cloud')}
class Tab:
    def __init__(t, c): t.c = c; t.er = []; t.open()
    def open(t): t.g = t.c.new_page(); t.g.on('pageerror', lambda e: t.er.append(str(e))); t.g.goto(U)
    def on(t, s, ms=15000):
        try: t.g.wait_for_function("s=>window.__mj&&__mj.screen()===s", arg=s, timeout=ms); return True
        except Exception: return False
    def build(t): return t.g.evaluate("document.querySelector('meta[name=build]')?.content||'old'")
    def go(t, s, p={}): t.g.evaluate("([s,p])=>__mj.go(s,p)", [s, p]); r = t.on(s); t.g.wait_for_timeout(350); return r
    def dump(t): return t.g.evaluate(DUMP)
    def st(t): return t.g.evaluate("__mj.state()&&{mode:__mj.state().mode,handNo:__mj.state().handNo,points:__mj.state().points,n:__mj.state().s.log.length,s:JSON.stringify(__mj.state().s)}")
    def until(t, js, ms=60000):
        try: t.g.wait_for_function(js, timeout=ms); return True
        except Exception: return False
    def errs(t): return t.er + t.g.evaluate("window.__mj?__mj.errors:[]")
    def match(t, p, sp=10):
        """自動打完一場，停在總成績"""
        t.g.evaluate("s=>{__mj.speed(s);__mj.autoplay(true)}", sp); t.go('table', p); r = t.until("__mj.state()?.status==='over'", 200000); t.g.evaluate("__mj.autoplay(false);__mj.speed(1)"); return r
    def part(t, p, n):
        """親手打 n 手：點牌兩下，能過就過"""
        t.go('table', p); k = 0; t0 = time.time()
        while k < n and time.time() - t0 < 120:
            if not t.until("!!__mj.state()?.ask", 40000): break
            t.g.wait_for_timeout(220); l = t.g.evaluate("__mj.legal()"); a0 = t.g.evaluate("__mj.state().ask")
            if any(a['t'] == 'pass' for a in l): t.g.locator('.acts .no').tap()
            else:
                x = [a for a in l if a['t'] == 'discard'][k % 3]['id']; q = t.g.locator(f'.ht[data-id="{x}"]'); q.tap(force=True); t.g.wait_for_timeout(60)
                if t.g.evaluate("__mj.state()?.ask") == a0: q.tap(force=True)
            if t.until(f"__mj.state()?.ask!=={a0}", 3000): k += 1
        t.until("!!__mj.state()?.ask", 40000); return k
def ctx(b, **k): return b.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True, user_agent=UA, locale='zh-TW', timezone_id='Asia/Taipei', **k)
def fresh(b, d, init=None, bad=None):
    """把存檔放進一台新的裝置（同網址）再打開"""
    c = ctx(b); g = c.new_page(); g.route('**/blank', lambda r: r.fulfill(body='<!doctype html>', content_type='text/html')); g.goto(U + 'blank')
    g.evaluate("o=>{for(const k in o.ls)localStorage.setItem(k,o.ls[k])}", d); g.evaluate(PUT, d)
    if bad: g.evaluate(bad)
    g.close()
    if init: c.add_init_script(init)
    return Tab(c)
with sync_playwright() as p:
    b = p.chromium.launch(); c = ctx(b); t = Tab(c); t.on('title')
    # ───── 用舊版打出豐富的存檔 ─────
    t.go('settings'); t.g.fill('.se-name', '阿哲'); t.g.locator('.se-name').blur(); t.g.locator('[data-set="stake"][data-v="300-100"]').click(); t.g.locator('[data-set="rows"]').first.click() if t.g.locator('[data-set="rows"]').count() else None
    t.g.locator('label:has([data-sw="flowerWin"])').click() if t.g.locator('[data-sw="flowerWin"]').count() else None
    t.go('story', {'part': 'before', 'venue': 'yard'}); t.g.click('[data-skip]'); t.on('career')
    SEAT = ['ming', 'grandma', 'meiling']
    for m in [{'mode': 'career', 'venue': 'yard', 'hands': {'type': 'hands', 'n': 4}}, {'mode': 'boss', 'venue': 'yard', 'hands': {'type': 'hands', 'n': 4}}]: ok('舊版打完一場 ' + m['mode'], t.match(m)); t.go('title')
    # 自動打牌太準，可能一個失誤都沒有；這場先親手亂打 5 手，一定有失誤的牌譜可以驗
    ok('親手亂打', t.part({'mode': 'free', 'seats': SEAT, 'hands': {'type': 'hands', 'n': 3}, 'seed': 77}, 5) == 5); t.g.evaluate("__mj.speed(10);__mj.autoplay(true)"); ok('舊版打完一場 free', t.until("__mj.state()?.status==='over'", 200000)); t.g.evaluate("__mj.autoplay(false);__mj.speed(1)"); t.go('title')
    t.go('drill', {'kind': 'mix'})
    for i in range(5):
        t.g.wait_for_selector('.dr-hand [data-id]:not(:disabled), .dr-o:not(:disabled), [data-ok]', timeout=30000); t.g.wait_for_timeout(200); q = t.g.locator('.dr-o:not(:disabled)'); (q.first if q.count() else t.g.locator('.dr-hand .t:not(.dimmed):not(:disabled), .dr-hand button:not(.dimmed):not(:disabled)').first).click()
        if t.g.locator('[data-ok]').count(): t.g.click('[data-ok]')
        t.g.wait_for_selector('[data-next]'); t.g.click('[data-next]')
    t.go('wardrobe'); t.g.evaluate("[...document.querySelectorAll('[data-back-id]:not(.locked)')].at(-1).click()"); t.g.click('[data-tab="skin"]'); t.g.evaluate("[...document.querySelectorAll('[data-skin]:not(.locked)')].at(-1).click()")
    hid = t.dump()['hands'][0]['id']; t.go('replay', {'handId': hid}); t.g.wait_for_selector('[data-bar]'); t.g.evaluate("()=>{const r=document.querySelector('[data-bar]');r.value=r.max;r.dispatchEvent(new Event('input'))}"); t.go('title')
    ok('親手打到一半', t.part({'mode': 'free', 'seats': SEAT, 'hands': {'type': 'hands', 'n': 4}, 'seed': 5}, 6) == 6); live = t.st()
    ok('重打到一半', t.part({'mode': 'retry', 'retry': {'handId': hid, 'step': 0}, 'resumeAfter': True}, 3) == 3); re0 = t.st(); D0 = t.dump(); S0 = save(D0)
    print('舊存檔', {'局': len(D0['hands']), 'xp': S0['xp'], '生涯': S0['career'], '成就': len(S0['achievements']), '失誤': sum(j['grade'] in ('minor', 'bad') for h in D0['hands'] for j in h['judges']), '造型': (S0['settings']['back'], S0['settings']['skin']), '特訓': S0.get('drills')}, flush=True)
    ok('存檔夠豐富', len(D0['hands']) == 11 and S0['xp'] > 0 and S0['achievements'] and S0['career']['yard'].get('plays') and S0['drills'] and S0['name'] == '阿哲' and S0['rules']['base'] == 300 and re0['mode'] == 'retry' and any(j['grade'] in ('minor', 'bad') for h in D0['hands'] for j in h['judges']))
    # ───── 上線瞬間 ─────
    k = fresh(b, D0); k.on('title')   # 這位開著舊分頁沒關，也還沒進過其他頁
    H.site = V1; ok('舊分頁沒開過的頁面照樣打得開', all(k.go(s) for s in ['career', 'log', 'wardrobe', 'drill', 'rules', 'settings', 'free', 'report', 'tutorial', 'story']) and k.build() == 'old', k.g.evaluate("__mj.errors")); k.go('title')
    ok('舊分頁能接著打原本那桌', k.go('table', {'resume': True}) and k.until("!!__mj.state()?.ask") and k.st()['s'] == live['s'])
    n = Tab(k.c); ok('快取到舊首頁的人打得開', n.on('title')); print('  快取拿到', n.build()); n.g.reload(); ok('重新整理就是新版', n.on('title') and n.build() == C1, n.build())
    ok('兩版同時開：舊分頁停手', k.g.evaluate("__mj.screen()") == 'elsewhere'); n.go('settings'); n.g.fill('.se-name', '新名字'); n.g.locator('.se-name').blur(); k.g.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); k.g.wait_for_timeout(300)
    ok('舊分頁不會蓋掉新分頁存的', save(n.dump())['name'] == '新名字'); k.g.click('[data-here]'); ok('在舊分頁按繼續：接手、進度最新', k.on('title') or k.on('table')); ok('  而且沒有少東西', save(k.dump())['name'] == '新名字' and n.g.evaluate("__mj.screen()") == 'elsewhere'); ok('  沒有錯誤', not n.er and not k.er, n.er + k.er); k.c.close()
    # 重打到一半的人重新整理 → 直接是新版，接同一手
    t.g.reload(); ok('換成新版', t.on('table') and t.build() == C1, t.build()); t.until("!!__mj.state()?.ask"); ok('重打從同一手接著', t.st() == re0); D1 = t.dump(); S1 = save(D1)
    ok('存檔完全一致', core(S1) == core(S0), [k for k in S0 if S1.get(k) != S0[k]]); ok('牌譜完全一致', D1['hands'] == D0['hands'])
    t.go('title'); ok('標題能繼續牌局', t.g.locator('[data-resume]').count() == 1); t.g.click('[data-resume]'); t.on('table'); t.until("!!__mj.state()?.ask"); ok('進行中的牌局是同一手', t.st() == live)
    t.g.goto('about:blank'); t.g.go_back(); ok('按返回再回來：還是同一手', (t.on('table') or t.g.locator('[data-resume]').count() and (t.g.click('[data-resume]') or t.on('table'))) and t.until("!!__mj.state()?.ask") and t.st() == live)
    t.go('title'); bad = []
    for h in D0['hands']:   # 每一局：看、一步一步走完、重打
        t.go('replay', {'handId': h['id']}); t.g.wait_for_selector('[data-bar]'); r = t.g.evaluate("""async()=>{const r=document.querySelector('[data-bar]'),x=document.querySelector('[data-nextf]');let n=0;while(!x.disabled&&n<999){x.click();n++;if(n%20===0)await new Promise(requestAnimationFrame)}return [n,+r.max,document.querySelector('.rp-panel.end')?.innerText||'']}"""); avg = h['judges'] and '決策平均' in r[2]
        if r[0] != r[1] or not avg and '沒有需要評分' not in r[2]: bad.append((h['id'], r))
        t.g.evaluate("()=>{const r=document.querySelector('[data-bar]');r.value=0;r.dispatchEvent(new Event('input'))}")
        if t.g.locator('[data-retry]:not(:disabled)').count():
            t.go('table', {'mode': 'retry', 'retry': {'handId': h['id'], 'step': 0}, 'resumeAfter': True})
            if not t.until("!!__mj.state()?.ask") or t.st()['mode'] != 'retry': bad.append((h['id'], '重打'))
    ok(f'{len(D0["hands"])} 局舊牌譜都能看、逐步走完、重打', not bad, bad); t.go('title'); S2 = save(t.dump()); ok('看牌譜不會動到牌局', S2['match']['s'] == S0['match']['s'] and S2['xp'] >= S0['xp'])
    ok('新版沒有錯誤', not t.errs(), t.errs()[:3]); D2 = t.dump()
    # ───── 接著再發四版 ─────
    prev = V1; codes = [C1]; old = fresh(b, D2); old.on('title')   # 這位從第一版一直開著，中間都沒回來看
    st = fresh(b, D2); st.on('title'); offl = fresh(b, D2); offl.on('title')
    for i, w in enumerate(['再走夜路', '往前走走', '接著夜路', '繼續上路'], 2):
        prev, x = build(i, prev, w); codes.append(x); H.site = prev; ls = json.load(open(prev + '/b/versions.json')); have = sorted(os.listdir(prev + '/b'))
        ok(f'第 {i} 版：留最近 4 版、資料夾一致', ls == codes[::-1][:4] and have == sorted([*ls, 'versions.json']) and os.path.isdir(prev + '/js'), (ls, have))
        if i == 2:
            for s, pp in [('story', {'part': 'before', 'venue': 'yard'}), ('drill', {'kind': 'wait'}), ('table', {'resume': True})]:
                st.go(s, pp); st.g.evaluate("window.__same=1;__mj.lookNew(true)"); st.g.wait_for_timeout(1500); ok(f'{s} 進行中不換', st.g.evaluate("window.__same") == 1 and st.build() == C1 and st.g.evaluate("__mj.build().newer") == x)
            st.g.evaluate("void __mj.go('title')"); st.g.wait_for_timeout(300); ok('回標題就換', st.on('title') and st.until(f"document.querySelector('meta[name=build]').content==='{x}'", 8000)); ok('換完存檔一樣', core(save(st.dump())) == core(save(D2)), [k for k in save(D2) if save(st.dump()).get(k) != save(D2)[k]]); st.c.close()
            # 知道有新版之後斷網：不可以跳到錯誤頁
            offl.go('table', {'resume': True}); offl.g.evaluate("__mj.lookNew(true)"); offl.until(f"__mj.build().newer==='{x}'"); offl.c.set_offline(True); offl.g.evaluate("window.__same=1;void __mj.go('title')"); offl.g.wait_for_timeout(1500); ok('斷網時不換，照常玩', offl.on('title', 5000) and offl.g.evaluate("window.__same") == 1)
            offl.c.set_offline(False); H.down = True; offl.g.evaluate("__mj.go('table',{resume:true})"); offl.on('table'); offl.g.evaluate("void __mj.go('title')"); ok('連得上網但網站沒回應也一樣', offl.on('title', 8000) and offl.g.evaluate("window.__same") == 1); H.down = False; ok('  沒有錯誤', not offl.er, offl.er); offl.c.close()
    ok('開了很久、檔案已清掉的分頁：自動換到最新，不會卡住', [old.g.evaluate("void __mj.go('career')"), old.until(f"document.querySelector('meta[name=build]')?.content==='{codes[-1]}'&&!!window.__mj&&!!__mj.screen()", 15000)][1], old.build()); ok('  進度都在', core(save(old.dump())) == core(save(D2))); old.c.close()
    # 很久以前的首頁還在快取裡，但那一版已經清掉
    z = fresh(b, D2); z.on('title'); stale = open(V1 + '/index.html').read(); once = []
    def idx(r): (r.fulfill(body=stale, content_type='text/html') if not once else r.continue_()); once.append(1)
    z.c.route(re.compile(r'/mahjong-night/$'), idx); z.g.close(); z.open(); ok('拿到過期首頁：自動重新整理成最新', z.until(f"document.querySelector('meta[name=build]')?.content==='{codes[-1]}'&&window.__mj&&__mj.screen()==='title'", 15000)); z.c.close()
    z = fresh(b, D2); z.on('title'); z.c.route(re.compile(r'/js/main\.js'), lambda r: r.abort()); z.g.close(); z.open(); z.g.wait_for_timeout(2500); ok('程式一直抓不到：說清楚並給按鈕，不會無限重整', '進度都還在' in z.g.inner_text('#boot') and z.g.locator('#boot button').count() == 1); z.c.unroute(re.compile(r'/js/main\.js')); z.c.close()
    # ───── 退回舊版 ─────
    t.g.reload(); t.on('title'); ok('主要玩家到第五版', t.build() == codes[-1]); ok('新版再打一場', t.match({'mode': 'career', 'venue': 'yard', 'hands': {'type': 'hands', 'n': 2}})); t.go('title'); ok('新版親手打到一半', t.part({'mode': 'free', 'seats': SEAT, 'hands': {'type': 'hands', 'n': 4}, 'seed': 5}, 3) == 3); mid = t.st(); t.go('settings'); t.g.click('[data-export]'); NEWBAK = t.g.evaluate("async u=>{const s=await import(u);return s.exportAll()}", f'./b/{codes[-1]}/js/store.js'); t.go('title'); D3 = t.dump()
    H.site = TMP + '/old'; t.g.reload(); ok('退回舊版打得開', t.on('title') and t.build() == 'old', t.build()); S = save(t.dump()); ok('舊程式讀新存檔：都在', core(S) == core(save(D3)) and t.dump()['hands'] == D3['hands'], [k for k in S if S[k] != save(D3).get(k)])
    t.go('log'); t.g.wait_for_selector('.lg-row'); ok('  牌譜列得出來', t.g.locator('.lg-row').count() == len(D3['hands'])); t.go('table', {'resume': True}); t.until("!!__mj.state()?.ask"); ok('  牌局接同一手', t.st() == mid); t.go('title')
    IMP = """async([t,m])=>{document.querySelector('[data-file]')||await __mj.go('settings');const d=new DataTransfer;d.items.add(new File([t],'b.json',{type:'application/json'}));const f=document.querySelector('[data-file]');f.files=d.files;f.dispatchEvent(new Event('change',{bubbles:true}))}"""
    def imp(x, text): x.go('settings'); x.g.evaluate(IMP, [text, 0]); x.g.wait_for_selector('.confirm [data-y]'); x.g.click('.confirm [data-y]'); x.g.wait_for_timeout(1500); return x.dump()
    o = Tab(ctx(b)); o.on('title'); d = imp(o, NEWBAK); ok('新備份讀進舊版', core(save(d)) == core(save(D3)) and len(d['hands']) == len(D3['hands'])); OLDBAK = o.g.evaluate("async()=>(await import('./js/store.js')).exportAll()"); ok('  沒有錯誤', not o.errs(), o.errs()); o.c.close()
    H.site = prev; t.g.reload(); ok('再換回新版也一樣', t.on('title') and t.build() == codes[-1] and core(save(t.dump())) == core(save(D3)))
    o = Tab(ctx(b)); o.on('title'); d = imp(o, OLDBAK); ok('舊備份讀進新版', core(save(d)) == core(save(D3)) and len(d['hands']) == len(D3['hands'])); o.go('replay', {'handId': hid}); ok('  讀進來的牌譜能看', bool(o.g.wait_for_selector('[data-bar]'))); o.c.close()
    # ───── 極端存檔 ─────
    def hand(x, sp=20): return x.match({'mode': 'free', 'seats': SEAT, 'hands': {'type': 'hands', 'n': 1}}, sp)
    many = {'ls': D3['ls'], 'hands': [{**D3['hands'][i % len(D3['hands'])], 'id': f'mj{i:06d}-x', 't': 1700000000000 + i} for i in range(300)]}
    f = fresh(b, many); f.on('title'); f.go('log'); f.g.wait_for_selector('.lg-row'); f.go('title'); ok('滿 300 局再打一局', hand(f)); f.go('title'); a = [x['id'] for x in f.dump()['hands']]; ok('  還是 300 局，擠掉最舊的，新的在', len(a) == 300 and 'mj000000-x' not in a and len(set(a) - {x['id'] for x in many['hands']}) == 1, len(a)); f.c.close()
    f = fresh(b, many, "{const n=Date.now;Date.now=()=>n()-4e10*20}"); f.on('title'); ok('滿 300 局、手機時間停在很久以前', hand(f)); f.go('title'); a = [x['id'] for x in f.dump()['hands']]; ok('  剛打完的那局沒有不見', len(set(a) - {x['id'] for x in many['hands']}) == 1, len(a)); f.c.close()
    FULL = "()=>{localStorage.setItem('pad','x');let n=1<<21;while(n>=1){try{localStorage.setItem('pad',localStorage.getItem('pad')+'x'.repeat(n))}catch{n>>=1}}}"
    f = fresh(b, D3, bad=f"()=>{{localStorage.setItem('{KEY}-tab','a');({FULL})()}}"); ok('空間全滿時打開：不會誤判成別的分頁', f.on('title'), f.g.evaluate("__mj.screen()")); x0 = save(D3)['stats']['hands']; hand(f); f.go('title'); f.g.wait_for_timeout(500); f.g.reload(); f.on('title'); f.go('settings'); f.g.locator('[data-set="speed"]').first.click(); f.g.evaluate("localStorage.removeItem('pad')"); f.g.locator('[data-set="speed"]').first.click(); s = save(f.dump()); ok('  空間滿時打的也留著', s['stats']['hands'] == x0 + 1, (s['stats']['hands'], x0)); f.c.close()
    # 備援檔是在手機時間超前時寫的，之後時間調回來、空間也夠了：新的進度不可以被舊備援檔蓋掉
    sp = {**D3, 'ls': {**D3['ls'], KEY: json.dumps({**save(D3), 'savedAt': int(time.time() * 1000) + 864e5 * 30, 'xp': 5000})}, 'hands': D3['hands'] + [{'id': '~save', 't': 0, 'data': json.dumps({**save(D3), 'savedAt': int(time.time() * 1000) + 864e5 * 30 - 5, 'xp': 1})}]}
    f = fresh(b, sp); f.on('title'); f.go('settings'); f.g.locator('[data-set="speed"]').first.click(); f.g.reload(); f.on('title'); ok('手機時間調過：進度不會倒退', save(f.dump())['xp'] == 5000, save(f.dump())['xp']); f.c.close()
    f = fresh(b, D3, "Object.defineProperty(window,'indexedDB',{value:{open(){const q={};setTimeout(()=>{q.error=new Error('x');q.onerror?.()},5);return q}}})"); f.on('title'); ok('牌譜資料庫壞掉：進度在、能玩', f.g.evaluate("k=>JSON.parse(localStorage[k]).xp", KEY) == save(D3)['xp'] and hand(f)); f.go('log'); f.g.wait_for_timeout(500); ok('  這次打的看得到', f.g.locator('.lg-row').count() == 1); f.go('settings'); ok('  沒有當掉', not f.er, f.er); f.c.close()
    f = fresh(b, D3, "{const o=indexedDB.open.bind(indexedDB);let first=true;IDBFactory.prototype.open=function(...a){if(a[0]!=='tingpai-night'||!first||window.__no)return o(...a);first=false;const q={};setTimeout(()=>{const r=o(...a);r.onsuccess=()=>{q.result=r.result;q.onsuccess?.()}},6000);return q}}"); f.on('title'); hand(f, 20); f.go('title'); f.g.wait_for_timeout(5000); ok('資料庫開得很慢：打的牌譜之後會補存', len(f.g.evaluate("()=>{window.__no=1}") or f.dump()['hands']) == len(D3['hands']) + 1, len(f.dump()['hands'])); f.c.close()
    f = fresh(b, {**D3, 'hands': []}); f.on('title'); f.go('log'); f.g.wait_for_timeout(500); ok('牌譜被瀏覽器清掉：進度還在、頁面正常', '還沒有牌譜' in f.g.inner_text('#screen') and save(f.dump())['xp'] == save(D3)['xp'] and not f.er); f.c.close()
    good = save(D3)
    for name, txt in [('存檔斷在一半', D3['ls'][KEY][:900]), ('欄位型別全錯', json.dumps({**good, 'career': [1], 'stats': 'x', 'seen': None, 'settings': 7, 'drills': 'abc', 'achievements': {'a': 'b'}, 'match': {'s': 1}, 'retry': 3, 'at': 5, 'cloud': 'x'})), ('牌局內容壞掉', json.dumps({**good, 'match': {**good['match'], 's': {**good['match']['s'], 'hands': [[], [], [], []]}}}))]:
        f = fresh(b, {**D3, 'ls': {**D3['ls'], KEY: txt}}); r = f.on('title') and all(f.go(s) for s in ['career', 'wardrobe', 'settings', 'log', 'report', 'title']); d = save(f.dump())
        if name[0] == '牌': f.go('table', {'resume': True}); r = r and f.until("!!__mj.state()?.ask") and f.st()['points'] == mid['points']
        want = json.loads(D3['ls'][KEY + '-bak']) if '一半' in name else good   # 整份讀不出來時退回最近一局打完的備份
        ok(name + '：打得開、進度不歸零', r and not f.er and d['xp'] == want['xp'] and d['stats'].get('hands', 0) in (good['stats']['hands'], 0 if '型別' in name else -1), (d['xp'], f.er[:2])); f.c.close()
    c = ctx(b); c.add_init_script("for(const k of ['localStorage','sessionStorage','indexedDB'])Object.defineProperty(window,k,{get(){throw new DOMException('denied','SecurityError')}})"); f = Tab(c); ok('完全不能存檔的無痕模式：能玩', f.on('title') and hand(f) and not f.er, f.er); f.go('log'); f.g.wait_for_timeout(400); ok('  當下打的看得到', f.g.locator('.lg-row').count() == 1); c.close()
    # ───── 帶著舊存檔第一次登入，另一台全新裝置拿回來 ─────
    S = Server(); H.site = V1; auth = f"if(!localStorage.getItem('seeded')){{localStorage.setItem('seeded','1');localStorage.setItem({json.dumps(AUTH_KEY)},{json.dumps(json.dumps(auth_user('userA')))})}}"
    def login(x): x.go('settings'); x.g.wait_for_selector('.ac [data-use]', timeout=20000); x.g.click('.ac [data-use]'); return x.until("document.querySelector('.ac')?.innerText.includes('已同步')", 30000)
    A = fresh(b, D0, auth); S.attach(A.c, lambda: ''); A.g.reload(); A.on('title'); ok('舊存檔第一次登入', login(A)); N = Tab.__new__(Tab); N.c = ctx(b); N.er = []; N.c.add_init_script(auth); S.attach(N.c, lambda: ''); N.open(); N.on('title'); ok('全新裝置登入', login(N)); a, n = A.dump(), N.dump(); x, y = save(a), save(n)
    ok('兩台進度一致', all(x[k] == y[k] for k in ['name', 'xp', 'achievements', 'rules', 'career', 'drills', 'tutorialDone']) and all(x['stats'][k] == y['stats'].get(k, 0) for k in x['stats'] if k not in ('safeNow', 'drillNow')) and {k: sorted(v) for k, v in x['seen'].items()} == {k: sorted(v) for k, v in y['seen'].items()} and all(x['settings'][k] == y['settings'][k] for k in ('back', 'skin', 'title')), [(k, x[k], y.get(k)) for k in ['name', 'xp', 'career', 'drills', 'stats', 'seen'] if x[k] != y.get(k)])
    ok('和舊存檔一致', x['xp'] == S0['xp'] and x['career'] == S0['career'] and x['match']['s'] == S0['match']['s']); ok('牌譜一字不差', a['hands'] == n['hands'] == D0['hands'])
    for h in D0['hands'][:3]: N.go('table', {'mode': 'retry', 'retry': {'handId': h['id'], 'step': 0}}); ok('  另一台重打舊牌譜', N.until("!!__mj.state()?.ask") and N.st()['mode'] == 'retry')
    # 這台的牌譜被瀏覽器清掉、進度還在：雲端要能補回來
    A.go('title'); A.g.evaluate("()=>new Promise(ok=>{const q=indexedDB.open('tingpai-night',1);q.onsuccess=()=>{const t=q.result.transaction('hands','readwrite');t.objectStore('hands').clear();t.oncomplete=()=>{q.result.close();ok()}}})"); A.g.reload(); A.on('title'); t0 = time.time()
    while time.time() - t0 < 20 and len(A.dump()['hands']) < len(D0['hands']): A.g.wait_for_timeout(300)
    ok('牌譜被清掉：從雲端補回來', A.dump()['hands'] == D0['hands'] and save(A.dump())['xp'] == x['xp'], len(A.dump()['hands'])); ok('只碰麻將的雲端資料', not S.bad and all(re.match(r'^users/userA/mahjong(/progress|Hands/)', q) for q in S.paths)); ok('登入過程沒有錯誤', not A.er and not N.er, A.er + N.er)
    b.close()
srv.shutdown(); shutil.rmtree(TMP, ignore_errors=True); print('失敗', fails); sys.exit(bool(fails))
