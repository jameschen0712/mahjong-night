"""雲端同步的惡意與異常情況：名字與牌譜帶程式碼、雲端內容亂掉、閒置不連線、額度用完不狂試、牌桌上別台清除不打斷。"""
import sys, re, json, os, time, urllib.request
sys.dont_write_bytecode = True; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
import _cloud_server as CS
from _cloud_server import Server, AUTH_KEY, auth_user
U = sys.argv[1]; fails = []; S = Server(); X = '<img src=x onerror=window.__xss=1>'
UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
CS.USERS['userX'] = {'uid': 'userX', 'email': X + '@e.com', 'displayName': X}
def ok(n, v, i=''): print(('PASS ' if v else 'FAIL ') + n, '' if v else i, flush=True); v or fails.append(n)
code = re.search(r'name="build" content="(\w+)"', urllib.request.urlopen(U).read().decode())[1]; MOD = '' if code == 'dev' else f'b/{code}/'
hand0 = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../test/fixtures/save-db0ab08.json')))['hands'][0]
class Dev:
    def __init__(d, b, uid):
        d.down = ''; d.er = []; d.c = b.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True, locale='zh-TW', user_agent=UA); S.attach(d.c, lambda: d.down)
        d.c.route(re.compile('https://apis.google.com/.*'), lambda r: r.abort()); d.c.add_init_script(f"if(!localStorage.getItem('seeded')){{localStorage.setItem('seeded','1');localStorage.setItem({json.dumps(AUTH_KEY)},{json.dumps(json.dumps(auth_user(uid)))})}}")
        d.g = d.c.new_page(); d.g.on('pageerror', lambda e: d.er.append(str(e))); d.g.goto(U); d.ready('title')
    def ready(d, s): d.g.wait_for_function("s=>window.__mj&&__mj.screen()===s", arg=s, timeout=15000)
    def go(d, s, p=None): d.g.evaluate("([s,p])=>__mj.go(s,p||{})", [s, p]); d.g.wait_for_timeout(700)
    def js(d, code): return d.g.evaluate("async m=>{const T=await import(new URL(m+'js/store.js',document.baseURI)),A=await import(new URL(m+'js/ui/account.js',document.baseURI)),P=await import(new URL(m+'js/progress.js',document.baseURI));" + code + "}", MOD)
    def wait(d, f, s=20):
        t = time.time()
        while time.time() - t < s:
            try:
                if f(): return True
            except Exception: pass
            d.g.wait_for_timeout(150)
        return False
    def link(d): d.go('settings'); d.wait(lambda: d.g.locator('.ac [data-use]').count()); d.g.tap('.ac [data-use]'); return d.wait(lambda: '已同步' in d.g.inner_text('.ac'))
    def safe(d): return d.g.evaluate("()=>!window.__xss&&!document.querySelector('img[src=x],img[onerror],img:not([src])')")
