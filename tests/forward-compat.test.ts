// 舊版的網站（快取的離線版、還開著沒重新整理的分頁）讀到新版寫的紀錄：
// 只修正認得、但格式不對的欄位，不認得的欄位存回去還在；備份匯出再匯入完全一樣
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeStorage, type FakeStorage } from './fakeStorage';
import {
  activityStore, addUsage, clearVocabMiss, exportBackup, importBackup, kanaDaysStore, kanaStore, lastExportStore, lessonStore, logActivity,
  missStore, recordKana, recordVocabMiss, recordWriting, resetAllProgress, saveCard, setHomework, setLessonDone, settingsStore, snapshotKana,
  srsStore, updateSettings, usageStore, writingStore,
} from '../src/state';
import { dayActivity, studySummary } from '../src/lib/stats';
import { streak } from '../src/lib/progress';
import { review, type CardState } from '../src/lib/srs';
import { mock } from '../src/data/mock/n4';
import { answeredCount, parseMockSaved, partKey, partSig, storedMock, withPartAnswers } from '../src/lib/mockSave';

const NOW = new Date(2026, 10, 11, 21, 0).getTime();
let ls: FakeStorage;
const stored = (key: string) => JSON.parse(ls.getItem(key) ?? 'null');
const card = (patch: Partial<CardState> = {}): CardState => ({ due: NOW - 3600_000, ivl: 3, ease: 2.5, reps: 2, lapses: 0, step: -1, last: NOW - 3 * 86_400_000, ...patch });

