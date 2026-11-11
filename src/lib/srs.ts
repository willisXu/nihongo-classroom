/**
 * 間隔複習排程（SM-2 的變形，和 Anki 的預設行為相近）。
 * - 新卡先經過「學習步驟」：1 分鐘 → 10 分鐘，之後畢業成 1 天。
 * - 複習卡依「熟悉係數 ease」拉長間隔；忘記時間隔減半並重新學習。
 * - 複習卡的到期時間對齊學習日的開始（凌晨 4 點）。
 */
import { addDays, studyDayStart, DAY_MS, EARLIEST_TIME } from './date';

export type Grade = 'again' | 'hard' | 'good' | 'easy';
export const GRADES: Grade[] = ['again', 'hard', 'good', 'easy'];

export interface CardState {
  /** 下次到期時間（ms） */
  due: number;
  /** 目前間隔（天）；還沒畢業的新卡是 0 */
  ivl: number;
  ease: number;
  reps: number;
  lapses: number;
  /** >= 0：在學習／重新學習的第幾步；-1：已畢業的複習卡 */
  step: number;
  /** 上次複習時間 */
  last: number;
}

export const MIN_MS = 60_000;
export const LEARN_STEPS = [1 * MIN_MS, 10 * MIN_MS];
export const RELEARN_STEPS = [10 * MIN_MS];
export const GRADUATE_IVL = 1;
export const EASY_IVL = 4;
export const START_EASE = 2.5;
export const MIN_EASE = 1.3;
export const MAX_IVL = 3650;
/**
 * 逾期天數最多算一年：逾期很久才複習還記得，間隔會多加一些（照 Anki），但手機時間錯過時，
 * 逾期天數可能是好幾年，一按「記得」就排到十年後
 */
export const MAX_LATE_DAYS = 365;

export function newCard(now: number): CardState {
  return { due: now, ivl: 0, ease: START_EASE, reps: 0, lapses: 0, step: 0, last: 0 };
}

export function isRelearning(c: CardState): boolean {
  return c.step >= 0 && c.lapses > 0 && c.ivl > 0;
}

/**
 * 分散的幅度（天），照 Anki 的算法：2.5 天以上才分散，每天加的幅度
 * 7 天以內 15%、7～20 天 10%、20 天以上 5%，基本 1 天。
 * 例：3 天 ±1、一週 ±2、一個月 ±3、一年約 ±20 天。
 */
export function fuzzRange(ivl: number): number {
  if (ivl < 2.5) return 0;
  const r = 1 + 0.15 * (Math.min(ivl, 7) - 2.5) + 0.1 * Math.max(0, Math.min(ivl, 20) - 7) + 0.05 * Math.max(0, ivl - 20);
  return Math.round(r);
}

/**
 * 間隔的小幅隨機分散：同一天學的卡，之後不會全部擠在同一天到期。
 * 用卡片 id 和複習次數決定（不是真的亂數），按鈕上預告的天數和實際排的一樣。
 */
export function fuzzDays(ivl: number, seed: string): number {
  const range = fuzzRange(ivl);
  if (!range) return ivl;
  // FNV-1a：同樣的 seed 一定得到同樣的結果
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  const offset = (h % (2 * range + 1)) - range;
  return Math.max(1, ivl + offset);
}

