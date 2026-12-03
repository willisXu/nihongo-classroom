import { vi } from 'vitest';

// 每個測試檔載入之前先跑這裡（vitest.config.ts 的 setupFiles）。
// 測試檔共用 worker（isolate: false），而 vitest 的 unstubGlobals／unstubEnvs 是在「每個測試開始前」才還原：
// 一個檔最後一個測試用 vi.stubGlobal 換掉的全域，會一直留到下一個檔的第一個測試開始，
// 但下一個檔在那之前就已經 import 了程式。例如 flashcard-reveal.test.ts 的假 window 沒有 addEventListener，
// 下一個檔如果是這個 worker 第一個載入 src/state 的，createStore 在 import 時呼叫 window.addEventListener 就失敗，
// 整個檔 0 個測試（哪兩個檔剛好在同一個 worker 前後相鄰，每次不一定，所以偶爾才失敗；見 tests/file-order.test.ts）。
// 這裡先把上一個檔留下的全域和環境變數換回原本的，每個檔 import 時看到的都是乾淨的環境。
vi.unstubAllGlobals();
vi.unstubAllEnvs();
