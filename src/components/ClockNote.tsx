import { confirmClock, type ClockState } from '../state';
import { formatDateTimeZh } from '../lib/date';

/**
 * 手機時間錯亂時的提醒（首頁、複習頁；見 state/clock.ts）。
 * 時間比上次用的時候還早：可能是現在的時間錯了，也可能是之前的時間錯了，讓使用者判斷；
 * 確認現在的時間是對的，才把記在未來的單字卡改成照現在的時間排（state/index.ts 的 confirmClock）。
 */
export function ClockNote({ state, now, onConfirm }: { state: ClockState; now: number; onConfirm?: () => void }) {
  if (state.kind === 'ok') return null;
  if (state.kind === 'early') {
    return (
      <div className="callout clock-note" role="alert">
        <p>
          手機的日期是 {new Date(now).getFullYear()} 年 {formatDateTimeZh(now, now)}，好像不對。請先把手機的日期和時間改對再回來：時間不對的時候，單字卡先不評分，練習也不會記在學習日曆上。
        </p>
      </div>
    );
  }
  return (
    <div className="callout clock-note" role="alert">
      <p>
        手機現在的時間（{formatDateTimeZh(now, now)}）比上次用這個網站的時候（{formatDateTimeZh(state.last, now)}）還早。請先確認手機的日期和時間：不對的話，改對再回來就好，單字卡先不評分。
      </p>
      <p>
        如果現在的時間是對的（之前的時間錯了），按「現在的時間是對的」
        {state.cards ? `：${state.cards} 張記在未來的單字卡，會改成照現在的時間排。` : '。'}
      </p>
      <button
        type="button"
        className="btn btn-sm"
        onClick={() => {
          confirmClock();
          onConfirm?.();
        }}
      >
        現在的時間是對的
      </button>
    </div>
  );
}
