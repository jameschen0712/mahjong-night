# 第三階段：手機問題與 Google 登入同步（dev 分支）

參考實作：/tmp/poker-ref（唯讀，撲克 repo 的 game 分支）。先讀 `docs/MOBILE_TRAPS.md`。只借做法，不要照抄到不合麻將的地方。

## 已完成（統籌）
- `tools/build.mjs`：每版一個資料夾 `b/<碼>/`；`tools/check.sh`（單獨跑，全過才記下提交）→ `tools/release.sh`（沒通過的提交推不上去）。瀏覽器測試放 `tools/e2e/*.py`，收一個網址參數、失敗要 exit 1，用一般速度；共用函式檔名以 `_` 開頭。
- `js/ui/app.js`：`lookNew / holdNew(f) / build()`，回標題或地圖時換新版。

## 分工（只改自己的檔案；一定要動別人的檔案時先重新讀檔、改最小範圍並回報）
- **聲音組**：`js/audio.js`、`js/ui/app.js` 裡與聲音有關的幾行（boot 的 unlock/suspend/resume、applyAudio）、恢復提示的樣式（style.css 末尾一段）、`tools/e2e/audio.py`。
- **雲端組**：`js/cloud.js` `js/cloud-backend.js` `js/vendor/firebase.js` `js/ui/account.js` `js/store.js` `js/ui/settings.js` `js/ui/title.js`（登入入口）`account.css`（或 pages.css 末尾一段）`test/cloud.test.js` `test/store*.test.js` `tools/e2e/cloud.py` `tools/build-single.sh`。
- **手機組**：其餘 css、`js/ui/table*.js` `result.js` 等畫面檔、`js/fx.js`、`js/game.js`、`js/coach*.js`（只為評分固定）、`tools/e2e/touch.py`、`docs/MOBILE_CHECK.md`（逐條對照 MOBILE_TRAPS：有中／沒中／怎麼處理，三組的結果由手機組先寫自己的部分，其他組回報給統籌補）。

## 雲端規則（不可違反）
- 沿用 Firebase 專案 poker-trainer-2723a（設定值抄 /tmp/poker-ref/js/cloud-backend.js），不改規則與主控台。
- 只能讀寫 `users/{uid}/mahjong/progress` 與 `users/{uid}/mahjongHands/{批次}`。**絕對不可碰 `users/{uid}/data`、`users/{uid}/hands`**。
- localStorage／sessionStorage／navigator.locks／IndexedDB 名稱一律用麻將自己的（`tingpai-night-*`、`mj-*`），不可以叫 poker-cloud、river-new。
- 登入狀態與撲克共用：登出提示要寫明「撲克練習室也會一起登出」。「刪除全部」只刪麻將資料。
- 麻將一局紀錄約 10–20KB，Firestore 單一文件上限 1MB：依位元組分批（每批約 200KB 以內），雲端也要有保留上限並清掉過舊批次，注意免費額度。
- 沒登入完全可玩；Firebase 套件只在登入過或打開登入畫面時才載入。非正式網域（試玩頁、單檔版 file://）不顯示登入，改寫「正式網址可以登入同步」。
- 舊存檔（db0ab08 版產生的）升級後不能遺失，舊牌譜要能看、能重打。

## 紀律
不 commit、不 push、不開子 AI、不依名稱關程式（記 PID）、單次指令 5 分鐘內、機器 2 核心。用自己的 port 與 /tmp 子資料夾。沒看到測試跑完不可宣稱通過。
