// 備份：匯出、匯入（覆蓋）、壞掉的檔案不會清掉資料
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  activityStore, exportBackup, importBackup, kanaDaysStore, kanaStore, lastExportStore, lessonStore, missStore, peekBackup, preImportStore,
  MOCK_KEY, resetAllProgress, settingsStore, srsStore, undoImport, updateSettings,
} from '../src/state';
import { dayActivity } from '../src/lib/stats';

const card = { due: 1_800_000_000_000, ivl: 3, ease: 2.5, reps: 2, lapses: 0, step: -1, last: 1_790_000_000_000 };

afterEach(() => resetAllProgress());

describe('備份', () => {
  it('課文練習題的學習紀錄（drill）跟著備份，也算進每天的練習次數', () => {
    activityStore.set({ '2026-10-28': { drill: 5, kana: 2 } });
    const text = exportBackup();
    resetAllProgress();
    importBackup(text);
    expect(activityStore.get()['2026-10-28']).toEqual({ drill: 5, kana: 2 });
    expect(dayActivity(activityStore.get(), '2026-10-28')).toMatchObject({ drill: 5, total: 7 });
  });

  it('全部清除也清掉模擬考做到一半的作答', () => {
    const removed: string[] = [];
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: (k: string) => void removed.push(k) });
    try {
      resetAllProgress();
      expect(removed).toContain(MOCK_KEY);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('匯出再匯入，紀錄完全一樣', () => {
    kanaStore.set({ 'h:あ': { c: 3, w: 1, s: 2, t: 5 } });
    srsStore.set({ cards: { 'n5-0001': card }, days: { '2026-10-13': { reviews: 2, fresh: 1, rev: 1, forgot: 0 } } });
    kanaDaysStore.set({ '2026-10-13': { h: 1, k: 0 } });
    const text = exportBackup();
    resetAllProgress();
    expect(importBackup(text)).toBe(9);
    expect(kanaStore.get()).toEqual({ 'h:あ': { c: 3, w: 1, s: 2, t: 5 } });
    expect(srsStore.get().cards['n5-0001']).toEqual(card);
    expect(kanaDaysStore.get()).toEqual({ '2026-10-13': { h: 1, k: 0 } });
  });

  it('匯出不縮排（檔案小一半）；以前縮排的備份檔照樣匯入', () => {
    srsStore.set({ cards: { 'n5-0001': card }, days: {} });
    const text = exportBackup();
    expect(text).not.toContain('\n');
    const indented = JSON.stringify(JSON.parse(text), null, 2);
    expect(text.length).toBeLessThan(indented.length);
    resetAllProgress();
    expect(importBackup(indented)).toBe(9);
    expect(srsStore.get().cards['n5-0001']).toEqual(card);
  });

  it('檔案裡有一類資料格式不對：什麼都不改，也不會顯示成功', () => {
    srsStore.set({ cards: { 'n5-0001': card }, days: {} });
    const bad = JSON.stringify({ app: 'nihongo-classroom', version: 1, data: { 'nk.kana': {}, 'nk.srs': null } });
    expect(() => importBackup(bad)).toThrow(/沒有匯入任何東西/);
    expect(srsStore.get().cards['n5-0001']).toEqual(card);
  });

  it('比較新版的網站匯出的備份不匯入', () => {
    srsStore.set({ cards: { 'n5-0001': card }, days: {} });
    expect(() => importBackup(JSON.stringify({ app: 'nihongo-classroom', version: 2, data: { 'nk.srs': {} } }))).toThrow(/新版/);
    expect(srsStore.get().cards['n5-0001']).toEqual(card);
  });

  it('比較舊的備份沒有的項目（錯題本、假名曲線）會清空，不和原本的紀錄混在一起', () => {
    missStore.set({ 'n5-0002': { n: 2, t: 1, ok: 0 } });
    kanaDaysStore.set({ '2026-10-12': { h: 3, k: 0 } });
    const old = JSON.stringify({ app: 'nihongo-classroom', version: 1, data: { 'nk.kana': {}, 'nk.srs': { cards: { 'n5-0001': card }, days: {} } } });
    expect(importBackup(old)).toBe(2);
    expect(missStore.get()).toEqual({});
    expect(kanaDaysStore.get()).toEqual({});
    expect(srsStore.get().cards['n5-0001']).toEqual(card);
  });

  it('卡片缺了到期時間就不收（不會被排到十年後）；缺了學習階段的複習卡當成已畢業', () => {
    const { due: _due, ...noDue } = card;
    const { step: _step, ...noStep } = card;
    importBackup(JSON.stringify({ app: 'nihongo-classroom', version: 1, data: { 'nk.srs': { cards: { a: noDue, b: noStep }, days: { 'not-a-day': { reviews: 1 }, '2026-10-13': { reviews: 1 } } } } }));
    expect(srsStore.get().cards.a).toBeUndefined();
    expect(srsStore.get().cards.b.step).toBe(-1);
    expect(Object.keys(srsStore.get().days)).toEqual(['2026-10-13']);
  });

  it('一類紀錄都沒有的檔案不匯入（不會把現有紀錄清光還說成功）', () => {
    srsStore.set({ cards: { 'n5-0001': card }, days: {} });
    expect(() => importBackup(JSON.stringify({ app: 'nihongo-classroom', version: 1, data: {} }))).toThrow(/沒有任何學習紀錄/);
    expect(() => peekBackup(JSON.stringify({ app: 'nihongo-classroom', version: 1, data: { other: 1 } }))).toThrow(/沒有任何學習紀錄/);
    expect(srsStore.get().cards['n5-0001']).toEqual(card);
  });

  it('匯入前先看內容：匯出時間、課程／假名／單字／天數，和目前的紀錄對照', () => {
    lessonStore.set({ done: { 1: 1 }, hw: {} });
    kanaStore.set({ 'h:あ': { c: 3, w: 0, s: 3, t: 5 }, 'h:い': { c: 1, w: 0, s: 1, t: 5 } });
    activityStore.set({ '2026-10-12': { kana: 3 }, '2026-10-13': { review: 2 } });
    const old = exportBackup();
    srsStore.set({ cards: { 'n5-0001': card, 'n5-0002': { ...card, reps: 0 } }, days: {} });
    kanaStore.set({ 'h:あ': { c: 3, w: 0, s: 3, t: 5 }, 'h:い': { c: 3, w: 0, s: 3, t: 6 } });
    lessonStore.set({ done: { 1: 1, 2: 2 }, hw: {} });
    const p = peekBackup(old);
    expect(p.exportedAt).toBeGreaterThan(Date.now() - 60_000);
    expect(p.backup).toEqual({ lessons: 1, kana: 1, words: 0, days: 2 });
    expect(p.current).toEqual({ lessons: 2, kana: 2, words: 1, days: 2 });
    // 很舊的備份沒有匯出時間
    expect(peekBackup(JSON.stringify({ app: 'nihongo-classroom', version: 1, data: { 'nk.kana': {} } })).exportedAt).toBeNull();
  });

  it('比較新版匯出的備份裡、這個版本不認得的卡片：匯入前的比較不算（和各頁一致），但紀錄照樣留著', () => {
    const newer = JSON.stringify({
      app: 'nihongo-classroom',
      version: 1,
      data: { 'nk.srs': { cards: { 'n4plus-0001': card, 'n6-0001': card, 'n6-0002': card }, days: {} } },
    });
    expect(peekBackup(newer).backup.words).toBe(1);
    importBackup(newer);
    expect(Object.keys(srsStore.get().cards).sort()).toEqual(['n4plus-0001', 'n6-0001', 'n6-0002']);
    expect(peekBackup(exportBackup()).current.words).toBe(1);
  });

  it('第 9–56 課的完成紀錄（含第一次完成的日期、作業）匯出再匯入都在', () => {
    lessonStore.set({ done: { 1: 1, 9: 9, 33: 33, 56: 56 }, hw: { '33:0': true, '56:4': true }, first: { 20: 20 } });
    const before = lessonStore.get();
    const text = exportBackup();
    resetAllProgress();
    importBackup(text);
    expect(lessonStore.get()).toEqual(before);
    expect(peekBackup(text).backup.lessons).toBe(4);
  });

  it('壞掉或手改過的備份：課次不是正整數的不收；比較的數字只算課程裡有的課、認得的單字卡', () => {
    const junk = JSON.stringify({
      app: 'nihongo-classroom',
      version: 1,
      data: {
        'nk.lessons': { done: { abc: 1, 0: 2, '-3': 3, 1.5: 4, 57: 5, 1: 6 }, hw: {}, first: { abc: 1, 2: 2 } },
        'nk.srs': { cards: { 'zzz-0001': card, 'n5-9999': card, 'n4-0001': card }, days: {} },
      },
    });
    const p = peekBackup(junk);
    expect(p.backup.lessons).toBe(1);
    expect(p.backup.words).toBe(1);
    importBackup(junk);
    // 比現在的課多的課次留著（之後的版本用得到），亂寫的課次不收
    expect(Object.keys(lessonStore.get().done).sort()).toEqual(['1', '57']);
    expect(lessonStore.get().first).toEqual({ 2: 2 });
  });

  it('匯入錯了可以復原；匯入後從現在起算多久沒備份', () => {
    srsStore.set({ cards: { 'n5-0001': card }, days: {} });
    lessonStore.set({ done: { 1: 1, 2: 2 }, hw: {} });
    lastExportStore.set(123);
    const empty = JSON.stringify({ app: 'nihongo-classroom', version: 1, data: { 'nk.kana': {} } });
    importBackup(empty);
    expect(srsStore.get().cards).toEqual({});
    expect(lessonStore.get().done).toEqual({});
    expect(lastExportStore.get()).toBeGreaterThan(Date.now() - 60_000);
    expect(preImportStore.get()).not.toBeNull();
    undoImport();
    expect(srsStore.get().cards['n5-0001']).toEqual(card);
    expect(lessonStore.get().done).toEqual({ 1: 1, 2: 2 });
    expect(lastExportStore.get()).toBe(123);
    expect(preImportStore.get()).toBeNull();
    expect(() => undoImport()).toThrow(/沒有匯入前的紀錄/);
  });

  it('以前另外存的「自動發音：關」，沒有其他設定時也沿用；改過之後舊的那一份拿掉', async () => {
    vi.resetModules();
    const saved: Record<string, string> = { 'nk.autoplay': 'false' };
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => saved[k] ?? null,
      setItem: (k: string, v: string) => {
        saved[k] = v;
      },
      removeItem: (k: string) => {
        delete saved[k];
      },
    });
    try {
      const st = await import('../src/state');
      expect(st.settingsStore.get().autoplay).toBe(false);
      st.updateSettings({ autoplay: true });
      expect(saved['nk.autoplay']).toBeUndefined();
      expect(JSON.parse(saved['nk.settings']).autoplay).toBe(true);
    } finally {
      vi.unstubAllGlobals();
      vi.resetModules();
    }
  });

  it('全部清除時，匯入前留的那一份也清掉', () => {
    importBackup(JSON.stringify({ app: 'nihongo-classroom', version: 1, data: { 'nk.kana': {} } }));
    expect(preImportStore.get()).not.toBeNull();
    resetAllProgress();
    expect(preImportStore.get()).toBeNull();
  });

  it('全部清除也清掉上次匯出備份的時間：新的紀錄從頭算多久沒備份（不會最多 14 天都不提醒）', () => {
    const removed: string[] = [];
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: (k: string) => void removed.push(k) });
    try {
      lastExportStore.set(Date.now());
      resetAllProgress();
      expect(lastExportStore.get()).toBe(0);
      expect(removed).toContain('nk.lastExport');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('「自動發音」放在設定裡，跟著備份走', () => {
    updateSettings({ autoplay: false });
    const text = exportBackup();
    updateSettings({ autoplay: true });
    importBackup(text);
    expect(settingsStore.get().autoplay).toBe(false);
    updateSettings({ autoplay: true });
  });

  it('不是備份檔', () => {
    expect(() => importBackup('{')).toThrow(/JSON/);
    expect(() => importBackup(JSON.stringify({ app: 'other', data: {} }))).toThrow(/不是日文自學教室的備份/);
  });
});
