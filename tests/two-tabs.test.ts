// 兩個分頁同時開著：同一份 localStorage、各自一份程式。
// 另一個分頁剛寫的紀錄不會被蓋掉；「復原匯入前的紀錄」跟著另一個分頁的匯入、全部清除更新
import { setMaxListeners } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeStorage, storageEvent, type FakeStorage } from './fakeStorage';
import { review, newCard } from '../src/lib/srs';

type State = typeof import('../src/state');
const NOW = new Date(2026, 10, 11, 21, 0).getTime();
const DAY = '2026-11-11';

/** 開兩個分頁。另一個分頁寫入時，瀏覽器才送 storage 事件給這個分頁（toA、toB），寫的那個分頁自己收不到 */
async function twoTabs(ls: FakeStorage = fakeStorage()) {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  vi.stubGlobal('localStorage', ls);
  const winA = new EventTarget();
  const winB = new EventTarget();
  // 每一類紀錄各聽一個 storage 事件（十幾個），不是忘了拿掉的監聽
  setMaxListeners(50, winA, winB);
  vi.stubGlobal('window', winA);
  vi.resetModules();
  const a: State = await import('../src/state');
  vi.stubGlobal('window', winB);
  vi.resetModules();
  const b: State = await import('../src/state');
  return {
    ls,
    a,
    b,
    toA: (key: string | null) => winA.dispatchEvent(storageEvent(key)),
    toB: (key: string | null) => winB.dispatchEvent(storageEvent(key)),
    /** A 按「上一頁」從瀏覽器的快取（bfcache）回來 */
    backA: () => winA.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true })),
  };
}

const stored = (ls: FakeStorage, key: string) => JSON.parse(ls.getItem(key) ?? 'null');
const backup = (data: Record<string, unknown>) => JSON.stringify({ app: 'nihongo-classroom', version: 1, data });

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('兩個分頁幾乎同時寫入', () => {
  it('另一個分頁剛記的練習（storage 事件還沒到）：先讀進來再加，兩邊的次數都在', async () => {
    const { ls, a, b, toA } = await twoTabs();
    a.logActivity('kana');
    // B 還沒收到 A 寫入的 storage 事件，就答了一題
    b.logActivity('review');
    b.logActivity('review');
    expect(stored(ls, 'nk.activity')[DAY]).toEqual({ kana: 1, review: 2 });
    expect(b.activityStore.get()[DAY]).toEqual({ kana: 1, review: 2 });
    toA('nk.activity');
    a.logActivity('kana');
    expect(stored(ls, 'nk.activity')[DAY]).toEqual({ kana: 2, review: 2 });
  });

  it('兩個分頁各評一張卡：兩張的評分、今天的作答次數都在（不會有一張被蓋掉、之後又出現一次）', async () => {
    const { ls, a, b } = await twoTabs();
    const card = review(newCard(NOW), 'good', NOW, 'x');
    a.saveCard('n5-0001', card, true);
    b.saveCard('n5-0002', card, true);
    const s = stored(ls, 'nk.srs');
    expect(Object.keys(s.cards).sort()).toEqual(['n5-0001', 'n5-0002']);
    expect(s.days[DAY]).toEqual({ reviews: 2, fresh: 2, rev: 0, forgot: 0 });
    expect(stored(ls, 'nk.activity')[DAY]).toEqual({ review: 2 });
  });

  it('另一個分頁全部清除之後（事件還沒到）才記的練習：不會把清掉的紀錄寫回去', async () => {
    const { ls, a, b, toB } = await twoTabs();
    a.logActivity('kana');
    toB('nk.activity'); // B 讀到 A 的紀錄
    expect(b.activityStore.get()[DAY]).toEqual({ kana: 1 });
    a.resetAllProgress();
    b.logActivity('writing');
    expect(stored(ls, 'nk.activity')).toEqual({ [DAY]: { writing: 1 } });
  });

  it('從瀏覽器的快取（上一頁）回來：在快取裡的時候另一個分頁改過的紀錄、匯入前的那一份，重新讀進來', async () => {
    const { a, b, backA } = await twoTabs();
    a.logActivity('kana');
    // A 在 bfcache 裡（收不到 storage 事件）的時候，B 記了練習、匯入了備份
    b.logActivity('writing');
    b.importBackup(backup({ 'nk.kana': {} }));
    let changed = 0;
    a.activityStore.subscribe(() => changed++);
    expect(a.activityStore.get()[DAY]).toEqual({ kana: 1 });
    expect(a.preImportStore.get()).toBeNull();
    backA();
    expect(changed).toBe(1);
    expect(a.activityStore.get()).toEqual({});
    expect(a.preImportStore.get()).not.toBeNull();
    // 沒有改過的不用重新讀
    backA();
    expect(changed).toBe(1);
  });

  it('存不進去（空間已滿）時，記憶體裡還沒存的紀錄不會因為比對而不見', async () => {
    const ls = fakeStorage();
    const { a } = await twoTabs(ls);
    a.logActivity('kana');
    ls.quota = ls.used() - 1;
    a.logActivity('kana');
    a.logActivity('kana');
    expect(a.activityStore.get()[DAY]).toEqual({ kana: 3 });
    expect(stored(ls, 'nk.activity')[DAY]).toEqual({ kana: 1 });
  });
});

describe('兩個分頁：復原匯入前的紀錄', () => {
  it('A 匯入後，已經開著的 B 也看得到「復原」；B 全部清除後，A 的「復原」不見了，按了也不會把清掉的紀錄換回來', async () => {
    const { ls, a, b, toA, toB } = await twoTabs();
    a.setLessonDone(1, true);
    a.setLessonDone(2, true);
    a.importBackup(backup({ 'nk.kana': { 'h:あ': { c: 1, w: 0, s: 1, t: 1 } } }));
    expect(b.preImportStore.get()).toBeNull();
    toB('nk.preImport');
    expect(b.preImportStore.get()?.at).toBe(a.preImportStore.get()?.at);
    b.resetAllProgress();
    toA('nk.preImport');
    toA('nk.lessons');
    expect(a.preImportStore.get()).toBeNull();
    expect(() => a.undoImport()).toThrow('沒有匯入前的紀錄');
    expect(stored(ls, 'nk.lessons')).toBeNull();
  });

  it('另一個分頁清空整個 localStorage（key 是 null）也一樣', async () => {
    const { ls, a, toA } = await twoTabs();
    a.importBackup(backup({ 'nk.kana': {} }));
    expect(a.preImportStore.get()).not.toBeNull();
    ls.clear();
    toA(null);
    expect(a.preImportStore.get()).toBeNull();
  });

  it('另一個分頁按了復原：這個分頁的「復原」也不見了', async () => {
    const { a, b, toA, toB } = await twoTabs();
    a.importBackup(backup({ 'nk.kana': {} }));
    toB('nk.preImport');
    b.undoImport();
    toA('nk.preImport');
    expect(a.preImportStore.get()).toBeNull();
  });
});
