import { describe, expect, it } from 'vitest';
import { lessonIdOf, loadLesson } from '../src/data/lessons';
import { sectionFromHash } from '../src/lib/jump';

describe('課文的網址', () => {
  it('課號只認得一般寫法的正整數（同一課只有一種網址）', async () => {
    expect(lessonIdOf('9')).toBe(9);
    expect(lessonIdOf('56')).toBe(56);
    for (const s of ['01', '9.0', '1e1', '0x10', '0', '-1', '+9', ' 9', '9 ', '', 'abc', undefined]) expect(lessonIdOf(s), String(s)).toBeUndefined();
    // 不認得的課號：當成沒有這一課（頁面顯示「找不到這一課」）
    expect(await loadLesson(lessonIdOf('1e1'))).toBeUndefined();
    expect((await loadLesson(lessonIdOf('10')))?.id).toBe(10);
  });

  it('網址帶的段落：% 編碼壞掉的照原樣用，不會讓整頁出錯', () => {
    expect(sectionFromHash('#practice')).toBe('practice');
    expect(sectionFromHash('#beats%20x')).toBe('beats x');
    expect(sectionFromHash('')).toBe('');
    // 分享時網址被截斷
    expect(sectionFromHash('#%E0%A4%A')).toBe('%E0%A4%A');
    expect(sectionFromHash('#%')).toBe('%');
  });
});
