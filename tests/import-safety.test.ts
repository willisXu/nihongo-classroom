// 匯入備份：儲存空間不夠時不會只存一部分；匯入前的比較數字和各頁一致
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeStorage, type FakeStorage } from './fakeStorage';
import {
  activityStore, exportBackup, importBackup, kanaStore, lastExportStore, lessonStore, peekBackup, preImportStore, resetAllProgress, settingsStore,
  srsStore, undoImport,
} from '../src/state';
import { storageHealth } from '../src/state/store';
import { HIRA_KEYS, KATA_KEYS } from '../src/lib/progress';
import { kanaStates } from '../src/lib/stats';
import { DAKUON_ROWS } from '../src/data/kana';

const NOW = new Date(2026, 10, 11, 21, 0).getTime();
const KEYS = ['nk.settings', 'nk.kana', 'nk.kanaDays', 'nk.lessons', 'nk.writing', 'nk.srs', 'nk.misses', 'nk.activity', 'nk.usage'];
let ls: FakeStorage;
const snapshot = () => Object.fromEntries([...ls.data].filter(([k]) => k.startsWith('nk.')));

/** 用了一陣子的備份：56 課、n 張卡片、100 天 */
function bigBackup(n: number): string {
  const cards: Record<string, unknown> = {};
  for (let i = 1; i <= n; i++) cards[`n5-${String(i).padStart(4, '0')}`] = { due: NOW + i * 1000, ivl: 12, ease: 2.5, reps: 4, lapses: 0, step: -1, last: NOW - 1000 };
  const activity: Record<string, unknown> = {};
  for (let d = 1; d <= 100; d++) activity[`2026-07-${String((d % 28) + 1).padStart(2, '0')}`] = { kana: d, review: 2 * d };
  const done = Object.fromEntries(Array.from({ length: 56 }, (_, i) => [i + 1, NOW - i * 86_400_000]));
  return JSON.stringify({
    app: 'nihongo-classroom',
    version: 1,
    exportedAt: new Date(NOW).toISOString(),
    data: { 'nk.lessons': { done, hw: {} }, 'nk.srs': { cards, days: {} }, 'nk.activity': activity, 'nk.kana': { 'h:あ': { c: 9, w: 0, s: 9, t: 1 } } },
  });
}

/** 這個瀏覽器原本的紀錄：學了幾天 */
function smallRecords() {
  lessonStore.load({ done: { 1: 1, 2: 2, 3: 3 }, hw: {} });
  kanaStore.load({ 'h:い': { c: 3, w: 0, s: 3, t: 1 } });
  activityStore.load({ '2026-11-01': { kana: 20 } });
}

beforeEach(() => {
  ls = fakeStorage();
  vi.stubGlobal('localStorage', ls);
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  resetAllProgress();
  settingsStore.reset();
  lastExportStore.reset();
});
afterEach(() => {
  ls.quota = Infinity;
  resetAllProgress();
  settingsStore.reset();
  lastExportStore.reset();
  vi.useRealTimers();
});

