import { describe, expect, it, vi } from 'vitest';
import { alignStep, jumpToElement } from '../src/lib/jump';

describe('跳到某一段以後再對齊', () => {
  it('分得出「版面把目標推開」和「使用者自己捲」', () => {
    // 目標在畫面上 93px、頁面捲到 1907（目標在頁面裡的 2000）
    expect(alignStep(93, 1907, 93, 1907)).toBe('keep');
    // 上面的區塊排出真正的高度（多了 300px）：目標被推到畫面下面
    expect(alignStep(393, 1907, 93, 1907)).toBe('align');
    // 瀏覽器的捲動錨點把頁面一起捲下去：目標還在原位
    expect(alignStep(93, 2207, 93, 1907)).toBe('keep');
    // 捲動錨點只補了一部分
    expect(alignStep(193, 2107, 93, 1907)).toBe('align');
    // 目標在頁面裡的位置沒變、頁面卻捲動了：使用者自己捲的（例如拖捲軸）
    expect(alignStep(-307, 2307, 93, 1907)).toBe('stop');
    expect(alignStep(493, 1507, 93, 1907)).toBe('stop');
    // 1px 以內的誤差不算
    expect(alignStep(93.6, 1907.4, 93, 1907)).toBe('keep');
  });

  /** 假的頁面：目標在頁面裡的位置 docTop、頁面捲到 y；scrollIntoView 把目標捲到畫面上 93px */
  function fakePage() {
    let y = 0;
    let docTop = 2000;
    const frames: (() => void)[] = [];
    const listeners = new Map<string, () => void>();
    const el = {
      isConnected: true,
      getBoundingClientRect: () => ({ top: docTop - y }),
      scrollIntoView: vi.fn(() => {
        y = docTop - 93;
      }),
      focus: vi.fn(),
    };
    vi.stubGlobal('window', {
      get scrollY() {
        return y;
      },
      addEventListener: (type: string, fn: () => void, opts: { signal: AbortSignal }) => {
        listeners.set(type, fn);
        opts.signal.addEventListener('abort', () => listeners.delete(type));
      },
    });
    vi.stubGlobal('requestAnimationFrame', (fn: () => void) => frames.push(fn));
    return {
      el,
      /** 跑一格畫面 */
      frame: () => frames.shift()?.(),
      /** 版面改變：目標在頁面裡往下移 d px；anchor：瀏覽器的捲動錨點跟著捲了多少 */
      layout: (d: number, anchor = 0) => {
        docTop += d;
        y += anchor;
      },
      scroll: (d: number) => {
        y += d;
      },
      fire: (type: string) => listeners.get(type)?.(),
      top: () => docTop - y,
      listening: () => listeners.size,
    };
  }

  it('跳過去以後版面改變就再對齊；使用者自己捲了（沒有任何事件，例如拖捲軸）就不管', () => {
    const p = fakePage();
    jumpToElement(p.el as unknown as HTMLElement);
    expect(p.top()).toBe(93);
    expect(p.el.focus).toHaveBeenCalledWith({ preventScroll: true });
    p.layout(300, 120); // 上面的區塊排出真正的高度，捲動錨點只補了一部分
    p.frame();
    expect(p.top()).toBe(93);
    p.layout(500, 500); // 捲動錨點全部補上：不用再捲
    p.frame();
    expect(p.el.scrollIntoView).toHaveBeenCalledTimes(2);
    p.scroll(400); // 使用者拖捲軸
    p.frame();
    p.layout(200);
    p.frame();
    expect(p.top()).toBe(93 - 400 + 200); // 不再把頁面拉回去
    expect(p.el.scrollIntoView).toHaveBeenCalledTimes(2);
    expect(p.listening()).toBe(0);
  });

  it('滾輪、觸控、點擊、按鍵：不再對齊', () => {
    for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
      const p = fakePage();
      jumpToElement(p.el as unknown as HTMLElement);
      p.fire(type);
      p.layout(300);
      p.frame();
      expect(p.top(), type).toBe(393);
      expect(p.listening(), type).toBe(0);
    }
  });
});
