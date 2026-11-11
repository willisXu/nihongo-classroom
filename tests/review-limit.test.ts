// 每天最多複習：很久沒開、到期的卡片很多時，今天先複習上限內的，新卡不排在幾百張複習卡後面，今天的任務照上限算完成
import { describe, expect, it } from 'vitest';
import { buildSession, deckStats, dueToday, newCard, review, type CardState } from '../src/lib/srs';
import { addDays, studyDayKey } from '../src/lib/date';
import { MORE_REVIEWS, moreReviewsExtra, reviewCardLimit } from '../src/lib/vocab';
import { todayTasks, type TodayInput } from '../src/lib/today';
import { DECK_META, metaItemIds } from '../src/data/vocab/meta';
import { settingsStore } from '../src/state';

const n5 = metaItemIds(DECK_META[0]);

/** 每天 10 張新卡都按「記得」、到期的都複習，照常學 60 天；回傳卡片和最後一天的時間 */
function sixtyDays(): { cards: Record<string, CardState>; t: number } {
  const cards: Record<string, CardState> = {};
  let t = new Date(2026, 0, 5, 20, 0).getTime();
  let k = 0;
  for (let day = 0; day < 60; day++, t = addDays(t, 1)) {
    for (const [id, c] of Object.entries(cards)) if (c.due <= t) cards[id] = review(c, 'good', t, id);
    for (let i = 0; i < 10; i++, k++) {
      const id = n5[k];
      cards[id] = review(review(newCard(t), 'good', t, id), 'good', t + 600_000, id);
    }
  }
  return { cards, t };
}