/** seed：卡片 id。有給才分散間隔（見 fuzzDays） */
export function review(c: CardState, grade: Grade, now: number, seed?: string): CardState {
  const n: CardState = { ...c, reps: c.reps + 1, last: now };
  const today = studyDayStart(now);

  if (c.step >= 0) {
    const relearn = isRelearning(c);
    const steps = relearn ? RELEARN_STEPS : LEARN_STEPS;
    const cur = steps[Math.min(c.step, steps.length - 1)];
    switch (grade) {
      case 'again':
        n.step = 0;
        n.due = now + steps[0];
        return n;
      case 'hard': {
        const next = steps[c.step + 1] ?? cur * 1.5;
        n.due = now + Math.round((cur + next) / 2);
        return n;
      }
      case 'good':
        if (c.step + 1 < steps.length) {
          n.step = c.step + 1;
          n.due = now + steps[n.step];
          return n;
        }
        n.step = -1;
        n.ivl = relearn ? Math.max(1, c.ivl) : GRADUATE_IVL;
        n.due = addDays(today, n.ivl);
        return n;
      case 'easy':
        n.step = -1;
        n.ivl = relearn ? Math.max(1, c.ivl) + 1 : EASY_IVL;
        n.due = addDays(today, n.ivl);
        return n;
    }
  }

  // 已畢業的複習卡。到期時間比這個網站開始有人用還早（手機時間錯過時排的）：不算逾期
  const lateDays = c.due < EARLIEST_TIME ? 0 : Math.min(MAX_LATE_DAYS, Math.max(0, Math.round((today - studyDayStart(c.due)) / DAY_MS)));
  if (grade === 'again') {
    n.lapses = c.lapses + 1;
    n.ease = Math.max(MIN_EASE, c.ease - 0.2);
    n.ivl = Math.max(1, Math.round(c.ivl * 0.5));
    n.step = 0;
    n.due = now + RELEARN_STEPS[0];
    return n;
  }
  // 先分散、再套下限：「困難」至少比現在多 1 天，「普通」至少比「困難」多 1 天、「簡單」至少比「普通」多 1 天
  // （熟悉係數很低、或分散往下調時，算出來的間隔可能一樣或更短）
  const fz = (d: number, g: Grade) => (seed ? fuzzDays(d, `${seed}:${c.reps}:${g}`) : d);
  const hard = Math.max(c.ivl + 1, fz(Math.round(c.ivl * 1.2), 'hard'));
  const good = Math.max(hard + 1, fz(Math.round((c.ivl + lateDays / 2) * c.ease), 'good'));
  const easy = Math.max(good + 1, fz(Math.round((c.ivl + lateDays) * c.ease * 1.3), 'easy'));
  if (grade === 'hard') n.ease = Math.max(MIN_EASE, c.ease - 0.15);
  if (grade === 'easy') n.ease = c.ease + 0.15;
  n.ivl = Math.min(MAX_IVL, grade === 'hard' ? hard : grade === 'good' ? good : easy);
  n.due = addDays(today, n.ivl);
  return n;
}

/** 按鈕上顯示的「下次見面」時間（seed 和實際評分時一樣，天數才對得上） */
export function previewLabel(c: CardState, grade: Grade, now: number, seed?: string): string {
  const r = review(c, grade, now, seed);
  if (r.step >= 0) return formatMinutes(r.due - now);
  return formatDays(r.ivl);
}

export function formatMinutes(ms: number): string {
  const m = Math.max(1, Math.round(ms / MIN_MS));
  if (m < 60) return `${m} 分鐘`;
  return `${Math.round(m / 60)} 小時`;
}

export function formatDays(days: number): string {
  if (days < 30) return `${days} 天`;
  if (days < 365) return `${Math.round((days / 30) * 10) / 10} 個月`;
  return `${Math.round((days / 365) * 10) / 10} 年`;
}

export interface Queue {
  /** 已到期的學習中卡片（含忘記後重新學習） */
  learning: string[];
  /** 已到期的複習卡 */
  review: string[];
  /** 今天還能學的新卡 */
  fresh: string[];
}

export function buildQueue(
  cards: Record<string, CardState | undefined>,
  ids: string[],
  now: number,
  newLimit: number,
): Queue {
  const learning: [string, number][] = [];
  const reviewDue: [string, number][] = [];
  const fresh: string[] = [];
  for (const id of ids) {
    const c = cards[id];
    if (!c || c.reps === 0) {
      if (fresh.length < newLimit) fresh.push(id);
      continue;
    }
    if (c.due > now) continue;
    if (c.step >= 0) learning.push([id, c.due]);
    else reviewDue.push([id, c.due]);
  }
  learning.sort((a, b) => a[1] - b[1]);
  reviewDue.sort((a, b) => a[1] - b[1]);
  return { learning: learning.map((x) => x[0]), review: reviewDue.map((x) => x[0]), fresh };
}

/** 牌組統計 */
/* ---------------- 一輪複習 ---------------- */

/** 學習中的卡片若在這段時間內到期，就留在這一輪（可以提早看） */
export const LEARN_AHEAD_MS = 20 * MIN_MS;

export interface Pending {
  id: string;
  due: number;
}

export interface Session {
  /** 到期的複習卡（最多到今天的上限）和今天還能學的新卡，依序出現 */
  main: string[];
  /** 學習中、已到期或很快就到期的卡片 */
  learning: Pending[];
  /** 第一張要看的卡片；null 代表這一輪沒有卡片 */
  first: string | null;
  /** 到期、但超過今天複習上限，這一輪沒有排進來的複習卡張數（之後幾天再複習） */
  held: number;
}

