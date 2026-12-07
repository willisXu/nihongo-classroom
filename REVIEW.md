# REVIEW.md：日文教室（nihongo-classroom）

給審查者看（review-change skill、驗收 agent）。Willis 維護，越短越好；審查者反覆抓到同一類問題，就把它寫進來。

## 這個專案的失敗長什麼樣
- 學習紀錄被蓋掉、少掉或只存一半：兩個分頁互蓋、舊版分頁刪掉新版的欄位、匯入時空間不夠、壞掉的資料被預設值蓋過。害到學習者累積的進度，沒有備份就救不回來；藏在寫入紀錄、匯入匯出和分頁同步的流程。
- 日期與手機時間：手機時間調錯再調回、開著過夜換日、跨時區，讓卡片排到很久以後、「記住了」沒效、學習紀錄算錯。藏在各頁自己取現在時間的地方。
- 只有真瀏覽器、iPhone 看得到：觸控目標小於 44pt、320 寬撐開整頁、連點時第二下落在換上來的按鈕、焦點掉到頁首。害到手機和 iPad 的使用者；測試在 Node 裡跑、沒有版面，npm test 全過也抓不到。
- App 版和網頁版說法不一致：App 沒有 AI 家教、不連網路、紀錄存在「這台裝置」，網頁版有 AI 家教、紀錄在瀏覽器。只改了一邊的說明、課文、隱私權政策、支援頁或 App Store 文字，使用者和 App 審查會看到矛盾。
- 沙箱過、Mac 不過：CI 是 Node 22，Mac 的代跑任務是 Node 24（12/07 起；12/01 是 20），版本不同的行為只有在 Mac 上跑才會壞；另外 vitest 設了 isolate: false，測試檔共用 worker，哪兩個檔排在一起每次不同，前一個檔留下的狀態會害到下一個（7171f36 修的就是這種，固定順序時 Node 20／22／24 都會失敗，跟版本無關），Mac 的核心數和 CI、沙箱不同，所以要在 Mac 上多跑幾次。.command、.sh 要照 macOS 的 bash 3.2 寫。
- 離線版（service worker）害到裝成主畫面 App、離線用的人：部署後舊分頁載不到新檔、網路差時白畫面、更新失敗留下半套快取、改一行樣式讓九十幾個檔改名（重下約 1 MB）、和同一個 willisxu.github.io 底下的其他 App／另一份部署撞 App id、互刪快取。

## 高風險路徑
改到這些就是「高」：要 Mac／真瀏覽器／iPhone 的證據，Willis 看證據卡；總舖師的任務另要核准碼。
全域一律算高：測試與例外清單、CI 設定、`.command`、安裝／部署／排程腳本、hook 與護欄設定。
- `src/state/**` — 學習紀錄的讀寫、匯入匯出、分頁同步、手機時間校正（localStorage 只經過 store.ts）：寫錯就蓋掉或弄丟進度
- `src/lib/pwa.ts` — 註冊 service worker、判斷主畫面 App 和 iPhone；App 版、網頁版從這裡分流
- `scripts/**` — service worker 範本與產生器（sw-template.js、nk-pwa.mjs）、字型裁切、postinstall、啟動檔：建置和離線版都靠它
- `vite.config.ts` — base 要相對路徑（GitHub Pages 子路徑）、拆檔規則（決定離線更新要重下多少）、PWA 與字型外掛
- `public/**` — manifest（App id 跟著網址，寫錯會和同網域的其他 App 撞成同一個）、圖示、隱私權與支援頁（App Store 填的網址）
- `src/styles/**` — 觸控 44pt、320 寬、深色模式：測試只擋規則被刪，實際大小要真瀏覽器量
- `ios/**` — iOS 原生殼（WKWebView、自訂網址、PrivacyInfo、建置號）：要 Xcode 和 iPhone 實機，沙箱建不了
- `src/lib/claude-api.ts` — 用使用者自己的 Claude 金鑰呼叫 api.anthropic.com：金鑰不能進日誌、錯誤訊息或別的網址，送出去的內容收不回
- `src/lib/claude.ts` — AI 家教的模型清單、費用估算、金鑰整理（normalizeApiKey）與錯誤型別
- `src/data/tutor.ts` — AI 家教的系統提示詞和要送出的學習資料：決定送到 api.anthropic.com 的內容
- `src/components/ApiKeySetup.tsx` — 輸入、檢查、存放金鑰的畫面（存進 apiKeyStore）
- `src/pages/Tutor.tsx` — AI 家教頁：App 版不能出現
- `vitest.config.ts` — 決定 npm test 跑哪些測試、要不要隔離（7171f36 剛改過）：範圍改窄會少跑，卻照樣通過
- `index.html` — 網頁外殼：viewport、manifest、主畫面 App 的設定，錯了只有真手機看得出來
- `start-windows.bat` — Windows 版的啟動檔，和 start-mac.command 做同一件事
- `package.json` — engines（>=22.12；Mac 的代跑任務是 Node 24）、相依升級、postinstall（npm ci 時就會執行）

## 略過
- `package-lock.json` — 鎖檔：不逐行審；相依的變動看 package.json，另跑 npm ci、npm audit
- `src/data/stroke*` — scripts/fetch-kanjivg.mjs 產生的筆順資料（npm run strokes），不手改；要審就審那支腳本

## 審查規則
- 小問題最多 3 個，只談會出錯的事，不談風格和重構。
- 「重要」要附 file:line 和確認方式（指令與輸出，或一步步的推理）；確認不了寫「待確認」。
- 摘要第一行寫數字：「重要 N、小問題 N、原本就有 N」；沒有就寫「沒有要修的」。
- 不是這次改動造成的，標「原本就有」。
- 環境：Willis 的 Mac（12/01 實測）macOS 27.0.1、/bin/bash 3.2.57、Node 24.23.0（12/07 代跑任務用的 node@24；12/01 是 20.20.2）；repo 的 engines 要 Node >=22.12（npm 預設只警告），CI 是 Node 22，Mac 上要另外跑過才算。只有真瀏覽器或 iPhone 看得到：觸控 44pt、320 寬、service worker 更新與離線、分享選單匯出備份、iOS 語音、App（WKWebView）裡的畫面。

## 驗證指令
`npm ci && npm test && npm run build`（mac-rehearse 會在乾淨複本跑這一行）

## 合併關卡
gate: report
