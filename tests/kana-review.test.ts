/**
 * 假名測驗：熟悉的字很久沒考，偶爾拿出來（只改出題的權重；「熟悉」的判定、數字不變）。
 */
import { describe, expect, it } from 'vitest';
import { LONG_STALE_DAYS, STALE_DAYS, buildPool, pickItem, weightOf } from '../src/lib/kanaQuiz';
import { kanaLevel, type KanaStats } from '../src/state';

const DAY = 86_400_000;
const NOW = new Date(2026, 10, 11, 20, 0).getTime();
const pool = buildPool(['a'], 'h', 'see');
const item = pool[0];
const stat = (s: number, w: number, daysAgo: number) => ({ c: s + 2, w, s, t: NOW - daysAgo * DAY });

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

describe('熟悉的字很久沒考', () => {
  it('權重：剛考過 1、超過 7 天 2、超過 30 天和沒練過一樣 3；不知道作答時間的照舊 1', () => {
    expect(STALE_DAYS).toBe(7);
    expect(LONG_STALE_DAYS).toBe(30);
    const w = (e: KanaStats[string] | undefined) => weightOf(item, e ? { [item.key]: e } : {}, NOW);
    expect(w(stat(3, 0, 1))).toBe(1);
    expect(w(stat(5, 1, 6))).toBe(1);
    expect(w(stat(3, 0, 8))).toBe(2);
    expect(w(stat(3, 0, 31))).toBe(3);
    expect(w({ c: 3, w: 0, s: 3, t: 0 })).toBe(1);
    // 還沒熟悉的字照舊（和時間無關）
    expect(w(undefined)).toBe(3);
    expect(w(stat(0, 1, 40))).toBe(4);
    expect(w(stat(0, 4, 1))).toBe(7);
    expect(w(stat(2, 0, 40))).toBe(1);
  });

  it('「熟悉」的判定不變：很久沒考也還是熟悉的字', () => {
    const stats: KanaStats = { [item.key]: stat(3, 0, 60) };
    expect(kanaLevel(stats, item.key)).toBe(2);
  });

  it('出題：很久沒考的熟悉字比剛考過的常出，但不會比答錯的字常出', () => {
    // あ行 5 個字：あ い 剛考過、う え 10 天前、お 答錯 2 次
    const keys = pool.map((p) => p.key);
    const stats: KanaStats = {
      [keys[0]]: stat(3, 0, 1),
      [keys[1]]: stat(4, 0, 1),
      [keys[2]]: stat(3, 0, 10),
      [keys[3]]: stat(3, 0, 10),
      [keys[4]]: stat(0, 2, 1),
    };
    const rand = seeded(7);
    const n: Record<string, number> = {};
    let last: string | null = null;
    for (let i = 0; i < 6000; i++) {
      const it = pickItem(pool, stats, last, rand, NOW);
      n[it.key] = (n[it.key] ?? 0) + 1;
      last = it.key;
    }
    const fresh = (n[keys[0]] + n[keys[1]]) / 2;
    const stale = (n[keys[2]] + n[keys[3]]) / 2;
    expect(stale).toBeGreaterThan(fresh * 1.5);
    expect(n[keys[4]]).toBeGreaterThan(stale);
  });
});