describe('每天最多複習', () => {
  const { cards, t } = sixtyDays();
  // 之後 90 天沒開
  const back = addDays(t, 90);
  const due = Object.values(cards).filter((c) => c.due <= back).length;

  it('三個月沒開、到期幾百張：這一輪只排上限內的複習卡（逾期最久的先），新卡接在後面；其餘的算「之後再複習」', () => {
    expect(due).toBeGreaterThan(300);
    const s = buildSession(cards, n5, back, 10, 100);
    expect(s.main).toHaveLength(110);
    expect(s.main.slice(100).every((id) => !cards[id])).toBe(true);
    expect(s.held).toBe(due - 100);
    const dues = s.main.slice(0, 100).map((id) => cards[id].due);
    expect(dues).toEqual([...dues].sort((a, b) => a - b));
    // 排進來的都比沒排的逾期得久
    const heldDues = Object.entries(cards)
      .filter(([id, c]) => c.due <= back && !s.main.includes(id))
      .map(([, c]) => c.due);
    expect(heldDues).toHaveLength(due - 100);
    expect(Math.max(...dues)).toBeLessThanOrEqual(Math.min(...heldDues));
    // 沒有上限（不限）時照舊全部排進來
    expect(buildSession(cards, n5, back, 10).main).toHaveLength(due + 10);
    expect(buildSession(cards, n5, back, 10).held).toBe(0);
  });

  it('學習中的卡片不受上限限制', () => {
    const learning = { ...cards, [n5[700]]: review(newCard(back - 600_000), 'good', back - 600_000, n5[700]) };
    const s = buildSession(learning, n5, back, 0, 0);
    expect(s.main).toEqual([]);
    expect(s.learning.map((p) => p.id)).toEqual([n5[700]]);
  });

  it('這一輪的上限：每天的上限扣掉今天複習過的，加上「再複習一些」；課程某一課的單字、「不限」沒有上限', () => {
    expect(reviewCardLimit('all', 100, 0)).toBe(100);
    expect(reviewCardLimit('n5', 100, 40)).toBe(60);
    expect(reviewCardLimit('all', 100, 130)).toBe(0);
    expect(reviewCardLimit('all', 100, 100, MORE_REVIEWS)).toBe(MORE_REVIEWS);
    expect(reviewCardLimit('all', 100, 110, MORE_REVIEWS)).toBe(MORE_REVIEWS - 10);
    expect(reviewCardLimit('all', 0, 500)).toBe(Infinity);
    expect(reviewCardLimit('lesson-15', 50, 500)).toBe(Infinity);
    // 到上限以後按「再複習一些」：這一輪再排 20 張
    expect(buildSession(cards, n5, back, 0, reviewCardLimit('all', 100, 100, MORE_REVIEWS)).main).toHaveLength(MORE_REVIEWS);
  });

  it('按「再複習一些」：每按一次都從今天已經複習的張數再多 20 張（離開再回來、重新整理、上限調低都不會空按）', () => {
    const batch = (perDay: number, rev: number, extra: number) => reviewCardLimit('all', perDay, rev, moreReviewsExtra(perDay, rev, extra));
    // 剛好到上限
    expect(batch(100, 100, 0)).toBe(MORE_REVIEWS);
    // 做過一批（今天 120 張）以後離開複習頁再回來、或重新整理：這一頁多給的從 0 開始
    expect(batch(100, 120, 0)).toBe(MORE_REVIEWS);
    // 同一頁連續做：第二批照樣 20 張
    expect(batch(100, 120, MORE_REVIEWS)).toBe(MORE_REVIEWS);
    // 用「200 張」複習了 150 張，再把上限改成 100
    expect(batch(100, 150, 0)).toBe(MORE_REVIEWS);
    // 這一頁多給的還沒做完（做了 5 張就重新開始一輪）：剩下的留著，再加 20 張
    expect(batch(100, 105, MORE_REVIEWS)).toBe(MORE_REVIEWS - 5 + MORE_REVIEWS);
  });

  it('今天的份量：學習中的全部、複習卡到上限；到期總數照舊', () => {
    expect(dueToday(566, 560, 100, 0)).toEqual({ due: 566, todo: 106, held: 460 });
    expect(dueToday(566, 560, 100, 100)).toEqual({ due: 566, todo: 6, held: 560 });
    expect(dueToday(566, 560, 0, 100)).toEqual({ due: 566, todo: 566, held: 0 });
    expect(dueToday(5, 5, 100, 0)).toEqual({ due: 5, todo: 5, held: 0 });
    const s = deckStats(cards, n5, back);
    expect(s.due).toBe(due);
    expect(s.dueReview).toBe(due);
  });

  it('今天的任務：說明還有多少到期、今天先複習幾張；複習到上限、新卡學完就打勾', () => {
    const key = studyDayKey(back);
    const lessons = { done: Object.fromEntries(Array.from({ length: 20 }, (_, i) => [i + 1, t])), hw: {} };
    const input = (patch: Partial<TodayInput>): TodayInput => ({
      activity: {}, kana: {}, lessons, srs: { cards, days: {} }, writing: {}, newPerDay: 10, reviewPerDay: 100, now: back, ...patch,
    });
    const first = todayTasks(input({})).find((x) => x.id === 'vocab')!;
    expect(first.done).toBe(false);
    expect(first.detail).toBe(`還有 ${due} 張到期，今天先複習 100 張、學 10 張新卡`);
    expect(first.action).toBe('開始複習');
    // 複習了 100 張（這 100 張不再到期）、10 張新卡也學了
    const left = { ...cards };
    for (const id of buildSession(cards, n5, back, 0, 100).main) left[id] = { ...left[id], due: addDays(back, 5) };
    const srs = { cards: left, days: { [key]: { reviews: 120, fresh: 10, rev: 100, forgot: 0 } } };
    const after = todayTasks(input({ srs, activity: { [key]: { review: 120 } } })).find((x) => x.id === 'vocab')!;
    expect(after.done).toBe(true);
    expect(after.detail).toBe(`今天複習了 100 張到期的卡片，到了每天的上限；還有 ${due - 100} 張到期，之後幾天會陸續出現`);
    // 首頁、牌組頁的「N 張到期」照舊是總數
    expect(deckStats(left, n5, back).due).toBe(due - 100);
    // 「不限」或沒有給上限：照舊要全部複習完
    expect(todayTasks(input({ srs, reviewPerDay: 0 })).find((x) => x.id === 'vocab')!.done).toBe(false);
    expect(todayTasks(input({ srs, reviewPerDay: undefined })).find((x) => x.id === 'vocab')!.done).toBe(false);
  });

  it('到期的卡片沒有超過上限：說明照舊', () => {
    const now = new Date(2026, 9, 13, 12).getTime();
    const one: Record<string, CardState> = { [n5[0]]: { due: now - 1000, ivl: 3, ease: 2.5, reps: 3, lapses: 0, step: -1, last: now - 3 * 86_400_000 } };
    const task = todayTasks({ activity: {}, kana: {}, lessons: { done: { 1: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 1 }, hw: {} }, srs: { cards: one, days: {} }, writing: {}, newPerDay: 10, reviewPerDay: 100, now }).find((x) => x.id === 'vocab')!;
    expect(task.detail).toBe('還有 1 張到期、10 張新卡');
  });

  it('設定的預設是每天 100 張', () => {
    expect(settingsStore.parse(undefined).reviewPerDay).toBe(100);
  });
});
