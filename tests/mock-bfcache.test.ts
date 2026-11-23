// 模擬考頁按「上一頁」從瀏覽器的快取（bfcache）回來：在快取裡的這段時間收不到 storage 事件，
// 另一個分頁改過存著的作答（作答、全部重新做、全部清除）就要重新讀，自己讀寫的不算（lib/mockSave.ts 的 trackStored）
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeStorage, type FakeStorage } from './fakeStorage';
import { mock } from '../src/data/mock/n4';
import { MOCK_KEY } from '../src/state';
import { readJSON, removeKey, writeJSON } from '../src/state/store';
import { answeredCount, emptyMock, parseMockSaved, partKey, storedMock, trackStored, withPartAnswers, type MockSaved } from '../src/lib/mockSave';

const first = mock.sections[0];
const PART1 = partKey(first.id, first.parts[0].id);
const PART2 = partKey(first.id, first.parts[1].id);
const NOW = Date.UTC(2026, 9, 28, 4);
/** 只答第一題 */
const firstOnly = (key: string) => first.parts[key === PART1 ? 0 : 1].items.map((_, i) => (i === 0 ? 0 : null));

/** 一個分頁的模擬考頁：照頁面的做法讀、寫、清掉存著的作答（見 pages/Mock.tsx） */
function openPage() {
  const stored = trackStored(() => readJSON(MOCK_KEY));
  let saved: MockSaved = parseMockSaved(mock, stored.note(), NOW);
  return {
    answered: () => answeredCount(saved),
    /** 作答一個題組（存進瀏覽器） */
    answer(key: string) {
      saved = withPartAnswers(mock, saved, key, firstOnly(key), NOW);
      writeJSON(MOCK_KEY, storedMock(saved));
      stored.note();
    },
    /** 全部重新做 */
    restart() {
      removeKey(MOCK_KEY);
      stored.note();
      saved = emptyMock(mock);
    },
    /** 從 bfcache 回來（pageshow 的 persisted）：另一個分頁改過就重新讀；回傳有沒有重新讀 */
    backFromCache(): boolean {
      if (!stored.changed()) return false;
      saved = parseMockSaved(mock, stored.note(), NOW);
      return true;
    },
  };
}

let ls: FakeStorage;
beforeEach(() => {
  ls = fakeStorage();
  vi.stubGlobal('localStorage', ls);
});

describe('模擬考頁從瀏覽器的快取（bfcache）回來', () => {
  it('另一個分頁作答過：重新讀進來，接著作答不會把它蓋掉', () => {
    const a = openPage();
    a.answer(PART1);
    // A 在快取裡的時候，B 接著做了第二個題組
    const b = openPage();
    b.answer(PART2);
    expect(a.answered()).toBe(1);
    expect(a.backFromCache()).toBe(true);
    expect(a.answered()).toBe(2);
    // 讀進來之後就一樣了，不用再讀一次
    expect(a.backFromCache()).toBe(false);
    // A 接著作答：B 的作答還在
    a.answer(PART1);
    expect(answeredCount(parseMockSaved(mock, readJSON(MOCK_KEY), NOW))).toBe(2);
  });

  it('另一個分頁按了「全部重新做」或設定頁的「全部清除」：存著的作答不見了也要重新讀，不會把清掉的寫回去', () => {
    const a = openPage();
    a.answer(PART1);
    const b = openPage();
    b.restart();
    expect(a.backFromCache()).toBe(true);
    expect(a.answered()).toBe(0);
    expect(ls.getItem(MOCK_KEY)).toBeNull();
    // 「全部清除」是直接拿掉存著的那一筆
    a.answer(PART2);
    ls.removeItem(MOCK_KEY);
    expect(a.backFromCache()).toBe(true);
    expect(a.answered()).toBe(0);
  });

  it('沒有別的分頁改過：這個分頁自己讀到、寫進去、清掉的都不算，不重新讀（題目不會無故重新出）', () => {
    // 還沒作答（什麼都沒存）
    const a = openPage();
    expect(a.backFromCache()).toBe(false);
    a.answer(PART1);
    expect(a.backFromCache()).toBe(false);
    a.answer(PART2);
    expect(a.backFromCache()).toBe(false);
    // 重新整理後接著做（讀到存著的作答）
    const again = openPage();
    expect(again.answered()).toBe(2);
    expect(again.backFromCache()).toBe(false);
    again.restart();
    expect(again.backFromCache()).toBe(false);
  });

  it('存著的資料讀不懂（壞掉了）和沒有存一樣，不會每次回來都重新讀', () => {
    ls.setItem(MOCK_KEY, '{');
    const a = openPage();
    expect(a.answered()).toBe(0);
    expect(a.backFromCache()).toBe(false);
    ls.removeItem(MOCK_KEY);
    expect(a.backFromCache()).toBe(false);
  });
});
