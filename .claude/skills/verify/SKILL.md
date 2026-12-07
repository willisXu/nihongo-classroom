---
name: verify
description: 日文自學教室（nihongo-classroom）改完程式、推送前的驗證清單：差異範圍、npm test、型別檢查與建置、dist 和 manifest App id、離線版更新要重新下載多少、本機試用、iPhone／iPad 實機、GitHub Actions。改了 src/、public/、index.html、scripts/、vite.config.ts，或使用者說「verify」「驗證」「推送前檢查」時使用。
---

# 日文自學教室：修改後驗證

在 repo 根目錄執行。這份清單只讀：不改原始檔、不切分支、不 commit、不推送（`npm run build` 只寫 dist/）。
每一步記下「指令＋結果」，最後照「回報格式」回報；跑不了的步驟寫原因，不能當成通過。

## 0. 準備

- `node -v`：22.12 以上
- `npm ci`

## 1. 差異範圍

```bash
git status --porcelain          # 要沒有輸出（或只有這次要改的檔）
git diff --stat main...HEAD     # 檔案要和這次宣稱改的一致
```

## 2. 測試

```bash
npm test
```

看最後的 `Test Files N passed (N)`、`Tests N passed (N)`，不能有 failed。

## 3. 型別檢查＋建置

```bash
npm run build      # 含 tsc --noEmit；要看到 ✓ built，記下「[plugin nk-pwa] 離線快取：N 個檔、X kB（版本 …）」
grep -oE '(href|src)="[^"]+"' dist/index.html | grep -v '="\./' || echo all-relative
node -e '
const fs=require("fs"); const m=JSON.parse(fs.readFileSync("dist/manifest.webmanifest","utf8"));
const base="https://willisxu.github.io/nihongo-classroom/manifest.webmanifest";
const start=new URL(m.start_url||".",base);
const id=m.id?new URL(m.id,start.origin).href.replace(/#.*/,""):start.href;
if(id!=="https://willisxu.github.io/nihongo-classroom/") throw new Error("App id 會是 "+id+"（應為 .../nihongo-classroom/）");
for(const i of m.icons) fs.statSync("dist/"+i.src);
console.log("manifest-ok", id);'
```

期望輸出：`all-relative`（GitHub Pages 子路徑要用 ./ 開頭）、`manifest-ok https://willisxu.github.io/nihongo-classroom/`。
（manifest 不寫 id：id 從網址根目錄算，寫 `"./"` 會變成整個 willisxu.github.io；寫死 `/nihongo-classroom/` 會讓本機版 localhost:5288 已裝好的 App 換身分。）

## 4. 離線版更新要重新下載多少（改到 CSS、共用模組、vite.config 時一定要看）

基準是上線中的 sw.js（裡面有上一版的檔案清單）：

```bash
curl -s https://willisxu.github.io/nihongo-classroom/sw.js -o /tmp/nk-live-sw.js
node -e '
const fs=require("fs"),zlib=require("zlib");
const list=f=>JSON.parse(fs.readFileSync(f,"utf8").match(/const PRECACHE = (\[.*?\]);/)[1]);
const old=new Set(list(process.argv[1])), now=list("dist/sw.js");
const fresh=now.filter(p=>!old.has(p));
const gz=fresh.reduce((s,p)=>s+zlib.gzipSync(fs.readFileSync("dist/"+p)).length,0);
console.log("新檔名",fresh.length,"個，gzip 約",Math.round(gz/1024),"kB（另外 index.html、manifest、圖示每次都會重新確認）");
console.log(fresh.slice(0,20).join("\n"));' /tmp/nk-live-sw.js
```

- 連不到線上版時：建置前先 `cp dist/sw.js /tmp/nk-live-sw.js`（上一次建置的），再跑第 3 步和這一步
- 判讀：只改樣式或一課的資料，新檔名應該只有個位數（實測：改一行 app.css → 2 個新檔名，加上 index.html 約 37 kB）。幾十個 JS 一起改名，就是有檔案被併進 shared：檢查 vite.config.ts 的 codeSplitting（tests/build-config.test.ts 會擋住樣式被放回 shared）

