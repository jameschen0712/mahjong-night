# 整合規格（第二階段）

檔案：`index.html` `style.css` `js/game.js`（牌局流程控制，不碰 DOM）`js/store.js`（存檔）`js/ui/*.js`（畫面）。

## 牌局控制 js/game.js
- `createMatch({players:[null,{id,style,level}×3], hands, opts, seed})`：連續多局、累計點數、連莊、名次；事件逐一 await 給 UI 播動畫，再輪到下一步。
- **保險絲**：每個動畫 await 有上限時間；電腦決策丟錯時改用安全的預設動作（pass 或打摸到的牌）；分頁切走再回來、連點、快速切頁都不能卡住或重複出牌。每次出牌用遞增的 turn token 防重入。
- 自動存檔：每個動作後把 {match, s, log} 存起來，重新整理或關掉再開能從原處繼續。
- 每局結束寫入牌譜（seed＋action 序列＋judges），能用引擎完整重播。

## 牌桌畫面（最重要，手機直式 390x844 優先，也要支援 360x640、橫式與桌機）
- 自己的手牌要大、好點：16–17 張直式排成兩排（每張約 40px 寬以上），可在設定改單排；剛摸的牌分開放。點一下抬起（顯示打出後的聽牌／進張），再點一下打出；設定可改單擊打出；也能往上滑打出。
- 吃碰槓胡按鈕出現在手牌正上方，拇指好按，胡最醒目，「過」固定同一位置；多種吃法直接列出牌組圖，一次點擊完成。沒有可選動作時不出現。
- 牌河四家依方位擺，剛打的牌要明顯標示；被吃碰的牌變淡。吃碰組清楚。花牌縮小但看得到數量。中央顯示圈風、第幾局、連莊、剩餘張數、輪到誰。
- 對手頭像、點數、門風；聽牌推測不可洩漏真實資訊。
- 決策後即時輕量回饋（good 連擊），不打斷節奏；「教練」按鈕給提示；每局結束的結算頁：台數明細、點數移動、所有人攤牌、本局最關鍵的 1–3 個失誤與原因、「從這裡重打」、「下一局」（大按鈕，固定在下方）。
- 節奏：電腦每手 350–700ms，設定有 1x/2x/瞬間；沒我的事時自動快轉。
- 盡量減少跳頁：檢討、設定、角色資訊都用牌桌上的抽屜，不離開牌局。

## 其他畫面
標題（繼續／生涯／自由桌／特訓／牌譜／設定）、新手教學、生涯地圖、劇情對話（可跳過）、特訓場、牌譜與逐步重播、弱點報告、成就、解鎖換裝、規則與台數表、匯出／匯入備份。
每一頁都有返回；離開進行中的牌局會自動保留。

## 自動測試鉤子
`window.__mj = {version, screen(), state(), legal(), act(action), autoplay(on), speed(x), errors:[]}`；全域錯誤收進 errors。`?debug=1` 才顯示除錯資訊。

## 分工（骨架 js/store.js、js/ui/app.js 已由統籌寫好，可小改但要相容並在回報註明）
- **牌桌組**：`index.html`（#app #sheets #toast、載入 main.js）`js/main.js` `style.css`（共用 tokens、.btn .icon-btn .top .sheet .row 等共用元件＋標題以外的共通排版）`js/game.js` `js/ui/table.js`（可拆 table-*.js、table.css）`js/ui/result.js` `test/game.test.js`、`window.__mj`。**先在 10 分鐘內交出 index.html、main.js、style.css 的共用元件**，頁面組在等。
- **頁面組**：`pages.css` 與 `js/ui/{title,career,story,free,drill,log,replay,report,settings,rules,tutorial,wardrobe}.js`、`js/progress.js`（經驗值、星數、成就、stat 計數，純邏輯可測）`test/progress.test.js`。
- 牌桌進入點：`go('table', {mode:'career'|'boss'|'free'|'retry', venue, seats:[charId×3], hands:{type:'round'|'hands', n}, resume:true?, retry:{handId, step}?})`；續玩 `go('table',{resume:true})`（讀 data().match）。
- 牌譜 record：`{id, t, mode, venue, seats:[charId×3], params:{newHand 的參數}, actions:s.log, judges:[{step(actions 索引), type, grade, score, title, why, best}], result, points:[4]（局後）, delta:[4], hands0}`。牌桌組寫入（store.putHand），頁面組讀取。
- progress.js：`onDecision(judge, ms)`→ `{xp, combo}`；`onHand(record, finalState)`→ `{xp, unlocked:[成就], levelUp}`；`onMatch({mode, venue, points, rank, avgScore, bossBeaten})`→ `{stars, unlockedVenue, story:'after'|null, xp, unlocked, levelUp}`；`rankTitle(level)`。牌桌組在對應時機呼叫並把回傳值顯示出來。
- 整場結束由牌桌組顯示總結（名次、星數、經驗、解鎖），按鈕：下一步（有劇情先 `go('story',{venue, part:'after'})`）／再來一場／回地圖。
- story：`go('story',{part:'prologue'|'before'|'boss'|'after'|'ending', venue, next:{name,params}})` 播完或跳過後 replace 到 next。
- drill：`go('drill',{kind?, leaks?})`。replay：`go('replay',{handId, step?})`，頁內「從這裡重打」→ `go('table',{mode:'retry', retry:{handId, step}})`。重打不計經驗與戰績，結束後顯示與原本的比較。
- 牌面用 `mountSprite()` 一次後 `tileFace(kind)`。場景與頭像 SVG 很大，只在需要時產生並快取字串。

## 存檔耐用度（js/store.js）
- 讀檔一律經 `clean()`：型別不對用預設值、舊版缺欄位補上、損毀的進行中牌局丟棄；JSON 壞掉時改讀 `tingpai-night-v1-bak`（上次正常開啟時的備份，不含牌局）。
- localStorage 滿了或被禁用 → 進度改存 IndexedDB（id `~save`），下次開啟以較新者為準；兩者都不行才只留在記憶體並提示玩家。
- 牌譜只留最新 `MAX_HANDS`（300）局，約 2MB。續玩時 `repair(m)` 檢查 144 張牌是否完好，壞了先重播紀錄救回，不行就保留點數重發這局。