describe('儲存空間不夠時匯入', () => {
  it('存到一半空間不夠：全部換回匯入前（記憶體和瀏覽器裡的都是），說「儲存空間不夠，這次沒有匯入」', () => {
    smallRecords();
    const before = snapshot();
    const memBefore = exportBackup();
    // 同一個網址底下的其他網站用掉大部分空間：只剩 3,000 字
    ls.setItem('other-site', 'z'.repeat(1000));
    ls.quota = ls.used() + 3000;
    const failedBefore = storageHealth.failed();
    expect(() => importBackup(bigBackup(300))).toThrow('儲存空間不夠，這次沒有匯入');
    expect(snapshot()).toEqual(before);
    expect(JSON.parse(exportBackup()).data).toEqual(JSON.parse(memBefore).data);
    expect(Object.keys(lessonStore.get().done)).toEqual(['1', '2', '3']);
    // 沒有匯入：不留匯入前的那一份、不算剛備份過；換回去成功就不跳出「存不了學習紀錄」
    expect(preImportStore.get()).toBeNull();
    expect(lastExportStore.get()).toBe(0);
    expect(storageHealth.failed()).toBe(failedBefore);
  });

  it('空間夠放匯入的紀錄、不夠放匯入前的那一份：匯入完成，但只能在這次開著網頁時復原', () => {
    smallRecords();
    const text = bigBackup(300);
    // 放得下匯入的紀錄（換掉原本的），再多 100 字就滿了
    ls.quota = ls.used() + text.length + 100;
    expect(importBackup(text)).toBe(4);
    expect(Object.keys(JSON.parse(ls.getItem('nk.srs')!).cards)).toHaveLength(300);
    expect(ls.getItem('nk.preImport')).toBeNull();
    expect(preImportStore.get()).not.toBeNull();
    expect(preImportStore.kept()).toBe(false);
    // 復原（匯入前的紀錄比較小，放得下）
    undoImport();
    expect(Object.keys(lessonStore.get().done)).toEqual(['1', '2', '3']);
    expect(JSON.parse(ls.getItem('nk.lessons')!).done).toEqual({ 1: 1, 2: 2, 3: 3 });
    expect(srsStore.get().cards).toEqual({});
    expect(preImportStore.get()).toBeNull();
  });

  it('空間都夠：匯入前的那一份存進瀏覽器，可以復原', () => {
    smallRecords();
    importBackup(bigBackup(50));
    expect(preImportStore.kept()).toBe(true);
    expect(JSON.parse(ls.getItem('nk.preImport')!).backup).toContain('"h:い"');
  });

  it('上一次匯入留的那一份：這次匯入失敗時放回去，仍然可以復原上一次的匯入', () => {
    smallRecords();
    importBackup(bigBackup(5));
    const prev = ls.getItem('nk.preImport');
    expect(prev).not.toBeNull();
    const before = snapshot();
    ls.quota = ls.used() + 2000;
    expect(() => importBackup(bigBackup(300))).toThrow('儲存空間不夠');
    expect(snapshot()).toEqual(before);
    expect(ls.getItem('nk.preImport')).toBe(prev);
    ls.quota = Infinity;
    undoImport();
    expect(Object.keys(lessonStore.get().done)).toEqual(['1', '2', '3']);
  });

  it('復原時空間不夠：什麼都不改，仍然是匯入後的紀錄，之後還可以再試', () => {
    // 原本的紀錄很多，匯入一份很小的備份（空間不夠放匯入前的那一份）；之後空間被別的網站用掉
    srsStore.load(JSON.parse(bigBackup(300)).data['nk.srs']);
    ls.quota = ls.used() + 100;
    importBackup(JSON.stringify({ app: 'nihongo-classroom', version: 1, data: { 'nk.kana': {} } }));
    expect(srsStore.get().cards).toEqual({});
    expect(preImportStore.kept()).toBe(false);
    ls.setItem('other-site', 'z'.repeat(ls.quota - ls.used() - 20));
    const before = snapshot();
    expect(() => undoImport()).toThrow('儲存空間不夠，這次沒有復原');
    expect(snapshot()).toEqual(before);
    expect(srsStore.get().cards).toEqual({});
    expect(preImportStore.get()).not.toBeNull();
    // 清出空間後再按一次就好
    ls.removeItem('other-site');
    undoImport();
    expect(Object.keys(srsStore.get().cards)).toHaveLength(300);
    expect(Object.keys(JSON.parse(ls.getItem('nk.srs')!).cards)).toHaveLength(300);
  });

  it('復原時先拿掉留著的那一份騰出空間：剛好放得下時照樣復原成功', () => {
    srsStore.load(JSON.parse(bigBackup(300)).data['nk.srs']);
    importBackup(JSON.stringify({ app: 'nihongo-classroom', version: 1, data: { 'nk.kana': {} } }));
    expect(preImportStore.kept()).toBe(true);
    // 只剩 500 字：要換回來的單字卡放不下，但留著的那一份拿掉以後就夠了
    ls.quota = ls.used() + 500;
    undoImport();
    expect(Object.keys(srsStore.get().cards)).toHaveLength(300);
  });

  it('瀏覽器封鎖網站資料（讀都讀不到）：照舊匯入到記憶體裡，這次開著網頁時能用', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('SecurityError');
      },
      removeItem: () => {
        throw new Error('SecurityError');
      },
    });
    expect(importBackup(bigBackup(3))).toBe(4);
    expect(Object.keys(srsStore.get().cards)).toHaveLength(3);
    expect(preImportStore.kept()).toBe(false);
    vi.stubGlobal('localStorage', ls);
  });

  it('匯入成功：每一類都存進瀏覽器，和記憶體裡的一樣', () => {
    importBackup(bigBackup(20));
    for (const key of KEYS) {
      const raw = ls.getItem(key);
      if (raw) expect(JSON.parse(exportBackup()).data[key]).toEqual(JSON.parse(raw));
    }
  });
});

describe('匯入前的比較：熟悉的假名只算清音（和學習紀錄頁、首頁一致）', () => {
  it('清音、濁音都熟悉：最多 92', () => {
    const all: Record<string, { c: number; w: number; s: number; t: number }> = {};
    for (const k of [...HIRA_KEYS, ...KATA_KEYS]) all[k] = { c: 3, w: 0, s: 3, t: 1 };
    for (const row of DAKUON_ROWS) for (const cell of row.cells) if (cell) {
      all[`h:${cell.h}`] = { c: 3, w: 0, s: 3, t: 1 };
      all[`k:${cell.k}`] = { c: 3, w: 0, s: 3, t: 1 };
    }
    expect(Object.keys(all).length).toBeGreaterThan(92);
    kanaStore.load(all);
    const p = peekBackup(exportBackup());
    expect(p.current.kana).toBe(92);
    expect(p.backup.kana).toBe(92);
    expect(kanaStates(all, 'h').mastered + kanaStates(all, 'k').mastered).toBe(92);
  });
});
