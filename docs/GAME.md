# 《聽牌夜》製作規格（統籌定稿）

台灣十六張麻將單人遊戲（玩家＋3 個電腦）。目標：手機直式打開就想一直玩，同時真的變強。**最重要：一定要能從頭玩到尾，任何操作都不卡死。** 介面為台灣繁體中文，**不使用 emoji**。純虛擬點數，沒有付費、沒有真錢。
純 ES modules，無建置步驟、無外部依賴，可直接放靜態網站。美術全為程式畫的 SVG／Canvas，聲音全用 WebAudio 合成。全部原創，不得模仿既有角色、作品、歌曲、品牌。

## 美術方向
台灣夜晚的牌桌：麻將桌絨布、鎢絲燈、鐵窗、茶几上的茶與瓜子、窗外霓虹。平面插畫＋兩階賽璐珞陰影，粗深色外框線（#1a1420，200 單位圖約 4 單位粗），暖燈左上打光、冷色霓虹右側描邊。
色票：夜 #12141f、深靛 #1f2440、桌布綠 #1c6b57、燈黃 #ffb84d、霓虹紅 #ff4f5e、青 #35c9b8、奶油 #fff3dc、線 #1a1420。每個場景有主色但屬同一家族。要像「畫」出來的，不能像幾何圖形拼湊或範本網頁。

## 場景 venues（id）與魔王
1 yard 阿嬤家客廳（鎢絲燈黃、碎花窗簾、神桌紅光、藤椅）魔王 grandma
2 market 收市後的菜市場（帆布棚、燈泡串、菜籃、冰塊）魔王 butcher
3 temple 廟口榕樹下（燈籠紅、榕樹鬚根、石桌、香爐煙）魔王 uncle
4 train 末班夜車（車廂青藍、窗外流動燈火、折疊桌）魔王 conductor
5 tower 頂樓招待所（深紫金、落地窗夜景、紅木麻將桌）魔王 madam

## 角色 characters（id）
| id | 名字 | 身分外型 | 風格 | 難度 | 場景 |
|---|---|---|---|---|---|
| ming | 阿明 | 表弟，大學生，瀏海、連帽衣、耳機掛脖子 | rush 亂衝 | easy | yard |
| meiling | 美玲姨 | 阿姨，50 歲、大波浪捲髮、花上衣、愛笑 | caller 愛吃碰 | easy | yard |
| hao | 小豪 | 國小老師，30 歲、襯衫眼鏡、緊張流汗 | safe 膽小 | easy | yard |
| grandma | 阿嬤 | 75 歲、銀白包頭、玉鐲、老花眼鏡、慈祥但眼神銳利 | balanced | mid | yard 魔王 |
| fish | 魚販阿水 | 45 歲、黝黑、防水圍裙、毛巾綁頭 | rush | mid | market |
| flower | 花店小菊 | 28 歲、麻花辮、綠圍裙、耳後夾花 | big 做大牌 | mid | market |
| butcher | 豬肉榮 | 50 歲、光頭壯漢、粗眉、金項鍊 | big | mid | market 魔王 |
| monkey | 猴哥 | 40 歲、瘦、舞獅教練、挑眉、紅背心 | caller | mid | temple |
| nurse | 護理長 | 48 歲、短髮、針織外套、冷靜 | safe | mid | temple |
| uncle | 廟公 | 70 歲、長白鬍、唐裝、瞇眼笑 | safe | hard | temple 魔王 |
| coder | 工程師 Ray | 32 歲、黑框眼鏡、格子衫、面無表情 | balanced | hard | train |
| singer | 歌手雪莉 | 38 歲、短紅髮、皮衣、煙嗓感 | big | hard | train |
| conductor | 列車長 | 52 歲、制服帽、八字鬍、懷錶 | balanced | hard | train 魔王 |
| madam | 沈夫人 | 60 歲、墨綠旗袍、白髮盤起、玉簪、氣場最強 | balanced（最強） | hard | tower 魔王 |
其餘座位由已登場角色混搭。