## 5. 本機試用

```bash
npm run preview > /tmp/nk-preview.log 2>&1 &
PV=$!; sleep 3
curl -s -o /dev/null -w '%{http_code} 首頁（要 200）\n' http://localhost:5288/
curl -s -o /dev/null -w '%{http_code} sw.js（要 200）\n' http://localhost:5288/sw.js
kill $PV
```

要看畫面時，開著 preview 用瀏覽器打開 http://localhost:5288：

- DevTools → Application：Manifest 沒有警告、Service Worker 是 activated；勾 Offline 後重新整理，課程和單字卡照樣能用
- 裝置模擬 iPhone SE（320 寬）：頁首不擠成三行；iPad 橫拿：版面正常

## 6. iPhone／iPad 實機（改到 PWA、版面、觸控、匯出時；推上 GitHub Pages 後做）

- [ ] 匯出備份：Safari 和主畫面 App 都出現分享選單，選「儲存到檔案」存得下來；關掉分享選單就不存；匯入備份成功
- [ ] 觸控：按鈕、下拉選單（自畫箭頭、夠高）、「慢速發音」、頁首圖示連結、動詞規則表的標題都好按，不會按到旁邊
- [ ] 320 寬（iPhone SE，或「設定 → 螢幕顯示與亮度 → 顯示縮放 → 較大文字」）：頁首不擠成三行
- [ ] 飛航模式下從主畫面打開：課程、單字卡、練習能用
- [ ] 部署後第一次打開就是新版（這次改的地方看得到）

## 7. GitHub Actions

開 PR 或推到 main 時，「測試、建置並發布到 GitHub Pages」的 build job 要綠燈（PR 只測試和建置；推到 main 才部署）。

## 回報格式

回報最前面先寫 6 行證據卡，再接原本的回報。證據卡寫成 6 個項目的清單、標籤用粗體，不要包在程式碼區塊裡（手機上才會自動換行）：

- **結論：** <可以 commit／合併／上線；不能（原因）；inconclusive>｜**風險：** <高／中／低>（已 commit 的：`node ~/.claude/hooks/willis-guards/tools/risk-tier.mjs --repo . main..HEAD`；還沒 commit 的：`git -c core.quotePath=false status --porcelain -uall` 列出檔名，對照 REVIEW.md 的高風險路徑和「全域一律算高」那幾類（含 REVIEW.md 自己），對到就是高。兩種都有時取較高的；都沒對到算中，只改一般文件才算低）
- **檢查：** <下面的檢查過了幾項；沒過的是哪一項>
- **抓不到的：** <這次的檢查沒辦法確認的事，例如沒在 iPhone 實機或 Safari 上跑、沒用代跑任務的 Node（12/07 是 24）跑測試>
- **怎麼退回：** <這次改動怎麼退回；只驗證沒改東西就寫「沒有改動」>
- **你要做的：** <要 Willis 做的事；沒有寫「無」>
- **證據：** <log、截圖、JSON 的路徑>

| 步驟 | 指令 | 結果 |
|---|---|---|
| 1 範圍 | git diff --stat main...HEAD | 檔案清單 |
| 2 測試 | npm test | N files / N tests passed |
| 3 建置 | npm run build ＋ 兩個檢查 | built；離線快取 N 檔 X kB；all-relative；manifest-ok |
| 4 更新大小 | 上面的腳本 | 新檔名 N 個、約 X kB |
| 5 本機 | npm run preview ＋ curl | 200 / 200 |
| 6 實機 | — | 打勾的項目 |
| 7 CI | — | build job 綠燈 |

最後列出：沒跑的步驟與原因、看到但不確定的地方。
