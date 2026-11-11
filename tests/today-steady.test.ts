// 今天的任務做到一半不會自己消失（假名、手寫）：今天做過這一類練習，任務留到今天結束，打勾
import { describe, expect, it } from 'vitest';
import { todayTasks, KANA_GOAL, type TodayInput } from '../src/lib/today';
import { HIRA_KEYS, KATA_KEYS, learnedKanji } from '../src/lib/progress';
import { studyDayKey } from '../src/lib/date';
import type { KanaStats } from '../src/state';

const NOW = new Date(2026, 10, 11, 20, 0).getTime();
const KEY = studyDayKey(NOW);
const done = (ids: number[]) => ({ done: Object.fromEntries(ids.map((i) => [i, NOW])), hw: {} });
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const mastered = (): KanaStats => Object.fromEntries([...HIRA_KEYS, ...KATA_KEYS].map((k) => [k, { c: 5, w: 1, s: 3, t: NOW }]));
// 單字卡今天都做完了（只看假名、手寫兩個任務）
const srsDone = { cards: {}, days: { [KEY]: { reviews: 10, fresh: 10, rev: 0, forgot: 0 } } };
const input = (patch: Partial<TodayInput>): TodayInput => ({ activity: {}, kana: {}, lessons: done([]), srs: srsDone, writing: {}, newPerDay: 10, now: NOW, ...patch });
const show = (tasks: ReturnType<typeof todayTasks>) => tasks.map((t) => `${t.id}:${t.done ? '完成' : '未完成'}`);

describe('今天的任務做到一半不消失', () => {
  it('五十音課程：答到第 5 題時最後一個字也熟悉了，假名任務留著、打勾（不會從 1/3 直接變成全部完成）', () => {
    const lessons = done(range(1, 8));
    const writing = Object.fromEntries([...'あいうえお'].map((c) => [c, { n: 1, recall: 0, lastMistakes: 0, t: NOW }]));
    const kana = mastered();
    kana['k:ヌ'] = { c: 5, w: 2, s: 2, t: NOW };
    const before = todayTasks(input({ lessons, kana, writing, activity: { [KEY]: { kana: 4, writing: 5, review: 10 } } }));
    expect(before.find((t) => t.id === 'kana')).toMatchObject({ done: false, detail: '今天答了 4 題' });
    kana['k:ヌ'] = { c: 6, w: 2, s: 3, t: NOW };
    const after = todayTasks(input({ lessons, kana, writing, activity: { [KEY]: { kana: 5, writing: 5, review: 10 } } }));
    expect(after.map((t) => t.id)).toEqual(before.map((t) => t.id));
    const task = after.find((t) => t.id === 'kana')!;
    expect(task).toMatchObject({ done: true, detail: '平假名、片假名都熟悉了，今天答了 5 題' });
    // 進度條是滿的
    expect(task.value).toBe(task.goal);
  });

  it('五十音課程：假名都熟悉、今天還沒練：照舊不列假名任務', () => {
    const tasks = todayTasks(input({ lessons: done(range(1, 8)), kana: mastered() }));
    expect(tasks.map((t) => t.id)).not.toContain('kana');
  });

  it('五十音課程：還沒全部熟悉：照舊答滿 20 題才打勾', () => {
    const kana = mastered();
    kana['h:あ'] = { c: 1, w: 1, s: 0, t: NOW };
    const task = (n: number) => todayTasks(input({ lessons: done(range(1, 8)), kana, activity: { [KEY]: { kana: n } } })).find((t) => t.id === 'kana')!;
    expect(task(KANA_GOAL - 1).done).toBe(false);
    expect(task(KANA_GOAL).done).toBe(true);
  });

  it('上到沒有新漢字的課，寫完最後一個沒寫過的字：手寫任務留著、打勾（不會消失）', () => {
    const lessons = done(range(1, 29)); // 下一課是第 30 課，沒有新漢字
    const learned = [...learnedKanji(lessons)];
    const w = (chs: string[]) => Object.fromEntries(chs.map((ch) => [ch, { n: 1, recall: 0, lastMistakes: 0, t: NOW }]));
    const before = todayTasks(input({ lessons, kana: mastered(), writing: w(learned.slice(1)), activity: { [KEY]: { review: 10 } } }));
    expect(before.find((t) => t.id === 'writing')).toMatchObject({ done: false, detail: '今天寫了 0 個字' });
    const after = todayTasks(input({ lessons, kana: mastered(), writing: w(learned), activity: { [KEY]: { review: 10, writing: 1 } } }));
    expect(show(after)).toEqual(['vocab:完成', 'writing:完成']);
    const task = after.find((t) => t.id === 'writing')!;
    expect(task.detail).toBe('學過的漢字都寫過了，今天寫了 1 個字');
    expect(task.to).toBe(`/writing?chars=${encodeURIComponent(learned.join(''))}`);
    expect(task.value).toBe(task.goal);
  });

  it('學過的漢字都寫過了、今天沒寫：照舊不列手寫任務', () => {
    const lessons = done(range(1, 29));
    const writing = Object.fromEntries([...learnedKanji(lessons)].map((ch) => [ch, { n: 1, recall: 0, lastMistakes: 0, t: NOW }]));
    expect(todayTasks(input({ lessons, kana: mastered(), writing })).map((t) => t.id)).toEqual(['vocab']);
  });
});