## 規則（台灣 16 張，統一依此；細節由規則組查證後寫入 docs/RULES.md）
- 144 張含 8 花。莊家 17 張、閒家 16 張，補花從牌尾補。牌牆剩 16 張時流局。座位 0=玩家，出牌順序 0→1→2→3（1 在玩家右邊＝下家，2 對面，3 左邊＝上家）。
- 只能吃上家；碰、明槓、暗槓、加槓；加槓可被搶槓。優先：胡 > 碰/槓 > 吃。預設一炮多響（opts.multiRon=true；false 為截胡，由放槍者下家起最近者胡）。過水：放棄胡後，到自己下次摸牌前不能放槍胡。
- 莊家胡或流局連莊，否則下莊。計分：底＋台×每台；自摸三家付、放槍一家付；莊家台與連 N 拉 N（合計 2N+1）只在莊家參與的那筆付款計。預設底 100、每台 20（opts.base, opts.unit）。
- 台：莊家1、連N拉N 2N、門清1、自摸1（門清自摸共3）、搶槓1、槓上開花1、海底撈月1、河底撈魚1、獨聽(邊/嵌/單吊)1、平胡2、圈風1、門風1、三元牌各1、正花1、花槓2、全求人2、半求人1、三暗刻2、四暗刻5、五暗刻8、碰碰胡4、小三元4、大三元8、小四喜8、大四喜16、混一色4、清一色8、字一色16、嚦咕嚦咕8、八仙過海8、七搶一8、天胡24、地胡16。互斥關係寫清楚。

## 模式
- 生涯：每場景先打「一圈」（東風圈，每人至少做莊一次；提供「快速：4 局」）；最多 3 星（打完／決策分達標／名次前二）。2 星可挑戰魔王桌（魔王＋2 人，4 局，點數高於魔王即勝）。輸了可重來，無懲罰。
- 自由桌：自選 3 個對手、局數、底台、規則。
- 特訓場：何切（該打哪張）、聽牌（聽哪幾張）、算台、防守（哪張安全）。
- 牌譜：每局紀錄、逐步重播、檢討、「從這裡重打」；弱點報告。
- 每個決定給分 good=100 ok=85 minor=45 bad=0；連續 good/ok 累積「手感」連擊；用決策給經驗值，不看輸贏。升級解鎖牌背、桌布、稱號。沒有每日登入。
- 牌桌輔助（可關）：聽牌提示（聽什麼、剩幾張、幾台）、教練提示按鈕、安全牌標示。