with sync_playwright() as p:
    b = p.chromium.launch()
    # 1. 帳號名字、玩家名字、牌譜內容帶程式碼；數字與型別亂掉
    now = int(time.time() * 1000); bad = {**hand0, 'id': 'zz-1', 't': now, 'venue': X, 'seats': [X, X, '__proto__'], 'mode': X, 'result': {**hand0['result'], 'type': X}}
    worse = [{**hand0, 'id': f'zz-{i}', 't': now + i, **o} for i, o in enumerate([{'judges': X, 'result': None}, {'seats': None, 'params': {}}, {'points': X, 'delta': None, 'judges': [None, 5, {'step': 'a', 'grade': X, 'tags': [X]}]}, {'actions': [{'seat': 9, 'action': {'t': X}}, None], 'handNo': X}, {'t': X}, {'result': {'type': 'ron', 'winners': [{'seat': X, 'tai': X, 'items': [{'id': X, 'name': X, 'tai': X}], 'pays': X}], 'loser': X}}], 2)]
    evil = {'v': 1, 'xp': 5000, 'stats': {'hands': 1e300, 'wins': X, 'maxTai': 1e300}, 'career': {'yard': {'marks': 7, 'stars': 99, 'best': X, 'bestScore': X, 'plays': X}, X: {'stars': 3}}, 'achievements': {X: 5, 'tutorial': 1}, 'seen': {'chars': [X, 'constructor'], 'terms': [X], 'reviews': [X], 'bosses': [X]}, 'drills': {X: {'n': 5, 'ok': 9}, 'tai': {'n': X, 'ok': -5}}, 'flags': {'tutorialDone': True}, 'regs': {'name': X, 'back': X, 'skin': X, 'title': 999, 'stake': [-1, X], 'drill.tai': [99, 1], 'owed.' + X: True}, 'at': {k: now * 2 for k in ['name', 'back', 'skin', 'title', 'stake', 'drill.tai']}}
    S.seed('userX', 'mahjong', 'progress', {'gen': 'g1', 'save': json.dumps(evil), 'index': json.dumps({'c1': [1, now, now], 'c2': [6, now, now], 'c3': X, 'a/b': [1, now, now]}), 'marks': '{}', 'trash': json.dumps({'../../data/progress': 1, 'old': 1})})
    S.seed('userX', 'mahjongHands', 'c1', {'gen': 'g1', 'data': json.dumps([bad])}); S.seed('userX', 'mahjongHands', 'c2', {'gen': 'g1', 'data': json.dumps(worse + [None, 5, X, {'id': '~save', 'params': {}, 'actions': []}])})
    d = Dev(b, 'userX'); ok('雲端內容亂掉仍能連結', d.link(), d.g.inner_text('.ac')); ok('帳號名字原樣顯示、不會執行', d.safe() and '<img' in d.g.inner_text('.ac'))
    for s in ['title', 'career', 'free', 'drill', 'log', 'wardrobe', 'rules', 'settings']: d.go(s); ok(f'{s} 打得開', d.g.evaluate('__mj.screen()') == s and d.safe() and len(d.g.inner_text('#screen')) > 10, d.er[-2:])
    for t in ['skin', 'title', 'ach']: d.go('wardrobe', {'tab': t}); ok(f'收藏 {t}', d.g.evaluate('__mj.screen()') == 'wardrobe' and d.safe())
    ids = d.js("return await T.handIds()"); ok('壞牌譜收得下來', len(ids) >= 2, ids)
    d.js("T.update(x=>{x.name='<img src'})")
    for i in ids: d.go('title'); d.go('replay', {'id': i}); ok(f'壞牌譜 {i} 不會卡死', d.g.evaluate('__mj.screen()') in ('replay', 'title', 'log') and d.safe(), d.g.evaluate('__mj.screen()'))
    d.go('title'); d.go('report', {}); ok('檢討頁', d.safe()); d.go('title'); d.go('table', {'mode': 'free', 'seats': ['ming', 'grandma', 'meiling'], 'hands': {'type': 'hands', 'n': 1}}); ok('牌桌照常開局', d.wait(lambda: d.g.evaluate("!!__mj.state()?.ask"), 60) and d.safe()); d.go('title')
    ok('沒有未處理的錯誤', not d.er, d.er[:4]); ok('沒有碰到麻將以外的路徑', all(re.match(r'^users/userX/(mahjong/progress|mahjongHands/[\w-]*)$', x) for x in S.paths), [x for x in S.paths if 'mahjong' not in x][:3]); d.c.close()
    # 2. 閒置：標題、設定、牌桌都不連線；切出去再回來最多讀一次
    d = Dev(b, 'userA'); d.js("P.onDrill({kind:'wait',correct:true})"); ok('連結', d.link()); d.go('title'); d.g.wait_for_timeout(36000); r, w = S.reads, S.writes; d.g.wait_for_timeout(40000); ok('閒置 40 秒讀寫都是 0', (S.reads - r, S.writes - w) == (0, 0), (S.reads - r, S.writes - w))
    e = Dev(b, 'userA'); e.link()
    # 3. 在牌桌上時別台按清除：不打斷、不一直去問雲端；離開牌桌才清空
    d.go('table', {'mode': 'free', 'seats': ['ming', 'grandma', 'meiling'], 'hands': {'type': 'hands', 'n': 4}}); d.wait(lambda: d.g.evaluate("!!__mj.state()?.ask"), 60); e.go('settings'); e.g.tap('[data-clear]'); e.g.wait_for_timeout(400); e.g.tap('.confirm [data-y]'); e.wait(lambda: S.save('userA')['xp'] == 0); e.c.close()
    d.js("await A.sync()"); r = S.reads; d.g.wait_for_timeout(45000); ok('牌桌上等離開時不連線', S.reads == r, S.reads - r); ok('牌局沒被打斷', d.g.evaluate("__mj.screen()") == 'table' and d.g.evaluate("!!__mj.state().ask") and d.js("return T.data().xp") > 0); d.go('title'); ok('離開後跟著清空', d.wait(lambda: d.js("return T.data().xp") == 0, 30))
    # 4. 額度用完：收到一次就停，切換畫面、做題都不再連；手動可以試；恢復後補上
    S.deny = (429, 'RESOURCE_EXHAUSTED'); d.js("P.onDrill({kind:'wait',correct:true}); await A.sync()"); d.go('settings'); ok('額度用完有說明', d.wait(lambda: '免費額度' in d.g.inner_text('.ac'), 40), d.g.inner_text('.ac')); n = len(S.paths)
    for i in range(4): d.js("P.onDrill({kind:'wait',correct:true}); T.putHand"); d.g.evaluate("()=>{for(const v of [true,false]){Object.defineProperty(document,'hidden',{value:v,configurable:true});document.dispatchEvent(new Event('visibilitychange'))}dispatchEvent(new Event('online'))}"); d.go('title'); d.g.wait_for_timeout(3500); d.go('settings')
    ok('額度用完後不再連線', len(S.paths) == n, len(S.paths) - n); S.deny = None; d.g.tap('.ac [data-sync]'); ok('恢復後手動同步補上', d.wait(lambda: S.save('userA')['drills']['wait']['n'] == 5), S.save('userA')['drills'])
    ok('全程沒有錯誤', not d.er, d.er[:3]); ok('只碰自己的資料', not S.bad, S.bad[:3]); b.close()
print('失敗', fails); sys.exit(bool(fails))
