"""假的 Google 登入與 Firestore REST：用 Playwright 攔截真的 vendor/firebase.js 打出去的請求，資料放在記憶體。"""
import json, re, time, base64
KEY = 'AIzaSyDzJCM-K8KSMmz1qbocRBXvS6yTt_dx3Ng'; ROOT = 'projects/poker-trainer-2723a/databases/(default)/documents/'
CORS = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'content-type': 'application/json'}
b64 = lambda o: base64.urlsafe_b64encode(json.dumps(o).encode()).decode().rstrip('=')
USERS = {u: {'uid': u, 'email': f'{u}@example.com', 'displayName': n} for u, n in [('userA', '林小華'), ('userB', '陳大文')]}
norm = lambda t: t.rstrip('Z').rstrip('0')
def token(u): return f"{b64({'alg': 'none'})}.{b64({'sub': u, 'user_id': u, 'iat': int(time.time()), 'exp': int(time.time()) + 3600})}.x"
def auth_user(u):
    """瀏覽器裡已登入的樣子（和撲克練習室登入後存的一樣）"""
    x = USERS[u]; return {**x, 'emailVerified': True, 'isAnonymous': False, 'providerData': [{'providerId': 'google.com', **x}], 'stsTokenManager': {'refreshToken': 'r-' + u, 'accessToken': token(u), 'expirationTime': int(time.time() * 1000) + 3500000}, 'createdAt': '1700000000000', 'lastLoginAt': '1700000000000', 'apiKey': KEY, 'appName': '[DEFAULT]'}
