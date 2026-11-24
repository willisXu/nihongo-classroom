import { describe, expect, it } from 'vitest';
import config from '../vite.config';

/*
 * 拆檔的規則（vite.config.ts 的 codeSplitting）：樣式不放進 shared。
 * shared 的檔名會跟著它的樣式變，樣式放在 shared 的話，改一行 app.css 就會讓九十幾個程式檔跟著改名，
 * 離線版更新要重下載約 1 MB（實際量過：放在主程式那一份時只換 4 個檔、約 37 kB）。
 */
type Group = { name: string; test: RegExp | ((id: string) => boolean) };
const groups = (config as unknown as { build: { rolldownOptions: { output: { codeSplitting: { groups: Group[] } } } } }).build.rolldownOptions
  .output.codeSplitting.groups;
const shared = groups.find((g) => g.name === 'shared');
const inShared = (id: string) => (typeof shared?.test === 'function' ? shared.test(id) : false);

describe('拆檔：共用模組（shared）', () => {
  it('樣式不放進 shared，留在主程式那一份', () => {
    for (const id of ['/repo/src/styles/app.css', '/repo/src/styles/tokens.css', '/repo/src/fonts/generated/nk-fonts.css', 'C:\\repo\\src\\styles\\app.css']) {
      expect(inShared(id), id).toBe(false);
    }
  });

  it('首頁一開始就要的共用程式照樣放進 shared；主程式和各頁不放', () => {
    expect(inShared('/repo/src/lib/date.ts')).toBe(true);
    expect(inShared('/repo/src/components/Layout.tsx')).toBe(true);
    expect(inShared('C:\\repo\\src\\state\\store.ts')).toBe(true);
    for (const id of ['/repo/src/main.tsx', '/repo/src/App.tsx', '/repo/src/pages/Home.tsx']) expect(inShared(id), id).toBe(false);
  });
});
