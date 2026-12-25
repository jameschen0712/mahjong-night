"""雲端同步：用真的 vendor/firebase.js 對假伺服器跑完整流程。兩個瀏覽器情境當兩台裝置。
登入狀態直接寫進瀏覽器儲存空間（和撲克練習室登入後留下的一樣），遊戲裡沒有任何測試後門。"""
import sys, re, json, time, os, urllib.request
sys.dont_write_bytecode = True; sys.path.insert(0, os.path.dirname(__file__))
from playwright.sync_api import sync_playwright
from _cloud_server import Server, GAPI, AUTH_KEY, auth_user
U = sys.argv[1]; SHOT = os.environ.get('SHOT'); fails = []; S = Server()
def ok(n, v, i=''): print(('PASS ' if v else 'FAIL ') + n, i, flush=True); v or fails.append(n)
code = re.search(r'name="build" content="(\w+)"', urllib.request.urlopen(U).read().decode())[1]; MOD = '' if code == 'dev' else f'b/{code}/'
S.seed('userA', 'data', 'progress', {'gen': 'poker', 'save': '{"xp":999}'}); S.seed('userA', 'hands', 'p1', {'gen': 'poker', 'data': '[]'}); POKER = {k: S.docs[k] for k in S.docs}
class Dev:
    def __init__(d, b, name, size=(390, 844), ua='Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36', seed=None):
        d.down = ''; d.name = name; d.c = b.new_context(viewport={'width': size[0], 'height': size[1]}, has_touch=True, is_mobile=True, locale='zh-TW', timezone_id='Asia/Taipei', user_agent=ua); S.attach(d.c, lambda: d.down)
        d.er = []; d.reqs = []; d.gapi = True; d.c.route('https://apis.google.com/**', lambda r: r.fulfill(body=GAPI, content_type='text/javascript')); d.c.route('https://poker-trainer-2723a.firebaseapp.com/**', lambda r: r.fulfill(body='google', content_type='text/html'))
        d.c.on('request', lambda r: d.reqs.append(r.url))
        if seed: d.c.add_init_script(f"if(!localStorage.getItem('seeded')){{localStorage.setItem('seeded','1');localStorage.setItem({json.dumps(AUTH_KEY)},{json.dumps(json.dumps(auth_user(seed)))})}}")
        d.open()
    def open(d): d.g = d.c.new_page(); d.g.on('pageerror', lambda e: d.er.append(str(e))); d.g.goto(U); d.ready()
    def ready(d, s='title'): d.g.wait_for_function("s=>window.__mj && __mj.screen()===s", arg=s, timeout=15000)
    def js(d, code, *a): return d.g.evaluate("async a=>{const P=await import(new URL(a.m+'js/progress.js',document.baseURI)),T=await import(new URL(a.m+'js/store.js',document.baseURI)),A=await import(new URL(a.m+'js/ui/account.js',document.baseURI));" + code + "}", {'m': MOD, 'a': list(a)})
    def data(d): return d.js("return JSON.parse(JSON.stringify(T.data()))")
    def ids(d): return d.js("return await T.handIds()")
    def go(d, s): d.g.evaluate("s=>__mj.go(s)", s); d.ready(s); d.g.wait_for_timeout(350)
    def text(d): return d.g.inner_text('.ac')
    def wait(d, f, ms=20000):
        t = time.time()
        while time.time() - t < ms / 1000:
            try:
                if f(): return True
            except Exception as e: err = e
            d.g.wait_for_timeout(150)
        return False
    def sync(d): d.wait(lambda: d.js("return A.mode()") == 'on'); d.js("await A.sync()"); return d.wait(lambda: d.data().get('cloud', {}).get('at', 0) > time.time() * 1000 - 60000)
    def auth(d, u):
        """撲克練習室那邊登入、換帳號或登出：改的是同一個 Firebase 儲存空間，切回這頁時 Firebase 會重讀"""
        d.g.evaluate("""([k,v])=>new Promise((ok,no)=>{const q=indexedDB.open('firebaseLocalStorageDb');q.onerror=()=>no(q.error);q.onsuccess=()=>{const t=q.result.transaction('firebaseLocalStorage','readwrite'),o=t.objectStore('firebaseLocalStorage');v?o.put({fbase_key:k,value:v}):o.delete(k);t.oncomplete=()=>{q.result.close();dispatchEvent(new Event('focus'));ok()}}})""", [AUTH_KEY, auth_user(u) if u else None])
    def drills(d, n, kind='wait'): d.js("for(let i=0;i<a.a[0];i++)P.onDrill({kind:a.a[1],correct:true})", n, kind)
    def shot(d, n): SHOT and d.g.screenshot(path=f'{SHOT}/{n}.png')
    def fit(d, sel='#app'): return d.g.evaluate("()=>document.documentElement.scrollWidth<=innerWidth+1")
