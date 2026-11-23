// 手機時間錯亂：時間錯在很久以前時學的卡、時鐘快了一個月時學的卡和複習的卡
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeStorage, type FakeStorage } from './fakeStorage';
import { MAX_LATE_DAYS, MAX_IVL, buildSession, newCard, previewLabel, pullBack, review, type CardState } from '../src/lib/srs';
import { DAY_MS, EARLIEST_TIME, addDays, studyDayKey, studyDayStart } from '../src/lib/date';
import {
  activityStore, clearVocabMiss, clockState, clockStore, confirmClock, currentClockState, kanaDaysStore, lastExportStore, lessonStore, logActivity,
  missStore, recordKana, recordVocabMiss, resetAllProgress, setLessonDone, settingsStore, srsStore,
} from '../src/state';
import { kanaMasterySeries } from '../src/lib/stats';
import { CLOCK_SLACK_MS } from '../src/state/clock';
import { vocabMistakes } from '../src/lib/mistakes';

const NOW = new Date(2026, 10, 11, 20, 0).getTime();
const reviewCard = (patch: Partial<CardState> = {}): CardState => ({ due: studyDayStart(NOW), ivl: 10, ease: 2.5, reps: 5, lapses: 0, step: -1, last: NOW - 10 * DAY_MS, ...patch });

describe('逾期天數', () => {
  it('時鐘錯在 2000 年時學的卡：時間調回來後按「記得」照一般的間隔（不是 10 年）', () => {
    const wrong = new Date(2000, 0, 1, 9, 0).getTime();
    const c = review(review(newCard(wrong), 'good', wrong, 'n5-0001'), 'good', wrong + 600_000, 'n5-0001');
    expect(c.due).toBeLessThan(EARLIEST_TIME);
    const good = review(c, 'good', NOW, 'n5-0001');
    expect(good.ivl).toBeLessThan(5);
    expect(['hard', 'good', 'easy'].map((g) => previewLabel(c, g as 'good', NOW, 'n5-0001')).every((l) => l.endsWith('天'))).toBe(true);
  });

  it('逾期最多算一年：一年半沒複習還記得，間隔照逾期一年算', () => {
    const t = new Date(2028, 5, 1, 20).getTime();
    const c = reviewCard({ due: new Date(2026, 11, 1).getTime() });
    expect(Math.round((studyDayStart(t) - studyDayStart(c.due)) / DAY_MS)).toBeGreaterThan(MAX_LATE_DAYS);
    expect(review(c, 'good', t).ivl).toBe(Math.round((10 + MAX_LATE_DAYS / 2) * 2.5));
    expect(review(c, 'easy', t).ivl).toBe(Math.min(MAX_IVL, Math.round((10 + MAX_LATE_DAYS) * 2.5 * 1.3)));
  });

  it('一般的逾期照舊（晚 6 天：記得時算一半進去）', () => {
    const c = reviewCard();
    expect(review(c, 'good', addDays(c.due, 6) + 3600_000).ivl).toBe(33);
  });
});

describe('時間倒退的偵測', () => {
  it('現在的時間比 2026 年早：一定是手機時間錯了', () => {
    expect(clockState(new Date(2000, 0, 1).getTime(), 0, {}).kind).toBe('early');
  });

  it('比上次用的時間早一小時以上，或單字卡的上次複習時間在一小時以後：時間倒退了', () => {
    expect(clockState(NOW, NOW + 2 * 3600_000, {})).toEqual({ kind: 'behind', last: NOW + 2 * 3600_000, cards: 0 });
    const ahead = review(newCard(NOW + 30 * DAY_MS), 'good', NOW + 30 * DAY_MS);
    expect(clockState(NOW, 0, { a: ahead, b: reviewCard() })).toEqual({ kind: 'behind', last: ahead.last, cards: 1 });
  });

  it('差不到一小時（電腦校正時間、兩台裝置差一點點）、或時間往前走：不算', () => {
    expect(clockState(NOW, NOW + CLOCK_SLACK_MS - 1000, {}).kind).toBe('ok');
    expect(clockState(NOW, NOW - DAY_MS, { a: reviewCard({ last: NOW + 30 * 60_000 }) }).kind).toBe('ok');
    expect(clockState(NOW, 0, {}).kind).toBe('ok');
  });
});

