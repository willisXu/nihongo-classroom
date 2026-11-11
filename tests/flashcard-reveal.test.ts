import { describe, expect, it, vi } from 'vitest';
import { revealAnswer } from '../src/lib/flashcard';

type Box = { top: number; bottom: number };

/** 假的畫面：innerHeight 高、上下的 scroll-padding；意思和評分按鈕的位置；按鈕是不是固定在下面 */
function screen({ height, padTop = 0, padBottom = 0, sticky, answer, actions, reduce = false }: { height: number; padTop?: number; padBottom?: number; sticky: boolean; answer: Box; actions: Box; reduce?: boolean }) {
  const root = { style: { scrollPaddingTop: padTop ? `${padTop}px` : 'auto', scrollPaddingBottom: padBottom ? `${padBottom}px` : 'auto' } };
  const a = { getBoundingClientRect: () => answer, scrollIntoView: vi.fn(), style: {} };
  const b = { getBoundingClientRect: () => actions, scrollIntoView: vi.fn(), style: { position: sticky ? 'sticky' : 'static' } };
  const scrollBy = vi.fn();
  vi.stubGlobal('window', { innerHeight: height, scrollBy });
  vi.stubGlobal('document', { documentElement: root });
  vi.stubGlobal('getComputedStyle', (el: { style: object }) => el.style);
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: reduce && q.includes('reduce') }));
  revealAnswer(a as unknown as Element, b as unknown as Element);
  return { answer: a.scrollIntoView, actions: b.scrollIntoView, scrollBy };
}

describe('單字卡翻面後把答案捲進畫面', () => {
  it('手機直拿：按鈕固定在下面，意思被蓋住時往上捲到按鈕上方', () => {
    const ok = screen({ height: 844, sticky: true, answer: { top: 467, bottom: 509 }, actions: { top: 600, bottom: 778 } });
    expect(ok.scrollBy).not.toHaveBeenCalled();
    const covered = screen({ height: 844, sticky: true, answer: { top: 610, bottom: 652 }, actions: { top: 600, bottom: 778 } });
    expect(covered.scrollBy).toHaveBeenCalledWith({ top: 64, behavior: 'smooth' });
  });

  it('按鈕不固定、意思到按鈕放得進一個畫面：照舊把按鈕捲進畫面', () => {
    const r = screen({ height: 800, padTop: 56, sticky: false, answer: { top: 519, bottom: 561 }, actions: { top: 651, bottom: 828 } });
    expect(r.actions).toHaveBeenCalledWith({ block: 'nearest', behavior: 'smooth' });
    expect(r.answer).not.toHaveBeenCalled();
  });

  it('很矮的畫面（手機橫拿、放大 200% 以上）放不進一個畫面：把意思捲到最上面，不讓它被捲出畫面', () => {
    // 667×375、底部選單 76px：意思上緣到按鈕下緣 330px，只有 299px 的空間
    const r = screen({ height: 375, padBottom: 76, sticky: false, answer: { top: 166, bottom: 208 }, actions: { top: 318, bottom: 496 } });
    expect(r.answer).toHaveBeenCalledWith({ block: 'start', behavior: 'smooth' });
    expect(r.actions).not.toHaveBeenCalled();
    // 寬螢幕但很矮（844×390）：上方固定的分頁列也要扣掉
    const wide = screen({ height: 390, padTop: 56, sticky: false, answer: { top: 180, bottom: 222 }, actions: { top: 440, bottom: 520 } });
    expect(wide.answer).toHaveBeenCalledWith({ block: 'start', behavior: 'smooth' });
  });

  it('減少動態效果時不平滑捲動', () => {
    const r = screen({ height: 375, padBottom: 76, sticky: false, answer: { top: 166, bottom: 208 }, actions: { top: 318, bottom: 496 }, reduce: true });
    expect(r.answer).toHaveBeenCalledWith({ block: 'start', behavior: 'auto' });
  });
});
