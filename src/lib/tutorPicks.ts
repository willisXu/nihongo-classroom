/**
 * 首頁推薦的 AI 家教情境：先推薦現在這一課搭配的情境，其餘照日期在全部情境裡輪流（每天換一批，三個不重複）。
 * 還在學五十音、上 N5 課程時，不推薦只出現在 N4 課程的情境（請假、接待客戶…要用 N4 的文法）。
 * 另外是 AI 出題參考的單字（quizWordIds）。
 */
import { COURSE_LESSONS } from '../data/lessons/meta';
import { SCENARIOS, type Purpose, type Scenario } from '../data/scenarios';
import type { LessonProgress, TutorLevel } from '../state';
import { daysBetween } from './date';
import { kanaCourseDone, nextCourseLesson, nextLesson, suggestedLevel } from './progress';

/** 只出現在 N4 課程的情境：課程裡第一次連到它的課是 N4 的課（情境資料沒有標程度） */
export const N4_ONLY_SCENARIOS: ReadonlySet<string> = new Set(
  SCENARIOS.filter((s) => COURSE_LESSONS.find((l) => l.tutor === s.id)?.level === 'n4').map((s) => s.id),
);

export function homeScenarios(progress: LessonProgress, now: number, count = 3): Scenario[] {
  const next = nextLesson(progress);
  const current = next?.kind === 'course' && next.tutor ? SCENARIOS.find((s) => s.id === next.tutor) : undefined;
  const n4 = suggestedLevel(progress) === 'n4';
  const pool = SCENARIOS.filter((s) => s !== current && (n4 || !N4_ONLY_SCENARIOS.has(s.id)));
  const picks = current ? [current] : [];
  // 一天往後移一批（今天推薦的下一天就換掉），整份清單輪完再從頭
  const step = count - picks.length;
  const start = (((daysBetween(0, now) * step) % pool.length) + pool.length) % pool.length;
  for (let i = 0; picks.length < count && i < pool.length; i++) picks.push(pool[(start + i) % pool.length]);
  return picks;
}

/**
 * AI 家教頁的情境清單（purpose：用途篩選）。還沒到 N4 程度時，只出現在 N4 課程的情境（請假、接待客戶…）
 * 排到後面、標成 advanced（畫面上寫「建議 N4」）；不藏起來，想練也可以選（系統提示會讓 AI 接受簡單的說法）。
 */
export function scenarioList(level: TutorLevel, purpose: Purpose | 'all' = 'all'): { scenario: Scenario; advanced: boolean }[] {
  const list = SCENARIOS.filter((s) => purpose === 'all' || s.purpose === purpose).map((scenario) => ({
    scenario,
    advanced: level !== 'n4' && N4_ONLY_SCENARIOS.has(scenario.id),
  }));
  return [...list.filter((x) => !x.advanced), ...list.filter((x) => x.advanced)];
}

/* ---------------- AI 出題參考的單字 ---------------- */

/**
 * 課程教過的單字，一課一組（照課的順序）：完成的課，加上正在上的那一課。
 * 和 lib/progress.ts 的 courseWords 同一個範圍（那裡攤平成一串），這裡要知道哪些是最近幾課的。
 */
export function courseWordGroups(progress: LessonProgress): string[][] {
  // 五十音還沒學完時，N5 的第一課還不算「正在上」
  const now = kanaCourseDone(progress) ? nextCourseLesson(progress)?.id : undefined;
  return COURSE_LESSONS.filter((l) => progress.done[l.id] || l.id === now).map((l) => l.words);
}

/** 最近幾課的字優先 */
export const QUIZ_RECENT_LESSONS = 3;
/** 背過的卡有這麼多張，才用它當一半的出題範圍 */
export const QUIZ_MIN_SEEN = 8;
/** 背過的卡加上課程的字還不到這麼多，才用只用學過的假名寫得出來的 N5 單字補 */
const QUIZ_MIN_WORDS = 10;

function shuffled<T>(list: readonly T[], rand: () => number): T[] {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * AI 出題參考的單字（卡片 id，最多 max 個）。以前背過的卡不到 8 張時，一律送 N5 牌組開頭的 25 張（全是招呼語），
 * 上到第幾課都一樣；現在用課程教過的字：
 * - 背過的卡（seen，常忘的、快到期的排前面）不到 8 張：用課程的字補滿，最近 3 課的字先（打散），再隨機抽前面的課。
 * - 背過的卡夠多：常忘的卡和最近幾課的字各一半（課程的字不夠時用背過的卡補）。
 * - 都還不夠（還在學五十音、還沒上初級課程）：從 fallback（只用學過的假名寫得出來的詞）隨機挑，不要每次都是同樣幾個。
 */
export function quizWordIds(opts: {
  seen: readonly string[];
  /** courseWordGroups 的結果（只留載入的牌組裡有的卡） */
  lessons: readonly (readonly string[])[];
  fallback: readonly string[];
  rand?: () => number;
  max?: number;
}): string[] {
  const { seen, lessons, fallback, rand = Math.random, max = 25 } = opts;
  const recent = shuffled(lessons.slice(-QUIZ_RECENT_LESSONS).flat(), rand);
  const earlier = shuffled(lessons.slice(0, -QUIZ_RECENT_LESSONS).flat(), rand);
  const half = Math.ceil(max / 2);
  const order = seen.length >= QUIZ_MIN_SEEN ? [...seen.slice(0, half), ...recent, ...earlier, ...seen.slice(half)] : [...seen, ...recent, ...earlier];
  const out = [...new Set(order)].slice(0, max);
  if (out.length >= QUIZ_MIN_WORDS) return out;
  return [...new Set([...out, ...shuffled(fallback, rand)])].slice(0, max);
}