describe('確認現在的時間是對的：記在未來的卡片改成照現在排', () => {
  it('時鐘快 30 天時學的新卡（學習中 10 分鐘那一步）：調回來後馬上可以複習，不會卡 30 天', () => {
    const ahead = NOW + 30 * DAY_MS;
    const c = review(newCard(ahead), 'good', ahead, 'n5-0002');
    expect(buildSession({ 'n5-0002': c }, ['n5-0002'], NOW, 10).first).toBeNull();
    const fixed = pullBack(c, NOW);
    expect(fixed).toMatchObject({ due: NOW, last: NOW, step: c.step });
    expect(buildSession({ 'n5-0002': fixed }, ['n5-0002'], NOW, 10).first).toBe('n5-0002');
  });

  it('時鐘快 30 天時複習的卡：最晚在今天起算一個間隔後到期（不是再多 30 天）', () => {
    const c = reviewCard();
    const wrong = review(c, 'good', NOW + 30 * DAY_MS, 'n5-0003');
    const fixed = pullBack(wrong, NOW);
    expect(fixed.due).toBe(addDays(studyDayStart(NOW), wrong.ivl));
    expect(fixed.due).toBeLessThan(wrong.due);
    // 時間沒錯的卡不動
    expect(pullBack(c, NOW)).toBe(c);
  });
});

