// 匯入備份時留的「匯入前的紀錄」（nk.preImport）可以犧牲：它佔住空間、之後的學習紀錄存不進去時，
// 先放掉存在瀏覽器裡的那一份再存一次；記憶體裡的留著，這次開著網頁時照樣能復原
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeStorage, type FakeStorage } from './fakeStorage';
import { newCard, review } from '../src/lib/srs';

type State = typeof import('../src/state');
type StoreModule = typeof import('../src/state/store');
const NOW = new Date(2026, 10, 11, 21, 0).getTime();
const PRE_IMPORT = 'nk.preImport';

/**
 * 重新打開網站（重新載入模組）：「存不了學習紀錄」的提醒只要出現過就一直在，
 * 別的測試檔可能已經讓它出現了，這裡要從「沒有存檔失敗過」開始
 */
async function openSite(ls: FakeStorage) {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  vi.stubGlobal('localStorage', ls);
  vi.resetModules();
  const st: State = await import('../src/state');
  const { storageHealth }: StoreModule = await import('../src/state/store');
  return { st, storageHealth };
}

/** 備份檔：n 張單字卡 */
function backupWithCards(n: number): string {
  const cards: Record<string, unknown> = {};
  for (let i = 1; i <= n; i++) cards[`n5-${String(i).padStart(4, '0')}`] = { due: NOW + i * 1000, ivl: 12, ease: 2.5, reps: 4, lapses: 0, step: -1, last: NOW - 1000 };
  return JSON.stringify({ app: 'nihongo-classroom', version: 1, exportedAt: new Date(NOW).toISOString(), data: { 'nk.srs': { cards, days: {} } } });
}

const storedCards = (ls: FakeStorage) => JSON.parse(ls.getItem('nk.srs') ?? '{"cards":{}}').cards as Record<string, unknown>;

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('匯入前的紀錄佔住空間時', () => {
  it('匯入後空間剛好用完，再複習一張新卡：放掉瀏覽器裡的那一份，這張卡存得進去，不顯示「存不了學習紀錄」；這次開著網頁時照樣能復原', async () => {
    const ls = fakeStorage();
    const { st, storageHealth } = await openSite(ls);
    st.lessonStore.load({ done: { 1: 1, 2: 2, 3: 3 }, hw: {} });
    st.importBackup(backupWithCards(50));
    expect(st.preImportStore.kept()).toBe(true);
    expect(ls.getItem(PRE_IMPORT)).not.toBeNull();
    // 同一個來源的配額剛好用完（匯入的紀錄和匯入前的那一份都放得下，再多一個字就不行）
    ls.quota = ls.used();
    const before = st.preImportStore.get();
    let notified = 0;
    st.preImportStore.subscribe(() => notified++);

    const card = review(newCard(NOW), 'good', NOW, 'n5-0999');
    st.saveCard('n5-0999', card, true);

    // 這張卡存進瀏覽器了
    expect(storedCards(ls)['n5-0999']).toEqual(card);
    expect(Object.keys(storedCards(ls))).toHaveLength(51);
    expect(storageHealth.failed()).toBe(false);
    // 匯入前的那一份從瀏覽器放掉了，記憶體裡還在；設定頁收到通知（內容一樣、換了一個物件，畫面才會重畫）
    expect(ls.getItem(PRE_IMPORT)).toBeNull();
    expect(st.preImportStore.kept()).toBe(false);
    expect(st.preImportStore.get()).toEqual(before);
    expect(st.preImportStore.get()).not.toBe(before);
    expect(notified).toBe(1);

    // 之後的紀錄照常存，不會再通知一次
    st.logActivity('kana');
    expect(storageHealth.failed()).toBe(false);
    expect(notified).toBe(1);

    // 這次開著網頁時仍然可以復原匯入
    st.undoImport();
    expect(Object.keys(st.lessonStore.get().done)).toEqual(['1', '2', '3']);
    expect(JSON.parse(ls.getItem('nk.lessons')!).done).toEqual({ 1: 1, 2: 2, 3: 3 });
    expect(st.srsStore.get().cards).toEqual({});
    expect(ls.getItem('nk.srs')).toBeNull();
    expect(st.preImportStore.get()).toBeNull();
    expect(storageHealth.failed()).toBe(false);
  });

  it('放掉之後還是存不了（同一個來源的其他網站把空間用完了）：照舊顯示「存不了學習紀錄」，記憶體裡的紀錄和匯入前的那一份都還在', async () => {
    const ls = fakeStorage();
    const { st, storageHealth } = await openSite(ls);
    st.lessonStore.load({ done: { 1: 1 }, hw: {} });
    st.importBackup(backupWithCards(5));
    // 空間比現在用的還少「匯入前的那一份」那麼多：放掉它以後剛好全滿，多一個字都放不下
    ls.quota = ls.used() - (PRE_IMPORT.length + ls.getItem(PRE_IMPORT)!.length);
    let warned = 0;
    storageHealth.subscribe(() => warned++);
    expect(storageHealth.failed()).toBe(false);

    const card = review(newCard(NOW), 'good', NOW, 'n5-0999');
    st.saveCard('n5-0999', card, true);

    // 先試過放掉匯入前的那一份
    expect(ls.getItem(PRE_IMPORT)).toBeNull();
    expect(st.preImportStore.kept()).toBe(false);
    // 還是存不進去：提醒照舊出現（只通知一次），瀏覽器裡的仍是上一次存的
    expect(storageHealth.failed()).toBe(true);
    expect(warned).toBe(1);
    expect(Object.keys(storedCards(ls))).toHaveLength(5);
    // 頁面照常運作：記憶體裡有這張卡，匯入前的那一份也還能在這次開著網頁時復原
    expect(st.srsStore.get().cards['n5-0999']).toEqual(card);
    expect(st.preImportStore.get()).not.toBeNull();

    // 已經沒有可以放掉的了：之後存不進去的紀錄只存一次，不白白多存一次
    const setItem = vi.spyOn(ls, 'setItem');
    st.lessonStore.load({ done: { 1: 1, 2: 2 }, hw: {} });
    expect(setItem).toHaveBeenCalledTimes(1);
    expect(ls.getItem('nk.lessons')).toBeNull();
    expect(st.lessonStore.get().done).toEqual({ 1: 1, 2: 2 });
  });
});
