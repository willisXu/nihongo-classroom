/**
 * 單字卡（複習、錯題本的加強練習）共用的小工具。
 */

/** 畫面上下被固定的東西佔掉的高度（scroll-padding：電腦版上方的分頁列、手機版下方的底部選單） */
function scrollPadding(): { top: number; bottom: number } {
  const s = getComputedStyle(document.documentElement);
  // 沒有設定時是 auto（parseFloat 得到 NaN）
  return { top: parseFloat(s.scrollPaddingTop) || 0, bottom: parseFloat(s.scrollPaddingBottom) || 0 };
}

/**
 * 翻面後把答案捲進畫面。
 * - 手機上評分按鈕固定在畫面下方（.flash-actions 是 sticky），只捲按鈕的話答案會被按鈕蓋住：
 *   這時把「意思」捲到按鈕上面。
 * - 按鈕不固定時（電腦；手機橫拿、放大 200% 以上這種很矮的畫面，見 app.css），照舊把按鈕捲進畫面。
 *   但意思到按鈕放不進一個畫面的話，捲按鈕會把意思捲出畫面上方：這時改成把意思捲到最上面，按鈕往下捲就看得到。
 */
export function revealAnswer(answer: Element | null, actions: Element | null) {
  if (!answer || !actions) return;
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const behavior: ScrollBehavior = reduce ? 'auto' : 'smooth';
  if (getComputedStyle(actions).position === 'sticky') {
    const over = answer.getBoundingClientRect().bottom - (actions.getBoundingClientRect().top - 12);
    if (over > 0) window.scrollBy({ top: over, behavior });
    return;
  }
  const pad = scrollPadding();
  const room = window.innerHeight - pad.top - pad.bottom;
  if (actions.getBoundingClientRect().bottom - answer.getBoundingClientRect().top > room) answer.scrollIntoView({ block: 'start', behavior });
  else actions.scrollIntoView({ block: 'nearest', behavior });
}

/** 剛按的按鈕被換掉或停用（例如翻面、評分、作答後），焦點掉回 body：這時要幫忙把焦點放到下一個該按的地方 */
export function focusLost(): boolean {
  const el = document.activeElement;
  return !el || el === document.body || !el.isConnected || (el as HTMLButtonElement).disabled === true;
}
