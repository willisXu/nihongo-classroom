import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'vitest';

// 測試檔共用 worker 時，上一個檔用 vi.stubGlobal 換掉的 window 不能留到下一個檔 import 的時候（見 tests/setup.ts）。
// 這裡另外跑一次 vitest，讓「換掉 window 的檔」和「這個 worker 第一個載入 src/state 的檔」照這個順序在同一個 worker 跑：
// 沒有 tests/setup.ts 的話，後面那個檔在 import 時就失敗（Node 20／22／24 都一樣），0 個測試。
const root = fileURLToPath(new URL('..', import.meta.url));

function runInOrder(files: string[]): Promise<{ code: number | null; output: string }> {
  // 不帶外面這次 vitest 的環境變數（VITEST_*），裡面那次才不會以為自己是 worker；
  // 也不帶 GITHUB_*、固定用 default 報告：在 GitHub Actions 上，裡面那次才不會也寫進 job summary（看起來像只跑了 2 個檔）
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('VITEST') && !k.startsWith('GITHUB_')));
  const args = ['node_modules/vitest/vitest.mjs', 'run', '--root', root, '--config', 'tests/fixtures/file-order.config.ts', '--no-cache', '--reporter=default'];
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [...args, ...files.map((f) => `tests/${f}.test.ts`)], {
      cwd: root,
      env: { ...env, NK_FILE_ORDER: files.join(','), NO_COLOR: '1', VITE_CONFIG_NATIVE_IGNORE_WARNING: 'true' },
    });
    let output = '';
    child.stdout.on('data', (d) => (output += d));
    child.stderr.on('data', (d) => (output += d));
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, output }));
  });
}

describe('測試檔的執行順序', () => {
  // 兩種順序各開一次 vitest，同時跑（各約 0.3 秒）
  it.concurrent.for([
    // 假 window 沒有 addEventListener（window.addEventListener is not a function）
    ['flashcard-reveal', 'tutorPicks'],
    // 假 window 的 addEventListener 一定要第三個參數（Cannot read properties of undefined (reading 'signal')）
    ['jump-align', 'progress'],
  ])('%s 之後在同一個 worker 跑 %s：兩個檔都通過', { timeout: 30_000 }, async ([first, second], { expect }) => {
    const { code, output } = await runInOrder([first, second]);
    expect(output, output).toMatch(/Test Files\s+2 passed \(2\)/);
    expect(code, output).toBe(0);
  });
});