def hand(d, wait=240000):
    """用一般速度自動打完一局"""
    n = len(d.ids()); d.g.evaluate("__mj.go('table',{mode:'free',seats:['ming','grandma','meiling'],hands:{type:'hands',n:1}})"); d.ready('table'); d.g.wait_for_timeout(1500); d.g.evaluate("__mj.autoplay(true)")
    return d.wait(lambda: len(d.ids()) == n + 1, wait)
with sync_playwright() as p:
    b = p.chromium.launch()
    # 1. 沒登入：不載 Firebase，完全可玩
    n = Dev(b, 'none'); n.g.wait_for_timeout(2500); ok('沒登入不載入 Firebase', not any('firebase' in u or 'googleapis' in u for u in n.reqs)); ok('標題有不搶戲的入口', '登入' in n.g.inner_text('[data-account]')); n.shot('title-off')
    n.g.click('[data-account]'); n.g.wait_for_selector('.ac [data-login]'); ok('打開登入畫面才載入', n.wait(lambda: '用 Google 登入' in n.text())); n.g.wait_for_timeout(300); n.shot('sheet-off')
    with n.g.expect_popup(timeout=3000) as pop: n.g.click('.ac [data-login]')
    n.wait(lambda: 'handler' in pop.value.url, 4000)
    ok('按下當場開視窗', 'firebaseapp.com/__/auth/handler' in pop.value.url , pop.value.url[:70]); ok('視窗開著：按鈕鎖住', n.g.is_disabled('.ac [data-login]'))
    ok('視窗開著：不換新版', n.js("return A.joining()")); n.g.wait_for_timeout(6500); ok('6 秒後可以再按', not n.g.is_disabled('.ac [data-login]'))
    n.drills(2); S.pick = 'userB'; eid = re.search(r'eventId=([^&]+)', pop.value.url)[1]; n.g.evaluate("id=>__pick(id)", eid); ok('在視窗選好帳號：登入、合併、上傳', n.wait(lambda: '陳大文' in n.text() and '已同步' in n.text()), n.text()[:80]); ok('原有進度傳上去', (S.save('userB') or {}).get('xp') == n.data()['xp'] > 0); n.g.keyboard.press('Escape'); n.g.wait_for_timeout(600); ok('登入流程沒有出錯', not n.er, n.er); n.c.close()
    for k in list(S.docs):
        if k.startswith('users/userB'): del S.docs[k]
    S.paths.clear()
    # 2. 撲克那邊已登入：不自動連結，一鍵同步
    A = Dev(b, 'A', seed='userA'); A.drills(3); X0 = A.data()['xp']; A.g.wait_for_timeout(1500); A.go('settings'); ok('顯示一鍵同步', A.wait(lambda: '用「林小華」的帳號同步' in A.text()), A.text()[:60]); A.shot('settings-offer')
    ok('沒按之前不連結、不碰雲端', 'cloud' not in A.data() and not S.paths); A.g.click('.ac [data-use]'); ok('連結並同步', A.wait(lambda: '已同步' in A.text())); ok('雲端有紀錄', S.save('userA')['xp'] == X0); A.g.wait_for_timeout(400); A.shot('settings-on')
    # 3. 一般速度打一局，邊打邊同步
    ok('一般速度打完一局', hand(A)); ok('打完自動上傳', A.wait(lambda: len(S.keys('users/userA/mahjongHands/')) == 1 and S.save('userA')['stats'].get('hands') == 1, 20000)); ok('牌桌上不被同步打斷', A.g.evaluate("__mj.screen()") == 'table'); hid = A.ids()[0]
    A.g.evaluate("__mj.autoplay(false)"); A.go('title'); ok('標題顯示已同步', A.wait(lambda: '已同步' in A.g.inner_text('[data-account]'))); A.g.wait_for_timeout(500); A.shot('title-on')
    # 4. 第二台有自己的舊進度：相加
    B = Dev(b, 'B', size=(360, 640), seed='userA'); B.drills(2, 'tai'); xb = B.data()['xp']; xa = A.data()['xp']; B.go('settings'); B.g.click('.ac [data-use]'); ok('兩台相加', B.wait(lambda: B.data()['xp'] == xa + xb), (B.data()['xp'], xa, xb)); B.g.wait_for_timeout(400); B.shot('settings-on-360'); ok('牌譜跟過來', B.ids() == [hid])
    B.go('log'); B.g.click(f'[data-id="{hid}"]'); B.ready('replay'); B.g.wait_for_selector('[data-retry]'); B.g.click('[data-retry]'); B.ready('table'); ok('另一台的牌譜能重播、能重打', B.wait(lambda: B.g.evaluate("__mj.state()?.mode") == 'retry')); B.go('title')
    A.sync(); ok('A 也拿到', A.data()['xp'] == xa + xb); A.drills(1); B.drills(1); A.sync(); B.sync(); A.sync(); ok('剛好加到一樣也會相加', A.data()['drills']['wait']['n'] == 5 and B.data()['xp'] == A.data()['xp'], A.data()['drills'])
    # 5. 斷線、收不到回應、重新整理
    w0 = A.data()['drills']['wait']['n']; A.down = 'cut'; A.drills(2); A.js("await A.sync()"); A.go('settings'); ok('離線有說明', A.wait(lambda: '連不上' in A.text()), A.text()); A.shot('settings-offline'); A.down = 'ack'; A.js("await A.sync()"); A.g.reload(); A.ready(); A.down = ''; ok('重新整理後自動接上', A.wait(lambda: S.save('userA')['drills']['wait']['n'] == w0 + 2)); A.sync(); B.sync(); ok('不重複加', A.data()['drills']['wait']['n'] == w0 + 2 and B.data()['drills']['wait']['n'] == w0 + 2, (A.data()['drills'], w0))
    # 6. 牌桌打到一半重新整理：接回同一手，同步不影響
    A.g.evaluate("__mj.go('table',{mode:'free',seats:['ming','grandma','meiling'],hands:{type:'hands',n:1}})"); A.ready('table'); A.wait(lambda: A.g.evaluate("!!__mj.state()?.ask"), 60000); a0 = A.g.evaluate("__mj.state().s.log.length"); A.js("await A.sync()"); A.g.reload(); A.ready('table'); ok('局中重新整理接回原本那手', A.wait(lambda: A.g.evaluate("__mj.state()?.s.log.length") == a0)); ok('進行中的牌局沒有上傳', 'match' not in S.save('userA')); A.go('title')
    # 7. 第二個分頁接手
    P1 = A.g; A.open(); A.drills(1); A.sync(); ok('較新的分頁能同步', S.save('userA')['drills']['wait']['n'] == w0 + 3); ok('舊分頁停手', P1.evaluate("__mj.screen()") == 'elsewhere'); P1.close()
    # 8. 撲克那邊登出、換帳號
    A.auth(None); A.go('settings'); ok('那邊登出：顯示已登出，資料還在', A.wait(lambda: '已經登出' in A.text()) and A.data()['xp'] > 0); A.shot('settings-out'); n0 = len(S.paths); A.drills(1); A.g.wait_for_timeout(800); ok('登出後不同步', len(S.paths) == n0)
    A.auth('userB'); ok('那邊換帳號：停下來讓玩家選', A.wait(lambda: '停止同步' in A.text() and '陳大文' in A.text())); A.shot('settings-other'); ok('沒有默默同步', len(S.paths) == n0 and S.save('userB') is None)
    A.g.click('.ac [data-use]'); A.g.wait_for_selector('.confirm'); A.g.wait_for_timeout(300); A.shot('confirm-switch'); ok('換帳號前提醒有沒上傳的', '沒上傳' in A.g.inner_text('.confirm')); A.g.click('.confirm [data-n]'); A.g.wait_for_timeout(300); ok('取消就都不動', A.data()['xp'] > 0 and S.save('userB') is None)
    A.auth('userA'); ok('換回原本帳號：自動接著同步', A.wait(lambda: S.save('userA')['drills']['wait']['n'] == w0 + 4)); xa = A.data()['xp']; A.auth('userB'); A.wait(lambda: '停止同步' in A.text()); A.g.click('.ac [data-use]'); A.g.click('.confirm [data-y]'); ok('換成另一個人：這台清空、兩邊不混', A.wait(lambda: (S.save('userB') or {}).get('xp') == 0 and A.data()['xp'] == 0 and not A.ids()) and S.save('userA')['xp'] == xa)
    A.auth('userA'); A.wait(lambda: '停止同步' in A.text()); A.g.click('.ac [data-use]'); A.g.wait_for_timeout(500); ok('換回來都還在', A.wait(lambda: A.data()['xp'] == xa and len(A.ids()) >= 1), (A.data()['xp'], xa))
    # 9. 清除全部
    B.sync(); A.go('settings'); A.g.click('[data-clear]'); t = A.g.inner_text('.confirm'); A.g.wait_for_timeout(300); A.shot('confirm-erase'); ok('清除前說清楚', '雲端' in t and '撲克練習室的紀錄不受影響' in t); A.g.click('.confirm [data-y]'); ok('雲端也清掉', A.wait(lambda: S.save('userA')['xp'] == 0 and not S.keys('users/userA/mahjongHands/'))); B.g.reload(); B.ready(); ok('另一台跟著清空', B.wait(lambda: B.data()['xp'] == 0 and not B.ids())); B.drills(1); B.sync(); A.sync(); ok('清空後繼續玩、照常同步', A.data()['drills']['wait']['n'] == 1)
    # 10. 登出
    A.go('settings'); A.g.click('.ac [data-logout]'); t = A.g.inner_text('.confirm'); A.g.wait_for_timeout(300); A.shot('confirm-logout'); ok('登出前說清楚', '撲克練習室也會一起登出' in t and '紀錄都還在' in t); A.g.click('.confirm [data-y]'); ok('登出後資料還在', A.wait(lambda: '已經登出' in A.text()) and A.data()['drills']['wait']['n'] == 1)
    ok('登入狀態真的清掉（撲克也會登出）', A.g.evaluate("k=>new Promise(ok=>{const q=indexedDB.open('firebaseLocalStorageDb');q.onsuccess=()=>{const r=q.result.transaction('firebaseLocalStorage').objectStore('firebaseLocalStorage').get(k);r.onsuccess=()=>{q.result.close();ok(!r.result)}}})", AUTH_KEY))
    # 11. App 內建瀏覽器
    for who, ua, want in [('LINE', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.0.0', '用手機瀏覽器打開'), ('IG', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0', '用瀏覽器開啟')]:
        d = Dev(b, who, ua=ua); d.g.click('[data-account]'); d.g.wait_for_timeout(500); t = d.g.inner_text('#sheets'); d.shot('inapp-' + who); ok(who + ' 引導改用瀏覽器', want in t and '⋯' in t or 'LINE' == who and want in t)
        if who == 'LINE': d.g.click('[data-out]'); ok('LINE 跳外部瀏覽器', d.wait(lambda: 'openExternalBrowser=1' in d.g.url))
        ok(who + ' 沒有出錯', not d.er, d.er); d.c.close()
    # 舊版（db0ab08）玩家的真實存檔與牌譜：升級後照看、照重打，第一次登入完整上傳
    old = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../test/fixtures/save-db0ab08.json'))); was = json.loads(old['ls']['tingpai-night-v1']); O = Dev(b, 'old', seed='userB')
    for k in list(S.docs):
        if k.startswith('users/userB'): del S.docs[k]
    O.g.evaluate("""o=>new Promise(ok=>{const q=indexedDB.open('tingpai-night',1);q.onsuccess=()=>{const t=q.result.transaction('hands','readwrite');for(const h of o.hands)t.objectStore('hands').put(h);t.oncomplete=()=>{q.result.close();ok()}}})""", old)
    O.c.add_init_script("if(!localStorage.getItem('old')){localStorage.setItem('old','1');const o=" + json.dumps(old['ls']) + ";for(const k in o)localStorage.setItem(k,o[k])}"); O.g.reload(); O.ready(); d = O.data()
    ok('舊存檔原封不動', all(d.get(k) == was[k] for k in was if k not in ('savedAt', 'match')) and d['match']['handNo'] == was['match']['handNo'], [k for k in was if d.get(k) != was[k]]); O.go('log'); O.g.wait_for_selector('.lg-row'); ok('舊牌譜都在', O.g.locator('.lg-row').count() == len(old['hands']))
    for i in range(3):
        O.go('log'); O.g.wait_for_selector('.lg-row'); O.g.locator('.lg-row').nth(i).click(); O.ready('replay'); O.g.wait_for_selector('[data-bar]'); O.g.evaluate("()=>{const r=document.querySelector('[data-bar]');r.value=r.max;r.dispatchEvent(new Event('input'))}"); ok(f'舊牌譜 {i + 1} 看到最後', '決策平均' in O.g.inner_text('.rp-panel'))
    O.g.locator('[data-retry]').click(); O.g.wait_for_timeout(300)
    if O.g.locator('.confirm [data-n]').count(): O.g.keyboard.press('Escape'); O.g.evaluate("id=>__mj.go('table',{mode:'retry',retry:{handId:id,step:0},resumeAfter:true})", old['hands'][0]['id'])
    O.ready('table'); ok('舊牌譜能重打', O.wait(lambda: O.g.evaluate("__mj.state()?.mode") == 'retry' and O.g.evaluate("!!__mj.state()?.ask"))); O.go('settings'); O.g.click('.ac [data-use]'); ok('舊玩家第一次登入：全部上傳', O.wait(lambda: (S.save('userB') or {}).get('xp', 0) >= was['xp'] and sum(x[0] for x in S.field('users/userB/mahjong/progress', 'index').values()) == len(old['hands'])))
    ok('登入後沒打完的那桌還在', O.data()['match']['handNo'] == was['match']['handNo']); O.go('title'); ok('標題能繼續牌局', '繼續牌局' in O.g.inner_text('.tt-menu')); ok('舊玩家沒有出錯', not O.er and not O.g.evaluate("__mj.errors"), O.er)
    # 12. 路徑與錯誤
    bad = [x for x in S.paths if not re.match(r'^users/user[AB]/(mahjong/progress|mahjongHands/[\w-]*)$', x)]; ok('實際請求只碰麻將路徑', S.paths and not bad, (len(S.paths), bad[:3])); ok('只碰自己的資料', not S.bad, S.bad[:3]); ok('撲克的紀錄原封不動', all(S.docs.get(k) == v for k, v in POKER.items()))
    fs = [u for d in (A, B) for u in d.reqs if 'firestore.googleapis.com' in u]; ok('網址不含個人資料', not any('@' in u for u in fs)); ok('沒有錯誤', not A.er and not B.er, (A.er + B.er)[:3]); print('讀', S.reads, '寫', S.writes)
    if SHOT:
        for w, h in [(390, 844), (360, 640), (844, 390)]:
            d = Dev(b, 's', size=(w, h), seed='userA'); d.g.wait_for_timeout(600); d.shot(f'v-title-{w}'); d.g.click('[data-account]'); d.wait(lambda: '帳號同步' in d.text()); d.g.wait_for_timeout(300); d.shot(f'v-offer-{w}'); d.g.click('.ac [data-use]'); d.wait(lambda: '已同步' in d.text()); d.g.wait_for_timeout(3500); d.shot(f'v-on-{w}'); d.g.keyboard.press('Escape'); d.g.wait_for_timeout(500); d.shot(f'v-title-on-{w}'); d.go('settings'); d.g.wait_for_timeout(600); d.shot(f'v-set-{w}'); ok(f'{w} 不橫向溢出', d.fit()); d.c.close()
    b.close()
print('失敗', fails); sys.exit(bool(fails))
