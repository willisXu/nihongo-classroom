/**
 * 牌組的名稱、有沒有這個牌組、一輪最多排幾張：只用牌組摘要（data/vocab/meta.ts），不用載入單字資料。
 * 複習頁先顯示頁首、單字資料（7 副牌組）晚一點才載入（見 pages/Review.tsx），所以和 lib/vocab.ts 分開；
 * 從 lib/vocab.ts import 的地方照舊可以用。
 */
import { DECK_META } from '../data/vocab/meta';
import { courseLessonById, COURSE_LESSONS, kanaLessonById } from '../data/lessons/meta';

/** 課程單字的「牌組」代號：lesson-9 → 9（不是的話 null） */
export function lessonDeckId(deckId: string): number | null {
  const m = /^lesson-(\d+)$/.exec(deckId);
  return m ? Number(m[1]) : null;
}

/** 有沒有這個牌組（全部牌組、各牌組，或初級課程某一課的單字 lesson-N） */
export function deckExists(deckId: string): boolean {
  const lessonId = lessonDeckId(deckId);
  if (lessonId !== null) return !!courseLessonById(lessonId);
  return deckId === 'all' || DECK_META.some((d) => d.id === deckId);
}

/** 找不到牌組時的說明：五十音的課沒有單字卡，改練假名；其他是網址打錯了 */
export function missingDeckNote(deckId: string): { text: string; practice?: number } {
  const lessonId = lessonDeckId(deckId);
  if (lessonId !== null && kanaLessonById(lessonId)) return { text: `第 ${lessonId} 課是五十音課程，沒有單字卡。`, practice: lessonId };
  if (lessonId !== null) {
    const first = COURSE_LESSONS[0]?.id;
    const last = COURSE_LESSONS[COURSE_LESSONS.length - 1]?.id;
    return { text: `沒有第 ${lessonId} 課。課程的單字卡從第 ${first} 課到第 ${last} 課。` };
  }
  return { text: '網址可能打錯了。' };
}

export function deckTitle(deckId: string): string {
  const lessonId = lessonDeckId(deckId);
  if (lessonId !== null) return `第 ${lessonId} 課的單字`;
  if (deckId === 'all') return '全部牌組';
  return DECK_META.find((d) => d.id === deckId)?.title ?? '牌組';
}

/**
 * 這一輪最多學幾張新卡。課程某一課的單字（lesson-N）是學習者自己選要練的，不受每天新卡上限限制；
 * 在那裡學的新卡照樣算進今天學的新卡（srs.days 的 fresh），所以今天「全部牌組」能學的新卡會跟著變少，每天的份量不會暴增。
 * 其他牌組：每天的上限扣掉今天已經學的。
 */
export function newCardLimit(deckId: string, newPerDay: number, freshToday: number): number {
  return lessonDeckId(deckId) !== null ? Infinity : Math.max(0, newPerDay - freshToday);
}

/** 按一次「再複習一些」多排幾張（今天的複習到上限以後） */
export const MORE_REVIEWS = 20;

/**
 * 這一輪最多排幾張到期的複習卡：每天的上限（設定的「每天最多複習」，0 = 不限）扣掉今天已經複習的 revToday，
 * 加上按「再複習一些」多給的 extra。學習中的卡片不受限（見 srs.ts 的 buildSession）。
 * 課程某一課的單字（lesson-N）和新卡一樣不受上限限制：是學習者自己選要練的，而且只有一課的字。
 */
export function reviewCardLimit(deckId: string, perDay: number, revToday: number, extra = 0): number {
  if (lessonDeckId(deckId) !== null || perDay <= 0) return Infinity;
  return Math.max(0, perDay + extra - revToday);
}

/**
 * 按「再複習一些」以後的 extra：從今天已經複習的張數（revToday）起，再多排 MORE_REVIEWS 張。
 * 不累計按了幾次：離開複習頁再回來、重新整理（extra 從 0 開始），或今天已經複習得比上限多（練過某一課的單字、把上限調低），
 * 按一次就有卡片。這一頁之前多給、還沒做完的（extra 比超過上限的張數多）照樣留著。
 */
export function moreReviewsExtra(perDay: number, revToday: number, extra: number): number {
  return Math.max(extra, revToday - perDay) + MORE_REVIEWS;
}
