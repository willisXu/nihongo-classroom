// 學習紀錄頁：不是今年的日期加年份、每週練習量含練習題、數字格式化
import { describe, expect, it } from 'vitest';
import { activityLines, fmt, md, ymd, ymdw } from '../src/components/Charts';
import { calendar, weeklyTotals } from '../src/lib/stats';
import { studyDayKey, DAY_MS } from '../src/lib/date';

const NOW = new Date(2027, 0, 5, 12, 0).getTime(); // 2027-01-05（週二），往前一週就是 2026 年

describe('學習紀錄頁的日期', () => {
  it('今年的日期只寫月／日；不是今年的加上年份（用滿一年後分得出是哪一年）', () => {
    const lastYear = new Date(2026, 9, 12, 4).getTime(); // 2026-10-12（一）
    expect(ymd(lastYear, 2027)).toBe('2026/10/12');
    expect(ymdw(lastYear, 2027)).toBe('2026/10/12（一）');
    expect(ymd(lastYear, 2026)).toBe('10/12');
    expect(ymdw(lastYear, 2026)).toBe('10/12（一）');
    // 圖表的軸標維持短的
    expect(md(lastYear)).toBe('10/12');
  });

  it('日曆的提示：跨年時去年的那幾天加上年份', () => {
    const cal = calendar({ [studyDayKey(NOW - 7 * DAY_MS)]: { kana: 3 } }, NOW, 2);
    const lastWeek = cal[0].find((d) => d.act.kana)!;
    expect(activityLines(lastWeek, 2027)[1].text).toBe('2026/12/29（二）');
    expect(activityLines(cal[1][2], 2027)[1].text).toBe('1/5（二）');
    // 沒有給今年是哪一年：照那一天的年份（不加）
    expect(activityLines(lastWeek)[1].text).toBe('12/29（二）');
  });
});

describe('每週練習量', () => {
  it('加上練習題（課文練習題、單元小測驗、模擬考），和學習日曆一致', () => {
    const today = studyDayKey(NOW);
    const w = weeklyTotals({ [today]: { drill: 30, kana: 2 }, [studyDayKey(NOW - DAY_MS)]: { drill: 5 } }, NOW, 4);
    expect(w[3]).toMatchObject({ kana: 2, drill: 35 });
    expect(w.slice(0, 3).every((x) => x.drill === 0)).toBe(true);
  });
});

describe('數字格式化', () => {
  it('共用一個格式化器，結果和 toLocaleString(zh-TW) 一樣', () => {
    for (const n of [0, 7, 1234, 1234567, 98.5]) expect(fmt(n)).toBe(n.toLocaleString('zh-TW'));
  });
});
