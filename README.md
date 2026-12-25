# 聽牌夜

台灣十六張麻將單人遊戲，全部在瀏覽器裡執行，不需要伺服器。純虛擬點數。

線上玩：https://jameschen0712.github.io/mahjong-night/

- 生涯五關與劇情、自由桌、新手教學
- 14 位電腦牌友，五種風格、三種難度
- 每局檢討、從失誤那一手重打、四種特訓、牌譜重播

| 檔案 | 內容 |
|---|---|
| `js/engine.js` `js/score.js` | 牌局規則與算台（`docs/RULES.md`） |
| `js/hand.js` `js/bot*.js` `js/coach*.js` | 牌效、電腦對手、教練 |
| `js/drills.js` `js/content*.js` | 特訓題、劇情與教學 |
| `js/art/` `js/fx.js` `js/audio*.js` | 美術、動畫、音效配樂 |
| `js/game.js` `js/ui/` | 流程與畫面 |

測試：`npm test`　本機開啟：`npm start`　單檔離線版：`sh tools/build-single.sh`
