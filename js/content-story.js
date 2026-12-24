// 《聽牌夜》劇情。每段 [{who, text, mood}]，可跳過。
// who：角色 id、'me'（玩家，顯示「你」）、'narrator'（旁白，不顯示頭像）
// mood：對應 portrait 的 idle think happy angry shock win；me／narrator 固定 idle
// STORY.prologue 序章；STORY.venues[場景id].before 第一次進場／boss 魔王桌前／after 贏過魔王後；STORY.ending 結局（接在 tower.after 之後）
const S = text => text.trim().split('\n').map(l => { const [who, mood, ...t] = l.trim().split(' '); return { who, text: t.join(' '), mood }; });
export const STORY = {
  prologue: S(`
    narrator idle 年假第一晚，外面下著小雨。你行李還沒放下，客廳就傳來洗牌聲。
    meiling happy 回來得正好！三缺一，手洗一洗就坐下。
    me idle 我連規則都忘光了耶。
    ming happy 放心，我也是憑感覺打的。
    narrator idle 你幫忙疊牌，摸到一張特別輕的。別張都是舊牌，只有它是木頭刻的東風。
    me idle 阿嬤，這張怎麼不一樣？
    grandma think 原本那張啊，出門去了。四十年了，還沒回來。
    grandma happy 想知道，就先把牌打好。阿嬤不跟不會打牌的人講故事。`),
  venues: {
    yard: {
      before: S(`
        narrator idle 鎢絲燈一開，整個客廳都是黃的。瓜子、熱茶、麻將桌，年味到齊。
        hao shock 我只是來還梯子的，怎麼也坐下來了。
        meiling happy 鄰居就是這樣用的啊，小豪老師。
        ming happy 規則很簡單，看到喜歡的就吃。
        grandma idle 別聽他的。先看自己缺什麼，再看別人不要什麼。
        me idle 那張木頭東風，也一起打嗎？
        grandma happy 當然。少一張，就不叫一副牌了。`),
      boss: S(`
        narrator idle 阿嬤把老花眼鏡擦了兩遍，把藤椅往前拉了一點點。
        ming shock 完了，她拉椅子了。
        meiling think 上次她拉椅子，我洗了一整個禮拜的碗。
        grandma happy 只是坐近一點，看得清楚。
        me idle 贏了就告訴我木頭東風的事？
        grandma idle 贏了，我告訴你第一段。故事跟湯一樣，要分次喝。`),
      after: S(`
        grandma happy 好，會看河裡了，沒有白吃我的飯。
        grandma think 那時候我們有四個人，每晚收工就湊一桌。
        grandma idle 有一晚散了場，我一數，東風少一張。
        me idle 被誰拿走了？
        grandma think 你拿著這張木頭的，去市場找賣豬肉的阿榮。他小時候，就睡在那張桌子底下。
        narrator idle 木頭牌放進口袋，還帶著一點茶香。
        ming happy 市場喔？順便幫我買香腸。`),
    },
    market: {
      before: S(`
        narrator idle 收市後的菜市場，燈泡還亮著。冰塊在水溝邊慢慢融，菜籃倒過來就是椅子。
        fish happy 找榮哥？他在那邊跟砧板講話。
        butcher idle 木頭東風？拿來我看看。喔，這個刀工，我認得。
        me idle 你知道原本那張去哪了嗎？
        butcher happy 我知道一點點。不過本市場的規矩，先坐下，再開口。
        flower happy 我也要打，我今天想湊一副同色的。
        fish win 榮哥說的一點點，通常要打兩圈。`),
      boss: S(`
        narrator idle 豬肉榮把圍裙換成乾淨的那條，市場突然安靜了。
        fish shock 他換圍裙了。那條只有過年跟相親才穿。
        butcher idle 這個位子以前是我爸坐的。我不能隨便打。
        flower think 榮哥喜歡做大牌，等太久的時候，記得別幫他補貨。
        butcher happy 喂，小菊，我聽得到！
        butcher win 來，贏了我，我爸的帳本借你翻。`),
      after: S(`
        butcher happy 痛快！等我，帳本在冰櫃上面。
        narrator idle 泛黃的帳本，前面記著排骨幾斤，最後一頁只寫了一行字。
        butcher think 你看，「今晚四人，流局。東風少一張，不找。」
        me idle 不找？明明知道少了，為什麼不找？
        butcher idle 我爸說，有些東西是人家帶走的，不是弄丟的。
        butcher happy 四個人是你阿嬤、我爸、廟口那個廟公，還有一位阿姨，會塞糖果給我。
        fish happy 廟公？那你要有耐心。他講話像釣魚，線放很長。`),
    },
    temple: {
      before: S(`
        narrator idle 廟口的老榕樹下，石桌被磨得發亮。燈籠晃一下，影子就換一個形狀。
        uncle happy 來了啊。我等你，嗯，等多久不可說。
        me idle 我想問東風的事。
        uncle think 東風啊，要從風說起。風呢，要從樹說起。
        monkey happy 他這樣可以講到天亮。我敲鑼，我們先打。
        nurse idle 夜裡涼，外套穿上。打牌也要保暖。
        uncle happy 牌打完了，風自然會停。`),
      boss: S(`
        narrator idle 香燒到一半，廟公慢慢把眼睛張開。原來他的眼睛很亮。
        monkey shock 我學獅二十年，第一次看到他張眼。
        nurse think 他幾乎不放槍。別硬衝，看清楚再打。
        uncle idle 那一晚，我就坐在你對面這個位子。
        me idle 所以你知道是誰拿走的？
        uncle happy 我看見了，也沒有說。你守得住這一桌，我就守不住這個祕密。`),
      after: S(`
        uncle happy 好，老夫說話算話。拿走東風的，是我們當中年紀最小的那個，大家叫她阿霜。
        uncle think 隔天她要離鄉學做生意，不敢說再見，就把牌握在手心裡。
        me idle 你怎麼不叫住她？
        uncle idle 她看著我，搖搖頭。我就抬頭看樹了。
        monkey shock 你看樹看了四十年？
        uncle happy 樹長得慢嘛。來，這是她忘在石桌上的舊車票，末班夜車。
        nurse idle 末班車十一點四十。現在走，不用跑。`),
    },
    train: {
      before: S(`
        narrator idle 末班夜車，車廂裡只剩幾盞青藍色的燈。窗外的燈火一串一串往後退。
        conductor idle 查票。喔，這張票，比我的帽子還舊。
        me idle 它還能用嗎？我在找當年的那位乘客。
        conductor think 票已過期，人沒有。請先就座，本車廂備有折疊桌。
        coder idle 我每天坐這班。這裡的牌局比公司的會議有結論。
        singer happy 剛收工，正想找人合一首。你會打拍子吧？
        conductor idle 發車。全程請勿放槍。`),
      boss: S(`
        narrator idle 列車長打開懷錶，看了一眼，又輕輕蓋上。
        conductor idle 這只錶是家父的。當年他開車，我坐在車長室寫作業。
        conductor think 有一晚，最後一節車廂坐著一位小姐，手一直握著，像握著一隻鳥。
        singer think 哇，這句我可以寫成歌。
        coder idle 線索吻合，機率很高。
        conductor idle 要知道她在哪一站下車，請先通過本次查票。`),
      after: S(`
        conductor happy 準點，也準牌。我很久沒遇到這樣的旅客了。
        conductor idle 她後來每年過年都搭這班車，坐到您阿嬤家那一站。
        me idle 那她怎麼從來沒進門？
        conductor think 車門開三十秒，她站起來，車門關上，她又坐下。年年如此。
        singer shock 三十秒，唱完一段副歌都不夠。
        coder idle 她就在終點站，那棟最高的樓，頂樓。我幫她修過門鈴。
        conductor happy 請往前門下車。這張票，我替您補一個戳章。`),
    },
    tower: {
      before: S(`
        narrator idle 電梯一路往上，耳朵有點悶。門一開，整座城市都在落地窗外面。
        madam idle 你遲到了。
        me idle 我們有約嗎？
        madam think 四十年前約的。不是跟你。
        narrator idle 紅木桌上擺著一副牌，擦得很亮。旁邊有一個小絨布盒，沒有打開。
        conductor idle 夫人，本班旅客已送達。我剛下班，正好湊一桌。
        madam idle 坐。說話之前，我習慣先看一個人怎麼打牌。`),
      boss: S(`
        narrator idle 沈夫人把玉簪扶正，親手替你倒了一杯茶。茶葉跟阿嬤家的一樣。
        madam idle 木頭牌，放桌上。
        narrator idle 她用指尖摸過那個歪歪的「東」字，停了很久。
        madam think 她的字，還是這麼醜。
        singer happy 我第一次聽她講超過十個字。
        me idle 贏了的話，可以看那個盒子嗎？
        madam happy 贏了，盒子你拿。輸了，明天再來。`),
      after: S(`
        madam happy 很久沒有人這樣贏我了。上一個，姓什麼你應該知道。
        narrator idle 她打開絨布盒。裡面是一張舊東風，邊角被摸得圓圓的。
        madam think 我以為少了一張，你們就開不了新局，會等我回來。
        me idle 結果阿嬤刻了一張木頭的，隔天就開打了。
        madam shock 她連等都沒等？
        me idle 她把木頭牌刻得特別輕，她說這樣一摸就知道，有一個位子是留給你的。
        madam happy 車還有吧？這次，三十秒夠了。`),
    },
  },
  ending: S(`
    narrator idle 天快亮的時候，阿嬤家的門鈴響了。
    grandma idle 門沒鎖。鞋子脫好，手洗了沒？
    madam happy 月桃姐，牌還你。借得有點久。
    grandma happy 放桌上就好。阿榮坐他爸的位子，廟公你不要再看樹了，過來。
    narrator idle 四個人坐定，東風歸隊。你退到一旁倒茶，木頭牌靜靜躺在你手心。
    uncle happy 剩最後一張牌了。月桃，老夫看妳單吊一張，等很久了吧？
    grandma win 是啊，等四十年了。東風，自摸。
    madam shock 你該不會是故意留這一手吧？
    grandma happy 話那麼多，付帳。輸的洗碗，乖孫，去教她碗放哪裡。`),
};
