// 《聽牌夜》劇情與內容總入口
// 台詞在 content-lines.js、劇情在 content-story.js、教學與百科在 content-learn.js，整合時只需匯入本檔。
//
// ===== 成就計數 stat 清單（整合組請累計在存檔，值 >= goal 即解鎖；goal 省略＝1）=====
//   hands           打完的局數（任何模式的完整一局，含流局）
//   wins            胡牌次數（含自摸）
//   tsumoWins       自摸次數
//   goodDecisions   評為 good 的決定總數
//   bestCombo       手感連擊最高紀錄（取最大值，不是累加）
//   cleanHands      一局內至少 5 個決定、且沒有 minor 或 bad 的局數
//   safeStreak      連續沒放槍的局數，取歷史最長（取最大值）
//   foldSaves       沒聽牌時面對有人聽牌，該局沒放槍而結束的局數（以重播時的真實手牌判斷）
//   goodLoss        自己沒胡、但該局決策平均 >= 90 的局數
//   wideWaits       聽牌時有效剩餘張數 >= 6 的局數（每局最多計 1）
//   skipClaim       可吃或可碰時選擇過，且評為 good 的次數
//   menqingWins     門清胡牌次數
//   maxTai          單次胡牌最高台數（取最大值）
//   flushWins       混一色或清一色胡牌次數
//   pongpongWins    碰碰胡次數
//   liguWins        嚦咕嚦咕次數
//   robKongWins     搶槓胡次數
//   lastTileWins    海底撈月或河底撈魚次數
//   kongDrawWins    槓上開花次數
//   drillsCorrect   特訓場答對題數
//   drillStreak     特訓場連續答對最高紀錄（取最大值）
//   drillKinds      做過的特訓種類數（最多 4）
//   reviews         看完整局檢討或重播到底的次數
//   retries         使用「從這裡重打」的次數
//   retryBetter     重打後該局決策平均比原本高的次數
//   tutorialDone    完成教學＝1
//   bossesBeaten    打贏過的不同魔王數（最多 5）
//   totalStars      生涯總星數（最多 15）
//   storyDone       看到結局＝1
//   rematchWins     同一位魔王輸過之後再打贏的次數
//   opponentsMet    同桌過的不同角色數（最多 14）
//   glossaryRead    看過的不同詞條數
//   exhausts        流局次數
//   grandmaDishes   輸給阿嬤魔王桌的次數（隱藏成就用）
//   slowThink       單一決定想超過 60 秒，而且評為 good 的次數（隱藏成就用）
export { LINES, LINE_EVENTS } from './content-lines.js';
export { STORY } from './content-story.js';
export { TUTORIAL, TIPS, GLOSSARY } from './content-learn.js';

// targetScore＝第二顆星的決策平均分；rounds＝正式打幾圈；hands＝「快速」局數；bossHands＝魔王桌局數
export const VENUES = [
  { id: 'yard', name: '阿嬤家客廳', subtitle: '第一夜・三缺一', desc: '鎢絲燈、藤椅、嗑不完的瓜子。大家嘴上讓你，手上可沒有。',
    boss: 'grandma', targetScore: 60, rounds: 1, hands: 4, bossHands: 4, music: 'yard', skin: 'yard', accent: '#ffb84d' },
  { id: 'market', name: '收市後的菜市場', subtitle: '第二夜・砧板旁', desc: '燈泡串底下打牌，速度快、聲音大。先學會在吵鬧裡看清楚牌河。',
    boss: 'butcher', targetScore: 64, rounds: 1, hands: 4, bossHands: 4, music: 'market', skin: 'market', accent: '#ff8a4c' },
  { id: 'temple', name: '廟口榕樹下', subtitle: '第三夜・話說一半', desc: '石桌很涼，對手很穩。這裡贏的關鍵，是知道什麼時候不要衝。',
    boss: 'uncle', targetScore: 68, rounds: 1, hands: 4, bossHands: 4, music: 'temple', skin: 'temple', accent: '#ff4f5e' },
  { id: 'train', name: '末班夜車', subtitle: '第四夜・對號入座', desc: '窗外燈火一直退，牌局準時發車。每個對手都會算，你也要會。',
    boss: 'conductor', targetScore: 72, rounds: 1, hands: 4, bossHands: 4, music: 'train', skin: 'train', accent: '#35c9b8' },
  { id: 'tower', name: '頂樓招待所', subtitle: '第五夜・絨布盒', desc: '整座城市在腳下，桌上只有洗牌聲。缺了四十年的那張牌，就在這裡。',
    boss: 'madam', targetScore: 76, rounds: 1, hands: 4, bossHands: 4, music: 'tower', skin: 'tower', accent: '#b58cff' },
];

