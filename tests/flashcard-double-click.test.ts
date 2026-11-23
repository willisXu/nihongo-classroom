// 單字卡（複習、錯題本的加強練習）評分後馬上換下一張，「顯示答案」出現在評分按鈕原本的位置：
// 連點兩下評分按鈕，第二下不能翻開下一張卡的答案（lib/flashcard.ts 的 revealAllowed）
import { describe, expect, it } from 'vitest';
import { REVEAL_GUARD_MS, revealAllowed } from '../src/lib/flashcard';

/** 評分（換卡）的時間；用 performance.now() 那種從開網頁算起的毫秒數 */
const GRADED = 12_345.6;

describe('評分按鈕連點兩下', () => {
  it('換卡後 600 毫秒內點「顯示答案」不理會（連點的第二下）', () => {
    expect(REVEAL_GUARD_MS).toBe(600);
    for (const ms of [0, 60, 250, 399, 599]) expect(revealAllowed(GRADED, GRADED + ms), `${ms} 毫秒後`).toBe(false);
    // 連點第二下的 click，detail 是 2
    expect(revealAllowed(GRADED, GRADED + 180, 2)).toBe(false);
  });

  it('連點比較慢的人也擋得住：系統「連按兩下」的時間約 500 毫秒，相隔 400–500 毫秒的第二下不理會', () => {
    for (const ms of [400, 450, 500]) expect(revealAllowed(GRADED, GRADED + ms, 2), `${ms} 毫秒後`).toBe(false);
  });

  it('超過 600 毫秒之後照常理會（正常速度的操作不受影響）', () => {
    for (const ms of [600, 601, 900, 60_000]) expect(revealAllowed(GRADED, GRADED + ms), `${ms} 毫秒後`).toBe(true);
    expect(revealAllowed(GRADED, GRADED + 600, 2)).toBe(true);
  });

  it('還沒評過分（這一輪的第一張卡）時照常理會', () => {
    expect(revealAllowed(null, 0)).toBe(true);
    expect(revealAllowed(null, GRADED)).toBe(true);
  });

  it('鍵盤按出來的點擊（焦點在「顯示答案」上按空白鍵、Enter，click 的 detail 是 0）不擋', () => {
    expect(revealAllowed(GRADED, GRADED + 60, 0)).toBe(true);
    expect(revealAllowed(GRADED, GRADED + 60, 1)).toBe(false);
  });
});
