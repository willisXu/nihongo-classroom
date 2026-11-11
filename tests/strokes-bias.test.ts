/**
 * 手寫判定：位置先扣掉這個人前面幾筆的整體偏移（字寫大一點又偏一點，外側的筆畫不會一直被說位置不對），
 * 默寫的第一筆位置放寬；該抓的筆順錯還是抓得到。另外是觸控筆和手掌（手指）同時碰到格子時記哪一筆。
 */
import { describe, expect, it } from 'vitest';
import data from '../src/data/strokes.json';
import { FIRST_RECALL_LOOSEN, GLYPH_CENTER, POSITION_TOLERANCE, getStrokePoints, judgeScale, judgeStroke, penTakesOver, type Pt } from '../src/lib/strokes';

const CHARS = Object.keys(data.strokes);
const mean = (list: Pt[]): Pt => (list.length ? { x: list.reduce((t, p) => t + p.x, 0) / list.length, y: list.reduce((t, p) => t + p.y, 0) / list.length } : { x: 0, y: 0 });

/** 照標準筆畫寫整個字，整個字放大 s 倍、平移 (dx, dy)：每一筆照 TraceCanvas 的方式帶上前面寫對的偏移。回傳判錯的筆 */
function writeAll(ch: string, s: number, dx: number, dy: number, recall = false): string[] {
  const ref = getStrokePoints(ch)!;
  const scale = judgeScale(ch);
  const shifts: Pt[] = [];
  const bad: string[] = [];
  ref.forEach((stroke, k) => {
    const u = stroke.map((p) => ({ x: GLYPH_CENTER.x + (p.x - GLYPH_CENTER.x) * s + dx, y: GLYPH_CENTER.y + (p.y - GLYPH_CENTER.y) * s + dy }));
    const j = judgeStroke(u, k, ref, scale, mean(shifts), { recall });
    if (j.ok) shifts.push(j.shift!);
    else {
      bad.push(`${ch}#${k + 1}:${j.reason}`);
      // 寫錯的那一筆重寫到對（偏移照這個人的寫法算）
      shifts.push({ x: dx, y: dy });
    }
  });
  return bad;
}

describe('位置扣掉整體偏移', () => {
  it('書、き、た：整個字放大 1.15 倍又往右下偏 (6,6)，每一筆都判對（以前外側的筆畫會被說「位置再對準一點」）', () => {
    for (const ch of ['書', 'き', 'た']) expect(writeAll(ch, 1.15, 6, 6), ch).toEqual([]);
  });

  it('全部的字：放大 1.15＋平移 (6,6) 都判對；縮小 0.85＋平移 (−6,6) 描字只有第一筆可能被說位置偏，默寫的第一筆放寬後幾乎都對', () => {
    const big = CHARS.flatMap((ch) => writeAll(ch, 1.15, 6, 6));
    expect(big).toEqual([]);
    const small = CHARS.flatMap((ch) => writeAll(ch, 0.85, -6, 6));
    // 還沒有偏移可以扣的第一筆
    expect(small.filter((b) => !/#1:/.test(b))).toEqual([]);
    const recall = CHARS.flatMap((ch) => writeAll(ch, 0.85, -6, 6, true));
    expect(recall.length).toBeLessThan(small.length / 4);
    expect(recall.length / CHARS.length).toBeLessThan(0.05);
  });

  it('寫對時回傳的偏移是原本的座標（下一筆的 bias 照這個平均）', () => {
    const ref = getStrokePoints('三')!;
    const moved = ref[1].map((p) => ({ x: p.x + 5, y: p.y + 4 }));
    const j = judgeStroke(moved, 1, ref, 1, { x: 5, y: 4 });
    expect(j.ok).toBe(true);
    expect(j.shift!.x).toBeCloseTo(5, 0);
    expect(j.shift!.y).toBeCloseTo(4, 0);
  });

  it('偏移最多扣 POSITION_TOLERANCE：整個字寫到格子外那麼偏，還是會被說位置不對', () => {
    const ref = getStrokePoints('三')!;
    const far = ref[1].map((p) => ({ x: p.x + 30, y: p.y }));
    const j = judgeStroke(far, 1, ref, 1, { x: 30, y: 0 });
    expect(j.ok).toBe(false);
    expect(j.reason).toBe('position');
  });

  it('扣掉偏移以後，該抓的筆順錯還是抓得到：整個字偏了，又先寫了下一筆', () => {
    for (const ch of ['三', '書', '日', '目', '言']) {
      const ref = getStrokePoints(ch)!;
      const bias = { x: 6, y: 5 };
      // 第 1 筆寫對了以後，先寫第 3 筆（和第 2 筆平行、相鄰）
      const k = 1;
      const wrong = ref[k + 1].map((p) => ({ x: p.x + bias.x, y: p.y + bias.y }));
      const j = judgeStroke(wrong, k, ref, judgeScale(ch), bias);
      expect(j.ok, ch).toBe(false);
      expect(j.reason, ch).toBe('order');
    }
  });
});

describe('默寫的第一筆', () => {
  const ref = getStrokePoints('木')!;
  const off = (d: number) => ref[0].map((p) => ({ x: p.x + d, y: p.y + d * 0.2 }));

  it('還沒有偏移可以扣：位置放寬成 1.5 倍（描字照舊）', () => {
    expect(FIRST_RECALL_LOOSEN).toBe(1.5);
    const d = POSITION_TOLERANCE * 1.3;
    expect(judgeStroke(off(d), 0, ref, 1, { x: 0, y: 0 }, { recall: true }).ok).toBe(true);
    expect(judgeStroke(off(d), 0, ref, 1).ok).toBe(false);
    // 太遠還是不行
    expect(judgeStroke(off(POSITION_TOLERANCE * 2), 0, ref, 1, { x: 0, y: 0 }, { recall: true }).ok).toBe(false);
    // 第二筆以後不放寬（已經有偏移可以扣）
    const second = ref[1].map((p) => ({ x: p.x + d, y: p.y }));
    expect(judgeStroke(second, 1, ref, 1, { x: 0, y: 0 }, { recall: true }).ok).toBe(false);
  });

  it('放寬了也不會把先寫的後面筆畫當成第一筆', () => {
    let tried = 0;
    for (const ch of CHARS) {
      const r = getStrokePoints(ch)!;
      for (let j = 1; j < Math.min(r.length, 4); j++) {
        tried++;
        const res = judgeStroke(r[j], 0, r, judgeScale(ch), { x: 0, y: 0 }, { recall: true });
        // 點（濁音點）先寫哪一點都算，和第一筆形狀一樣的點也是
        if (res.ok) expect(`${ch} 第 ${j + 1} 筆`).toMatch(/^[぀-ヿ]/u);
      }
    }
    expect(tried).toBeGreaterThan(1000);
  });
});

describe('觸控筆和手掌', () => {
  it('正在寫的是手指（多半是手掌先碰到）、又來了觸控筆：改記筆；其他情況不理新的指標', () => {
    expect(penTakesOver('touch', 'pen')).toBe(true);
    expect(penTakesOver('pen', 'touch')).toBe(false);
    expect(penTakesOver('touch', 'touch')).toBe(false);
    expect(penTakesOver('mouse', 'pen')).toBe(false);
    expect(penTakesOver('pen', 'pen')).toBe(false);
  });
});
