/**
 * 手機時間錯亂的偵測：時間調快過又調回來，或被重設成很久以前（例如沒電後變成 2000 年）。
 * 記下這個瀏覽器記錄學習時用過的最晚時間（nk.clock，只存在這個瀏覽器，不放進備份）。
 * 現在的時間比它（或單字卡的「上次複習時間」）早一小時以上，就是時間倒退了：首頁提醒、複習頁先不評分，
 * 等使用者把時間改對，或確認「現在的時間是對的」（state/index.ts 的 confirmClock 會把記在未來的卡片改成照現在排）。
 * 不會自己改紀錄：分不出是現在的時間錯了，還是之前的時間錯了。
 */
import { createStore, num } from './store';
import { EARLIEST_TIME } from '../lib/date';
import type { CardState } from '../lib/srs';

/** 差不到一小時不算（電腦自動校正時間、兩台裝置的時間差一點點）：學習中的卡片頂多晚一點出現 */
export const CLOCK_SLACK_MS = 3_600_000;

export const clockStore = createStore<number>('nk.clock', () => 0, (raw) => num(raw));

/** 記錄學習時呼叫：記下用過的最晚時間（一分鐘內不重複寫） */
export function noteClock(now: number) {
  if (now < EARLIEST_TIME) return;
  clockStore.set((t) => (now > t + 60_000 ? now : t));
}

export type ClockState =
  | { kind: 'ok' }
  /** 現在的時間比 2026 年還早：一定是手機的時間錯了 */
  | { kind: 'early' }
  /** 比上次用的時間（last）早：cards 張單字卡的上次複習時間在現在以後 */
  | { kind: 'behind'; last: number; cards: number };

export function clockState(now: number, clock: number, cards: Record<string, CardState | undefined>): ClockState {
  if (now < EARLIEST_TIME) return { kind: 'early' };
  let last = clock;
  let future = 0;
  for (const id in cards) {
    const c = cards[id];
    if (!c) continue;
    if (c.last > now) future++;
    if (c.last > last) last = c.last;
  }
  return last > now + CLOCK_SLACK_MS ? { kind: 'behind', last, cards: future } : { kind: 'ok' };
}