## 介面約定（各組只能改自己的檔案）
### 規則組：`js/engine.js` `js/score.js` `docs/RULES.md` `test/engine.test.js` `test/score.test.js` `tools/fuzz.mjs`
- `newHand({dealer, round, streak, seed, opts, wall?})`→ state `s`（純 JSON 可序列化；同 seed＋同 action 序列可完全重現；wall 可指定牌序供教學）。round 圈風 0-3。
- `s`: `{phase:'turn'|'claim'|'end', turn, dealer, round, streak, hands:[ids×4], drawn:id|null, melds:[[{type:'chi'|'pong'|'kong'|'ankong'|'addkong', tiles:[ids], from, claimed}]×4], flowers:[ids×4], rivers:[[{id, claimed?:bool, tsumogiri:bool}]×4], left:剩餘可摸張數, last:{id,from}, log:[{seat, action}], opts, result}`
- `legal(s, seat)`→ action 陣列（無事可做＝[]）。action：`{t:'discard',id}` `{t:'tsumo'}` `{t:'ankong',kind}` `{t:'addkong',id}` `{t:'ron'}` `{t:'pong',ids:[2]}` `{t:'kong'}` `{t:'chi',ids:[2]}` `{t:'pass'}`
- `pending(s)`→ 目前還要回應的座位陣列。`act(s, seat, action)`→ 回傳事件陣列並原地更新 s；事件：`{e:'deal'|'flower'|'draw'|'discard'|'chi'|'pong'|'kong'|'ankong'|'addkong'|'ron'|'tsumo'|'exhaust', seat, ...}`（claim 階段收齊所有回應才結算）。不合法 action 丟錯且不改變 s。`start(s)`→ 開局發牌與補花事件。
- `view(s, seat)`→ 只含該座位看得到的資訊（別人手牌只有張數），電腦與教練一律只能吃 view。view 另含 `seat, hand, seatWind, roundWind`。
- `result`: `{type:'ron'|'tsumo'|'exhaust', winners:[{seat, tai, items:[{id,name,tai}], winId}], loser, delta:[4]}`。`nextHand(s)`→ `{dealer, round, streak}`。
- `score.js`: `score({hand(含胡的那張), melds, flowers, winId, tsumo, seatWind, roundWind, isDealer, streak, waits, flags:{robKong,afterKong,lastTile,heaven,earth}})`→ `{tai, items}`（取最高台的拆法；莊家/連莊台由付款時另加並標示）。`isWin(ids, meldCount)`。`payments(...)`。
### AI 組：`js/hand.js` `js/bot.js` `js/coach.js` `js/drills.js` `test/{hand,bot,coach,drills}.test.js` `tools/arena.mjs`
- hand.js：`shanten(counts34, meldCount)`（16 張制：5 面子＋1 對；0=聽牌、-1=胡，並涵蓋嚦咕嚦咕）、`waits(counts34, meldCount)`→kind[]、`ukeire(counts34, meldCount, seen34)`→ `{shanten, kinds:[{k,left}], total}`、`discards(view)`→每張可打牌的 `{kind, shanten, total, kinds}` 排序。需要快（手機 discards < 30ms）。
- bot.js：`decide(view, legalActions, {style, level, random})`→ action（styles: rush caller safe balanced big；levels: easy mid hard）。
- coach.js：`advise(view, legalActions)`→ `{best:action, options:[{action, value, label, why}], danger?}`；`judge(view, legalActions, action)`→ `{grade:'good'|'ok'|'minor'|'bad', score, best, title, why}`；`tenpai(view)`→ `[{discard?, waits:[{k,left,tai}]}]`；`danger(view)`→ `{kind:0..1}`；`weakness(records)`→ `{n, byType:[{key,label,n,err}], leaks:[{id,title,detail,count,rate,drill}], trend, style}`（record = `{t, judges:[{type,grade,...}], result, seat:0}`）。
- drills.js：`next(kind,{level,leaks,random})`，kind 'discard'|'wait'|'tai'|'defense' → `{id,kind,title,prompt,hand:[ids],melds?,rivers?,flowers?,info?,options:[{id,label,tile?}],multi:bool,answer:[id],best,explain,seconds}`。
### 角色組：`js/art/characters.js`：`portrait(id, mood='idle', {flip})`（viewBox 0 0 200 200 半身、透明底、mood: idle think happy angry shock win；class `.eyes` `.body`）；`fullArt(id)` 5 位魔王 viewBox 0 0 400 560
### 場景組：`js/art/scenes.js`：`scene(venueId)` viewBox 0 0 900 1600 preserveAspectRatio="xMidYMid slice"；`thumb(venueId)` 400x220；`titleArt()` 900x1600；`logo()`《聽牌夜》字標；`tableSkin(skinId)` viewBox 0 0 600 820 preserveAspectRatio="none"，8 款 classic yard market temple train tower jade ink；class `.lamp .neon .drift`
### 牌面組：`js/art/tiles-art.js`：`tileFace(kind,{w?})`（viewBox 0 0 60 80，正面）、`tileBack(backId)`、`tileSide(backId)`（別家立牌的背／側）、`icon(name)`（home career table drill book chart gear sound mute music back close star starEmpty lock play replay crown flame trophy dealer hint eye fast next help wind）、`BACKS`(id,name,unlockLevel)、`SKINS`(id,name,unlockLevel)、`badge(level)`、`dice(n)`
### 聲音組：`js/audio.js`：`unlock() sfx(name,{pan,gain,pitch}) music(venueId|'title'|'boss'|'drill'|null) tension(0..1) setVolumes({music,sfx}) suspend() resume()`。sfx：shuffle build dice draw discard sort chi pong kong flower ron tsumo lose exhaust turn good combo bad star level unlock tap open close tick timeup heartbeat boss reveal tenpai coin
### 劇情組：`js/content.js`：`VENUES CHARS LINES STORY TITLES ACHIEVEMENTS LINEUPS TIPS TUTORIAL GLOSSARY`；LINES[id][event]：greet chi pong kong tenpai win tsumo lose bigwin dealtIn exhaust taunt idle bossIntro bossWin bossLose
### 特效組：`js/fx.js` `fx.css` `tools/fx-demo.html`：全部回傳 Promise，`speed(x) skip()`，支援 prefers-reduced-motion：`buildWall(el) dealTiles(fromEl,toEls,html) draw(fromEl,toEl,html) discard(fromEl,toEl,html) claim(els,toEl,kind) callout(seatEl,'吃'|'碰'|'槓'|'補花'|'聽'|'胡'|'自摸') winReveal(el) taiList(el,items) shake(level) burst(el,kind) confetti() banner(text,kind) countUp(el,a,b) pointsTo(fromEl,toEl,n) combo(n) speech(seatEl,text) starReveal(els) ambient(venueId,canvas)`
### 整合組（第二階段）：`index.html style.css js/ui/* js/store.js js/game.js`

## 規則（工作紀律）
- 全站載入（gzip 前）控制在 900KB 內。手機 60fps：動畫只用 transform/opacity，SVG 少用 filter。
- 不要 git commit、不要 push、不改別組檔案（發現別組問題就寫在回報）、不再開子 AI。測試用自己的 port 與 /tmp 自己的子資料夾。只關閉自己啟動的程式（記下 PID，不要用 pkill/killall 依名稱關）。機器只有 2 核心，長時間模擬請控制在每次 3 分鐘內。
- Playwright（python）與 Chromium 可用。美術一定要自己截圖看、至少改三輪，直到真的好看。