// tell＝對手打法提示（照電腦風格寫，可在對手資訊卡顯示）
export const CHARS = [
  { id: 'ming', name: '阿明', job: '大學生表弟', style: 'rush', level: 'easy', bio: '期末報告還沒寫，牌倒是洗得很熟。相信速度可以解決一切問題。', tell: '一路往前衝，很少防守。自己先聽牌，常常等得到他送牌。' },
  { id: 'meiling', name: '美玲姨', job: '家族氣氛組長', style: 'caller', level: 'easy', bio: '笑聲比牌聲大。家裡大小事都知道，連你還沒說的也知道。', tell: '看到就想吃碰。攤在桌上的牌越多，越好猜她在等什麼。' },
  { id: 'hao', name: '小豪', job: '國小老師', style: 'safe', level: 'easy', bio: '來還梯子，結果被留下來打牌。隨身帶手帕和一本錯題筆記。', tell: '有人快胡就縮起來。他忽然打沒出現過的中間牌，代表他也想胡了。' },
  { id: 'grandma', name: '阿嬤', job: '一家之主', style: 'balanced', level: 'mid', bio: '煮飯、打牌、看人，三樣都不失手。桌上永遠有熱茶和一句提醒。', tell: '該衝就衝，該收就收。別指望她送牌，把自己的牌效率顧好。' },
  { id: 'fish', name: '阿水', job: '魚販', style: 'rush', level: 'mid', bio: '天沒亮就出門，收攤還有力氣喊聲。做人做牌都講究新鮮。', tell: '聽牌快、牌型小。早點看他的牌河，中段就要小心。' },
  { id: 'flower', name: '小菊', job: '花店老闆', style: 'big', level: 'mid', bio: '說話輕輕的，包花很快，做牌很慢。喜歡把一副牌湊得漂漂亮亮。', tell: '愛做大牌。她一直丟另外兩種花色時，剩下那種就別亂打。' },
  { id: 'butcher', name: '豬肉榮', job: '肉攤第二代', style: 'big', level: 'mid', bio: '嗓門大，心也大。接下爸爸的砧板，也接下爸爸的牌桌位子。', tell: '專挑大台數，手腳比較慢。用小牌搶先胡，他就沒轍。' },
  { id: 'monkey', name: '猴哥', job: '舞獅教練', style: 'caller', level: 'mid', bio: '坐著也像在樁上。講話有鼓點，出牌有花招，腰偶爾會抗議。', tell: '吃碰很積極，節奏一下就被他帶走。他手牌剩很少時，開始防守。' },
  { id: 'nurse', name: '護理長', job: '大夜班守護者', style: 'safe', level: 'mid', bio: '再急的場面都能一件一件處理好。隨身有外套、水壺和冷靜。', tell: '重防守，很少放槍。別只等她出牌，靠自己多摸、多留進張。' },
  { id: 'uncle', name: '廟公', job: '榕樹下的說書人', style: 'safe', level: 'hard', bio: '話永遠只講一半，另一半要你自己猜。知道的事比鬍子還長。', tell: '危險牌幾乎不打。他要是開始打生張，十之八九已經準備好了。' },
  { id: 'coder', name: 'Ray', job: '工程師', style: 'balanced', level: 'hard', bio: '面無表情，內心其實很熱鬧。相信每個決定都該留下紀錄。', tell: '很會算進張，攻守切換快。聽牌要聽得寬，不要賭他算錯。' },
  { id: 'singer', name: '雪莉', job: '夜場歌手', style: 'big', level: 'hard', bio: '唱完最後一首才開始她的晚上。要嘛不出手，要嘛全場安靜。', tell: '會為了大牌多等幾巡。看她在收哪一種花色，到後面別送那一色。' },
  { id: 'conductor', name: '列車長', job: '末班車負責人', style: 'balanced', level: 'hard', bio: '帽子端正，懷錶準時。爸爸的車他接著開，一分鐘也沒誤點過。', tell: '打法穩定，沒有明顯弱點。少犯一個錯，就是贏他的方法。' },
  { id: 'madam', name: '沈夫人', job: '頂樓的主人', style: 'balanced', level: 'hard', bio: '話很少，茶很燙。手邊有一個從不讓人碰的小絨布盒。', tell: '最強的對手，攻守都準。沒把握就先守，機會好才全力進攻。' },
];
export const CHAR_BY_ID = Object.fromEntries(CHARS.map(c => [c.id, c]));
export const VENUE_BY_ID = Object.fromEntries(VENUES.map(v => [v.id, v]));

// 陣列順序＝座位 1（下家）、2（對家）、3（上家）；魔王固定坐對家
export const LINEUPS = {
  yard: { normal: ['ming', 'meiling', 'hao'], boss: ['ming', 'grandma', 'meiling'] },
  market: { normal: ['fish', 'flower', 'meiling'], boss: ['flower', 'butcher', 'fish'] },
  temple: { normal: ['monkey', 'nurse', 'hao'], boss: ['nurse', 'uncle', 'monkey'] },
  train: { normal: ['coder', 'singer', 'nurse'], boss: ['singer', 'conductor', 'coder'] },
  tower: { normal: ['coder', 'conductor', 'singer'], boss: ['conductor', 'madam', 'singer'] },
  free: ['meiling', 'grandma', 'ming'],
};