/** 下一張：已到期的學習中卡片優先，其次是複習卡和新卡，最後才提早看快到期的學習中卡片 */
export function pickNext(main: string[], learning: Pending[], now: number): string | null {
  const dueL = learning.filter((p) => p.due <= now).sort((a, b) => a.due - b.due)[0];
  if (dueL) return dueL.id;
  if (main.length) return main[0];
  const ahead = learning.filter((p) => p.due <= now + LEARN_AHEAD_MS).sort((a, b) => a.due - b.due)[0];
  return ahead?.id ?? null;
}

/**
 * 這一輪還沒開始的新卡只留 allowed 張（今天的新卡額度用完了，例如另一個分頁也在學新卡）。
 * keep：正在看的那張，是新卡的話先算進額度、不拿掉；複習卡不受影響。沒有拿掉任何一張時回傳原本的陣列。
 */
export function limitFresh(main: string[], cards: Record<string, CardState | undefined>, allowed: number, keep: string | null = null): string[] {
  const isNew = (id: string) => !cards[id] || cards[id]!.reps === 0;
  let left = allowed - (keep !== null && main.includes(keep) && isNew(keep) ? 1 : 0);
  const out = main.filter((id) => !isNew(id) || id === keep || left-- > 0);
  return out.length === main.length ? main : out;
}

/**
 * 開一輪複習要看的卡片。reviewLimit：這一輪最多排幾張到期的複習卡（每天的上限扣掉今天複習過的，見 lib/deckMeta.ts 的 reviewCardLimit）。
 * 很久沒開、到期的卡片有幾百張時，只排今天的份量（照到期時間，逾期最久的先），新卡才不會排在幾百張複習卡後面；
 * 學習中的卡片不受限（剛學、剛忘記的字要照步驟複習）。
 */
export function buildSession(
  cards: Record<string, CardState | undefined>,
  ids: string[],
  now: number,
  newLimit: number,
  reviewLimit = Infinity,
): Session {
  const q = buildQueue(cards, ids, now, newLimit);
  const learning: Pending[] = [];
  for (const id of ids) {
    const c = cards[id];
    if (c && c.reps > 0 && c.step >= 0 && c.due <= now + LEARN_AHEAD_MS) learning.push({ id, due: c.due });
  }
  const review = q.review.slice(0, Math.max(0, reviewLimit));
  const main = [...review, ...q.fresh];
  return { main, learning, first: pickNext(main, learning, now), held: q.review.length - review.length };
}

export function deckStats(cards: Record<string, CardState | undefined>, ids: string[], now: number) {
  let seen = 0;
  let due = 0;
  /** 到期的複習卡（已經畢業的）；due 減掉它就是到期的學習中卡片 */
  let dueReview = 0;
  let mature = 0;
  /** 學習中（含忘記後重新學習）的卡片，到期了沒都算 */
  let learning = 0;
  for (const id of ids) {
    const c = cards[id];
    if (!c || c.reps === 0) continue;
    seen++;
    if (c.due <= now) {
      due++;
      if (c.step < 0) dueReview++;
    }
    if (c.step === -1 && c.ivl >= 21) mature++;
    if (c.step >= 0) learning++;
  }
  return { total: ids.length, seen, due, dueReview, mature, learning, unseen: ids.length - seen };
}

/**
 * 今天要複習幾張到期的卡片：學習中的全部；複習卡最多到每天的上限（perDay，0 = 不限），扣掉今天已經複習的 revToday。
 * due：到期的總數（首頁、牌組頁照舊顯示這個）；todo：今天要做的；held：超過上限、之後幾天再複習的。
 * 和複習頁開一輪時排的一樣（buildSession 的 reviewLimit）。
 */
export function dueToday(due: number, dueReview: number, perDay: number, revToday: number): { due: number; todo: number; held: number } {
  const left = perDay > 0 ? Math.max(0, perDay - revToday) : Infinity;
  const review = Math.min(dueReview, left);
  return { due, todo: due - dueReview + review, held: dueReview - review };
}

/**
 * 「上次複習時間」在未來的卡片（手機時間調快過時複習的，時間調回來以後）：
 * 學習中的改成現在到期（不然要等到那個未來的時間才會再出現，新卡也不算），
 * 複習卡最晚在今天起算一個間隔後到期（逾期天數多算了，間隔排得太長）；上次複習時間改成現在。
 * 只在使用者確認「現在的時間是對的」之後才用（見 state/index.ts 的 confirmClock）。
 */
export function pullBack(c: CardState, now: number): CardState {
  if (c.last <= now) return c;
  if (c.step >= 0) return { ...c, due: Math.min(c.due, now), last: now };
  return { ...c, due: Math.min(c.due, addDays(studyDayStart(now), Math.max(1, c.ivl))), last: now };
}