AUTH_KEY = f'firebase:authUser:{KEY}:[DEFAULT]'
# 登入視窗要靠 Google 的 gapi 與 iframe 傳話：做一個最小的替身，選好帳號時由測試呼叫 __pick
GAPI = '''window.gapi={load:(n,o)=>o.callback(),iframes:{CROSS_ORIGIN_IFRAMES_FILTER:1,getContext:()=>({open:(o,cb)=>cb({restyle:async()=>{},ping:async f=>f(),send:(t,m,f)=>setTimeout(()=>{try{f([{webStorageSupport:true}])}catch{}},5),register:(n,f)=>{window.__pick=id=>f({authEvent:{type:'signInViaPopup',eventId:id,urlResponse:'http://localhost/?code=x',sessionId:'s',postBody:null,tenantId:null}})}})})}};for(const k in window)if(/^__iframefcb/.test(k))window[k]();'''
class Server:
    def __init__(s): s.pick = 'userA'; s.docs = {}; s.paths = []; s.ver = 0; s.reads = s.writes = 0; s.deny = None; s.bad = []
    def seed(s, uid, coll, id, fields): s.docs[f'users/{uid}/{coll}/{id}'] = ({k: {'stringValue': v} for k, v in fields.items()}, s.now())
    def now(s): s.ver += 1; return f'2026-01-01T00:00:00.{s.ver:06d}Z'
    def field(s, path, k): d = s.docs.get(path); return d and json.loads(d[0][k]['stringValue'])
    def save(s, uid): return s.field(f'users/{uid}/mahjong/progress', 'save')
    def keys(s, pre): return sorted(k for k in s.docs if k.startswith(pre))
    def attach(s, ctx, down):
        """down()：回傳 '' 正常、'cut' 送不出去、'ack' 寫進去了但收不到回應"""
        def h(route):
            q = route.request; u = q.url
            if q.method == 'OPTIONS': return route.fulfill(status=204, headers=CORS)
            if 'identitytoolkit' in u and '/v1/projects?' in u: return route.fulfill(headers=CORS, body=json.dumps({'projectId': 'poker-trainer-2723a', 'authorizedDomains': ['localhost', '127.0.0.1']}))
            if 'signInWithIdp' in u:   # 登入視窗選好帳號之後
                x = USERS[s.pick]; return route.fulfill(headers=CORS, body=json.dumps({'localId': s.pick, 'idToken': token(s.pick), 'refreshToken': 'r-' + s.pick, 'expiresIn': '3600', 'providerId': 'google.com', 'email': x['email'], 'displayName': x['displayName'], 'rawUserInfo': '{}'}))
            d = down()
            if d == 'cut': return route.abort('internetdisconnected')
            if 'accounts:lookup' in u:
                sub = json.loads(base64.urlsafe_b64decode(json.loads(q.post_data)['idToken'].split('.')[1] + '=='))['sub']; x = USERS[sub]
                return route.fulfill(headers=CORS, body=json.dumps({'users': [{'localId': sub, 'email': x['email'], 'displayName': x['displayName'], 'providerUserInfo': [{'providerId': 'google.com', 'displayName': x['displayName'], 'email': x['email'], 'rawId': sub}]}]}))
            if 'securetoken' in u:
                sub = re.search(r'r-(\w+)', q.post_data)[1]; return route.fulfill(headers=CORS, body=json.dumps({'access_token': token(sub), 'id_token': token(sub), 'refresh_token': 'r-' + sub, 'expires_in': '3600', 'user_id': sub}))
            body = json.loads(q.post_data or '{}'); sub = json.loads(base64.urlsafe_b64decode((q.headers.get('authorization', '') .split('.') + ['e30', ''])[1] + '==')).get('sub')
            def rel(n):
                p = n.split('/documents/')[1]; s.paths.append(p)
                if not p.startswith(f'users/{sub}/'): s.bad.append((sub, p))   # 安全規則：只能碰自己的
                return p
            if s.deny: s.paths.append('denied'); return route.fulfill(status=s.deny[0], headers=CORS, body=json.dumps({'error': {'code': s.deny[0], 'status': s.deny[1], 'message': 'denied'}}))   # 額度用完、權限被拒
            if u.split('?')[0].endswith(':batchGet'):
                out = []
                for n in body['documents']:
                    p = rel(n); s.reads += 1; d0 = s.docs.get(p); t = s.now()
                    out.append({'found': {'name': n, 'fields': d0[0], 'createTime': d0[1], 'updateTime': d0[1]}, 'readTime': t} if d0 else {'missing': n, 'readTime': t})
                return route.fulfill(headers=CORS, body=json.dumps(out))
            if u.split('?')[0].endswith(':commit'):
                for w in body.get('writes', []):
                    n = w.get('delete') or w.get('verify') or w['update']['name']; p = rel(n); c = w.get('currentDocument') or {}; d0 = s.docs.get(p)
                    if 'updateTime' in c and (not d0 or norm(d0[1]) != norm(c['updateTime'])) or c.get('exists') is False and d0: return route.fulfill(status=409, headers=CORS, body=json.dumps({'error': {'code': 409, 'status': 'ABORTED', 'message': 'conflict'}}))
                res = []
                for w in body.get('writes', []):
                    t = s.now(); s.writes += 1
                    if 'delete' in w: s.docs.pop(w['delete'].split('/documents/')[1], None)
                    elif 'update' in w: s.docs[w['update']['name'].split('/documents/')[1]] = (w['update'].get('fields', {}), t)
                    res.append({'updateTime': t})
                if d == 'ack': return route.abort('connectionreset')
                return route.fulfill(headers=CORS, body=json.dumps({'writeResults': res, 'commitTime': s.now()}))
            if u.split('?')[0].endswith(':runQuery'):
                base = u.split('/documents/')[1].split(':runQuery')[0]; coll = body['structuredQuery']['from'][0]['collectionId']; pre = f'{base}/{coll}/'; rel('x/documents/' + pre); t = s.now(); out = []
                for k in s.keys(pre): s.reads += 1; out.append({'document': {'name': ROOT + k, 'fields': s.docs[k][0], 'createTime': s.docs[k][1], 'updateTime': s.docs[k][1]}, 'readTime': t})
                return route.fulfill(headers=CORS, body=json.dumps(out or [{'readTime': t}]))
            s.bad.append(('unknown', u)); return route.fulfill(status=404, headers=CORS, body='{}')
        ctx.route(re.compile(r'https://(firestore|identitytoolkit|securetoken)\.googleapis\.com/.*'), h)