export const TITLES = ['剛坐下的', '洗牌小幫手', '認得花色了', '會數眼睛的', '不亂丟字牌', '搭子收集家', '茶水不離手', '牌河觀察員', '進張有感', '客廳常客',
  '懂得放手的', '兩面派', '市場熟面孔', '不急著吃的', '安全牌鑑賞家', '聽牌有準頭', '榕樹下的位子', '算台不扳手指', '拆牌不手軟', '夜車對號座',
  '防守有骨氣', '一眼看河底', '守得住的人', '換聽高手', '輸贏都淡定', '頂樓座上客', '讀桌的人', '阿嬤認證', '留位子的人', '聽牌夜的主人']
  .map((name, i) => ({ level: i + 1, name }));

const A = (id, name, desc, stat, goal = 1, hidden = false) => ({ id, name, desc, stat, goal, ...(hidden && { hidden }) });
export const ACHIEVEMENTS = [
  A('tutorial', '椅子坐熱了', '完成新手教學', 'tutorialDone'),
  A('firstWin', '第一碗熱湯', '第一次胡牌', 'wins'),
  A('hands50', '常來坐', '打完 50 局', 'hands', 50),
  A('tsumo10', '自己煮的香', '自摸 10 次', 'tsumoWins', 10),
  A('good100', '有在想', '做出 100 個好決定', 'goodDecisions', 100),
  A('good1000', '想成習慣', '做出 1000 個好決定', 'goodDecisions', 1000),
  A('combo15', '手感來了', '手感連擊達到 15', 'bestCombo', 15),
  A('combo40', '停不下來', '手感連擊達到 40', 'bestCombo', 40),
  A('clean1', '一局無瑕', '打完一局，沒有任何失誤', 'cleanHands'),
  A('clean20', '乾淨俐落', '累積 20 局沒有失誤', 'cleanHands', 20),
  A('safe8', '滴水不漏', '連續 8 局沒有放槍', 'safeStreak', 8),
  A('fold10', '懂得下車', '面對聽牌的對手，安全撐過 10 局', 'foldSaves', 10),
  A('goodLoss10', '輸得漂亮', '10 局沒胡，但決策平均 90 分以上', 'goodLoss', 10),
  A('wide20', '路要走寬', '20 局聽到剩 6 張以上的好牌', 'wideWaits', 20),
  A('skip20', '不貪吃', '20 次正確地忍住不吃不碰', 'skipClaim', 20),
  A('menqing10', '門前清清', '門清胡牌 10 次', 'menqingWins', 10),
  A('tai8', '有份量', '一次胡到 8 台以上', 'maxTai', 8),
  A('flush5', '同一個顏色', '混一色或清一色胡牌 5 次', 'flushWins', 5),
  A('pongpong3', '好事成三', '碰碰胡 3 次', 'pongpongWins', 3),
  A('drill50', '勤能補牌', '特訓場答對 50 題', 'drillsCorrect', 50),
  A('drillStreak10', '十題全對', '特訓場連續答對 10 題', 'drillStreak', 10),
  A('drillAll', '四科都修', '四種特訓都做過', 'drillKinds', 4),
  A('review10', '回頭看看', '看完 10 局檢討', 'reviews', 10),
  A('retryBetter5', '這次我會了', '重打後決策比原本更好，5 次', 'retryBetter', 5),
  A('boss1', '今天不用洗碗', '打贏第一位魔王', 'bossesBeaten'),
  A('boss5', '五夜走完', '打贏五位魔王', 'bossesBeaten', 5),
  A('rematch', '再來一碗', '輸過的魔王桌，後來贏了回來', 'rematchWins'),
  A('stars15', '滿天星', '生涯拿到 15 顆星', 'totalStars', 15),
  A('story', '東風歸隊', '看到故事的結局', 'storyDone'),
  A('meetAll', '人都到齊', '和 14 位牌友都同桌過', 'opponentsMet', 14),
  A('words30', '牌桌翻譯', '讀過 30 個麻將詞條', 'glossaryRead', 30),
  A('lastTile', '壓軸登場', '用最後一張牌胡牌', 'lastTileWins', 1, true),
  A('robKong', '半路接走', '搶槓胡一次', 'robKongWins', 1, true),
  A('ligu', '成雙成對', '胡一次嚦咕嚦咕', 'liguWins', 1, true),
  A('dishes3', '水槽見', '輸給阿嬤三次，碗洗得很乾淨', 'grandmaDishes', 3, true),
  A('slow', '茶都涼了', '想超過一分鐘，而且想對了', 'slowThink', 1, true),
];