beforeEach(() => {
  ls = fakeStorage();
  vi.stubGlobal('localStorage', ls);
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => {
  // 還在用測試的 localStorage 時清掉：每一類紀錄都回到「沒有存過」，不影響別的測試檔
  resetAllProgress();
  settingsStore.reset();
  lastExportStore.reset();
  vi.useRealTimers();
});

describe('不認得的欄位存回去還在', () => {
  it('每日活動：新版的練習種類，舊版記一次假名、完成一課之後還在；合計只算認得的種類', () => {
    activityStore.load({ '2026-11-09': { drill: 30, verbs: 4 }, '2026-11-10': { kana: 20 }, '2026-11-11': { drill: 12, verbs: 3 } });
    logActivity('kana');
    setLessonDone(4, true);
    expect(stored('nk.activity')).toEqual({
      '2026-11-09': { drill: 30, verbs: 4 },
      '2026-11-10': { kana: 20 },
      '2026-11-11': { drill: 12, verbs: 3, kana: 1, lesson: 1 },
    });
    expect(dayActivity(activityStore.get(), '2026-11-11')).toMatchObject({ drill: 12, kana: 1, lesson: 1, total: 14 });
    expect(streak(activityStore.get(), NOW)).toBe(3);
    expect(studySummary(activityStore.get(), NOW).days).toBe(3);
  });

  it('每日活動：認得的種類不是數字就拿掉，不認得的照樣留著；日期不對、整天不是物件的不收', () => {
    activityStore.load({ '2026-11-11': { kana: 'x', review: 3, writing: null, verbs: 'y' }, 'bad-key': { kana: 1 }, '2026-11-10': 5 });
    expect(activityStore.get()).toEqual({ '2026-11-11': { review: 3, verbs: 'y' } });
    expect(dayActivity(activityStore.get(), '2026-11-11').total).toBe(3);
  });

  it('設定：新版的設定改了別的設定之後還在；認得的設定格式不對時用預設值', () => {
    settingsStore.load({ theme: 'neon', slow: true, newPerDay: 99, furiganaSize: 'L', voices: { a: 1 } });
    expect(settingsStore.get()).toMatchObject({ theme: 'system', slow: true, newPerDay: 50, reviewPerDay: 100 });
    updateSettings({ showRomaji: false });
    expect(stored('nk.settings')).toMatchObject({ furiganaSize: 'L', voices: { a: 1 }, showRomaji: false, slow: true, theme: 'system' });
  });

  it('假名：每個字多記的值留著；格式不對的欄位修正，key 或值不對的那一筆不收', () => {
    kanaStore.load({ 'h:あ': { c: 1, w: 0, s: 1, t: 5, ms: 820 }, 'k:ア': { c: 'x', w: 2, s: 0, t: 1 }, 'x:foo': { c: 1 }, 'h:い': 3 });
    recordKana('h:あ', true);
    recordKana('h:う', false);
    expect(stored('nk.kana')['h:あ']).toMatchObject({ c: 2, w: 0, s: 2, ms: 820 });
    expect(kanaStore.get()['k:ア']).toEqual({ c: 0, w: 2, s: 0, t: 1 });
    expect(Object.keys(kanaStore.get()).sort()).toEqual(['h:あ', 'h:う', 'k:ア']);
  });

  it('假名曲線：那天多記的數字（例如濁音）更新熟悉數量之後還在', () => {
    kanaDaysStore.load({ '2026-11-11': { h: 3, k: 0, hd: 7 } });
    kanaStore.load({ 'h:あ': { c: 3, w: 0, s: 3, t: 1 } });
    snapshotKana();
    expect(stored('nk.kanaDays')['2026-11-11']).toEqual({ h: 1, k: 0, hd: 7 });
  });

  it('單字卡：卡片多記的值、整份多的欄位、每天的作答紀錄多記的值，評分之後都還在', () => {
    srsStore.load({
      cards: { 'n5-0001': { ...card(), stab: 4.2 }, 'n9-0001': { ...card(), stab: 1 } },
      days: { '2026-11-11': { reviews: 1, fresh: 0, rev: 1, forgot: 0, secs: 40 } },
      fsrs: { w: [1, 2] },
    });
    const c = srsStore.get().cards['n5-0001'];
    saveCard('n5-0001', review(c, 'good', NOW, 'n5-0001'), false, { due: true, forgot: false });
    saveCard('n5-0002', review(card({ reps: 0, step: 0, ivl: 0 }), 'good', NOW, 'n5-0002'), true);
    const s = stored('nk.srs');
    expect(s.fsrs).toEqual({ w: [1, 2] });
    expect(s.cards['n5-0001']).toMatchObject({ stab: 4.2, reps: 3 });
    expect(s.cards['n9-0001'].stab).toBe(1);
    expect(s.days['2026-11-11']).toEqual({ reviews: 3, fresh: 1, rev: 2, forgot: 0, secs: 40 });
  });

  it('課程：多的欄位、作業、第一次完成的日期，完成一課、勾作業之後都還在；壞掉的 first 拿掉', () => {
    lessonStore.load({ done: { 1: 100, 2: 200 }, hw: { '1:0': true }, first: { 3: 300 }, notes: { 1: '複習' } });
    setLessonDone(4, true);
    setHomework('4:1', true);
    expect(stored('nk.lessons')).toEqual({ done: { 1: 100, 2: 200, 4: NOW }, hw: { '1:0': true, '4:1': true }, first: { 3: 300 }, notes: { 1: '複習' } });
    lessonStore.load({ done: { 1: 5, abc: 6 }, hw: { x: 'yes' }, first: { 0: 1 } });
    expect(lessonStore.get()).toEqual({ done: { 1: 5 }, hw: {} });
  });

  it('手寫、錯題本、AI 家教用量：多記的值留著', () => {
    writingStore.load({ 日: { n: 1, recall: 0, lastMistakes: 0, t: 1, best: 0.9 } });
    recordWriting('日', 'trace', 1);
    expect(stored('nk.writing')['日']).toMatchObject({ n: 2, lastMistakes: 1, best: 0.9 });
    missStore.load({ 'n5-0001': { n: 1, t: 1, ok: 0, src: 'quiz' } });
    recordVocabMiss('n5-0001');
    clearVocabMiss('n5-0001');
    expect(stored('nk.misses')['n5-0001']).toMatchObject({ n: 2, ok: NOW, src: 'quiz' });
    usageStore.load({ calls: 1, input: 10, output: 5, byModel: { m: { input: 10, output: 5, cacheWrite: 0, cacheRead: 0, cost: 0.1 } }, since: 123 });
    addUsage('m', 3, 2, false);
    expect(stored('nk.usage')).toMatchObject({ calls: 2, input: 13, since: 123, byModel: { m: { input: 13, output: 7, cost: 0.1 } } });
  });

  it('手改過的備份裡的 __proto__ 只是一般的 key，不會改到物件的原型', () => {
    srsStore.load(JSON.parse('{"cards":{"__proto__":{"due":1,"reps":5}},"days":{}}'));
    writingStore.load(JSON.parse('{"__proto__":{"n":1}}'));
    expect(Object.getPrototypeOf(srsStore.get().cards)).toBe(Object.prototype);
    expect(Object.getPrototypeOf(writingStore.get())).toBe(Object.prototype);
  });
});

describe('備份：匯出再匯入完全一樣', () => {
  it('每一類紀錄（含不認得的欄位）匯出 → 全部清除 → 匯入，內容和順序都一樣', () => {
    settingsStore.load({ theme: 'dark', reviewPerDay: 50, futureThing: 1 });
    kanaStore.load({ 'h:あ': { c: 3, w: 1, s: 2, t: 5, ms: 1 } });
    kanaDaysStore.load({ '2026-11-10': { h: 1, k: 0, hd: 2 } });
    lessonStore.load({ done: { 1: 100, 57: 200 }, hw: { '1:0': true }, first: { 2: 50 }, notes: {} });
    writingStore.load({ 日: { n: 1, recall: 1, lastMistakes: 0, t: 9, best: 1 } });
    srsStore.load({ cards: { 'n5-0001': { ...card(), stab: 2 } }, days: { '2026-11-10': { reviews: 2, fresh: 1, rev: 1, forgot: 0, secs: 3 } }, fsrs: {} });
    missStore.load({ 'n5-0001': { n: 1, t: 1, ok: 0, src: 'x' } });
    activityStore.load({ '2026-11-10': { kana: 3, verbs: 2 } });
    usageStore.load({ calls: 1, input: 1, output: 1, byModel: {}, since: 1 });
    const a = JSON.parse(exportBackup());
    resetAllProgress();
    settingsStore.reset();
    expect(importBackup(JSON.stringify(a))).toBe(9);
    const b = JSON.parse(exportBackup());
    expect(JSON.stringify(b.data)).toBe(JSON.stringify(a.data));
    // 瀏覽器裡存的也一樣
    for (const [key, value] of Object.entries(a.data)) expect(stored(key)).toEqual(value);
  });

  it('舊版的備份、以前的紀錄沒有「每天最多複習」：用預設的 100 張；「不限」是 0', () => {
    importBackup(JSON.stringify({ app: 'nihongo-classroom', version: 1, data: { 'nk.settings': { theme: 'dark', newPerDay: 15 } } }));
    expect(settingsStore.get()).toMatchObject({ theme: 'dark', newPerDay: 15, reviewPerDay: 100 });
    settingsStore.load({ reviewPerDay: 0 });
    expect(settingsStore.get().reviewPerDay).toBe(0);
    for (const bad of [-1, 'x', null]) {
      settingsStore.load({ reviewPerDay: bad });
      expect(settingsStore.get().reviewPerDay).toBe(100);
    }
  });
});

describe('模擬考作答', () => {
  const first = mock.sections[0];
  const key = partKey(first.id, first.parts[0].id);
  const key2 = partKey(first.id, first.parts[1].id);
  const items = first.parts[0].items;

  it('新版才有的題組、題目改過的題組、多的欄位：這個版本不用，但接著作答存回去還在', () => {
    const newer = {
      id: mock.id,
      started: NOW - 60_000,
      answers: { [key]: items.map(() => 0), 'x9/p1': [1, 2], [key2]: [0] },
      // key2 的題目在新版改過（指紋不一樣）
      sigs: { [key]: partSig(items), 'x9/p1': 'newer', [key2]: 'changed' },
      timer: { left: 600 },
    };
    const parsed = parseMockSaved(mock, JSON.parse(JSON.stringify(newer)), NOW);
    expect(parsed.answers[key2]).toBeUndefined();
    expect(answeredCount(parsed)).toBe(items.filter((it) => it.kind !== 'order').length);
    const third = partKey(first.id, first.parts[2].id);
    const next = withPartAnswers(mock, parsed, third, first.parts[2].items.map((_, i) => (i === 0 ? 0 : null)), NOW);
    const out = JSON.parse(JSON.stringify(storedMock(next)));
    expect(out.timer).toEqual({ left: 600 });
    expect(out.answers['x9/p1']).toEqual([1, 2]);
    expect(out.sigs['x9/p1']).toBe('newer');
    expect(out.answers[key2]).toEqual([0]);
    expect(out.sigs[key2]).toBe('changed');
    expect(out.answers[third][0]).toBe(0);
    expect(out.answers[key]).toEqual(parsed.answers[key]);
    // 讀回來和原本一樣
    expect(answeredCount(parseMockSaved(mock, out, NOW))).toBe(answeredCount(parsed) + 1);
  });

  it('全部重新做（空的作答）不帶舊的資料', () => {
    expect(storedMock({ id: mock.id, started: 0, answers: {}, sigs: {} })).toEqual({ id: mock.id, started: 0, answers: {}, sigs: {} });
  });
});