describe('記錄時的時間', () => {
  let ls: FakeStorage;
  beforeEach(() => {
    ls = fakeStorage();
    vi.stubGlobal('localStorage', ls);
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    resetAllProgress();
    settingsStore.reset();
    lastExportStore.reset();
    vi.useRealTimers();
  });

  it('記錄學習時記下用過的最晚時間（一分鐘內不重複寫）', () => {
    logActivity('kana');
    expect(clockStore.get()).toBe(NOW);
    expect(ls.getItem('nk.clock')).toBe(String(NOW));
    vi.setSystemTime(NOW + 30_000);
    logActivity('kana');
    expect(clockStore.get()).toBe(NOW);
    vi.setSystemTime(NOW + 5 * 60_000);
    logActivity('kana');
    expect(clockStore.get()).toBe(NOW + 5 * 60_000);
  });

  it('時間調回比上次早：偵測得到；確認現在的時間是對的以後，卡片、錯題本改成照現在，再從現在重新記', () => {
    const ahead = NOW + 30 * DAY_MS;
    vi.setSystemTime(ahead);
    const learning = review(newCard(ahead), 'good', ahead, 'n5-0002');
    const rev = review(reviewCard({ due: studyDayStart(ahead) }), 'good', ahead, 'n5-0003');
    srsStore.set({ cards: { 'n5-0002': learning, 'n5-0003': rev, 'n5-0004': reviewCard() }, days: {} });
    // 時鐘快的時候：n5-0005 按「記住了」之後又忘記（仍是錯題），n5-0006 忘記之後按了「記住了」（不是錯題）
    missStore.set({ 'n5-0005': { n: 2, t: ahead, ok: ahead - 1000 }, 'n5-0006': { n: 1, t: ahead - 1000, ok: ahead } });
    logActivity('review');
    vi.setSystemTime(NOW);
    const state = currentClockState();
    expect(state).toEqual({ kind: 'behind', last: ahead, cards: 2 });
    const mistakesBefore = vocabMistakes(missStore.get(), srsStore.get().cards).map((m) => m.id);
    confirmClock();
    expect(currentClockState().kind).toBe('ok');
    const cards = srsStore.get().cards;
    expect(cards['n5-0002']).toMatchObject({ due: NOW, last: NOW });
    expect(cards['n5-0003'].due).toBe(addDays(studyDayStart(NOW), rev.ivl));
    expect(cards['n5-0004']).toEqual(reviewCard());
    expect(vocabMistakes(missStore.get(), cards).map((m) => m.id)).toEqual(mistakesBefore);
    expect(Object.values(missStore.get()).every((m) => m.t <= NOW && m.ok <= NOW)).toBe(true);
    expect(clockStore.get()).toBe(NOW);
    expect(JSON.parse(ls.getItem('nk.srs')!).cards['n5-0002'].due).toBe(NOW);
  });

  it('時鐘快的時候忘記的卡，時間調回來（還沒確認）就在錯題本按「記住了」：真的從錯題本拿掉，確認時間以後也不會回來', () => {
    const ahead = NOW + 30 * DAY_MS;
    const mistakes = () => vocabMistakes(missStore.get(), srsStore.get().cards).map((m) => m.id);
    vi.setSystemTime(ahead);
    srsStore.set({ cards: { 'n5-0005': reviewCard({ ivl: 1, lapses: 1, last: ahead }) }, days: {} });
    recordVocabMiss('n5-0005');
    logActivity('review');
    vi.setSystemTime(NOW);
    expect(currentClockState().kind).toBe('behind');
    expect(mistakes()).toEqual(['n5-0005']);
    // 忘記的時間記在未來：「記住了」的時間要排在它後面，不然畫面說「已經從錯題本拿掉」，單字卻還在
    clearVocabMiss('n5-0005');
    expect(mistakes()).toEqual([]);
    confirmClock();
    expect(mistakes()).toEqual([]);
    expect(Object.values(missStore.get()).every((m) => m.t <= NOW && m.ok <= NOW)).toBe(true);
    // 之後（時間正常）再忘記一次，照樣回到錯題本
    vi.setSystemTime(NOW + 60_000);
    recordVocabMiss('n5-0005');
    expect(mistakes()).toEqual(['n5-0005']);
  });

  it('時鐘只快一點（不到會提醒的程度）時忘記的卡：校正後按「記住了」，還沒到那個時間就再忘記一次，照樣回到錯題本', () => {
    const ahead = NOW + CLOCK_SLACK_MS / 2;
    const mistakes = () => vocabMistakes(missStore.get(), srsStore.get().cards).map((m) => m.id);
    vi.setSystemTime(ahead);
    srsStore.set({ cards: { 'n5-0005': reviewCard({ ivl: 1, lapses: 1, last: ahead }) }, days: {} });
    recordVocabMiss('n5-0005');
    logActivity('review');
    vi.setSystemTime(NOW);
    expect(currentClockState().kind).toBe('ok');
    clearVocabMiss('n5-0005');
    expect(mistakes()).toEqual([]);
    // 「記住了」的時間排在忘記的時間（未來）之後：再忘記時也要排在「記住了」之後，不然這次忘記不算數
    vi.setSystemTime(NOW + 60_000);
    recordVocabMiss('n5-0005');
    expect(mistakes()).toEqual(['n5-0005']);
    expect(missStore.get()['n5-0005'].n).toBe(2);
  });

  it('手機時間是 2026 年以前（一定錯了）：不知道是哪一天，練習先不記在學習日曆上', () => {
    vi.setSystemTime(new Date(2000, 0, 1, 9));
    logActivity('kana');
    expect(activityStore.get()).toEqual({});
    expect(clockStore.get()).toBe(0);
    vi.setSystemTime(NOW);
    logActivity('kana');
    expect(activityStore.get()).toEqual({ [studyDayKey(NOW)]: { kana: 1 } });
  });

  it('手機時間是 2026 年以前：假名的進步曲線不記那一天，完成的課記成上次用的時間', () => {
    logActivity('kana');
    vi.setSystemTime(new Date(2000, 0, 1, 9));
    recordKana('h:あ', true);
    expect(kanaDaysStore.get()).toEqual({});
    setLessonDone(9, true);
    expect(lessonStore.get().done[9]).toBe(NOW);
    // 從來沒記過時間：記成 2026 年的第一天（不是 2000 年）
    clockStore.reset();
    setLessonDone(10, true);
    expect(lessonStore.get().done[10]).toBe(EARLIEST_TIME);
    // 時間改對以後照常記
    vi.setSystemTime(NOW);
    recordKana('h:い', true);
    expect(Object.keys(kanaDaysStore.get())).toEqual([studyDayKey(NOW)]);
    setLessonDone(11, true);
    expect(lessonStore.get().done[11]).toBe(NOW);
  });

  it('假名的進步曲線：以前時間錯的時候記的 2000 年那一筆不畫（不會把真正的曲線擠成一小段）', () => {
    const series = kanaMasterySeries({ '2000-01-01': { h: 1, k: 0 }, [studyDayKey(NOW - 3 * DAY_MS)]: { h: 5, k: 0 }, [studyDayKey(NOW)]: { h: 9, k: 1 } }, NOW);
    expect(series.h.map((p) => p.value)).toEqual([5, 5, 5, 9]);
    expect(series.k.at(-1)?.value).toBe(1);
  });

  it('全部清除也清掉記下的時間', () => {
    logActivity('kana');
    resetAllProgress();
    expect(clockStore.get()).toBe(0);
    expect(ls.getItem('nk.clock')).toBeNull();
  });
});
