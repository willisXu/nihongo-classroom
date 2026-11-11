import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

/*
 * 幾條只能用 CSS 修的版面問題：實際效果要在瀏覽器裡看（第五次審查的量測），這裡擋住規則被改掉或刪掉。
 */

/** app.css 的每一條規則：{ media（外層的 @media 條件，沒有就是空字串）, selector, body } */
function rules(css: string) {
  const out: { media: string; selector: string; body: string }[] = [];
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const walk = (text: string, media: string) => {
    let i = 0;
    while (i < text.length) {
      const open = text.indexOf('{', i);
      if (open < 0) break;
      const head = text.slice(i, open).trim();
      // 找對應的 }
      let depth = 1;
      let j = open + 1;
      for (; j < text.length && depth; j++) depth += text[j] === '{' ? 1 : text[j] === '}' ? -1 : 0;
      const body = text.slice(open + 1, j - 1);
      if (head.startsWith('@media')) walk(body, head.slice(6).trim());
      else out.push({ media, selector: head, body });
      i = j;
    }
  };
  walk(clean, '');
  return out;
}

describe('版面規則', () => {
  const all = rules(readFileSync('src/styles/app.css', 'utf8'));
  const find = (sel: RegExp, decl: RegExp) => all.filter((r) => sel.test(r.selector) && decl.test(r.body));

  it('頁面還在載入（「載入中…」）時不顯示頁尾：內容出來時頁尾才不會被推走（版面位移）', () => {
    expect(find(/:has\([^)]*\.loading\)[^,]*\.site-foot/, /display:\s*none/)).toHaveLength(1);
  });

  it('手機上評分按鈕固定在下面；很矮的畫面（橫拿、放大 200% 以上）不固定，才不會蓋住翻出來的意思', () => {
    const sticky = find(/^\.flash-actions$/, /position:\s*sticky/);
    expect(sticky.map((r) => r.media)).toEqual(['(max-width: 720px)']);
    const short = find(/^\.flash-actions$/, /position:\s*static/);
    expect(short).toHaveLength(1);
    expect(short[0].media).toMatch(/^\(max-width: 720px\) and \(max-height: \d+px\)$/);
    // 這時底部留給按鈕的捲動空間也要拿掉（只留底部選單的）
    expect(all.some((r) => r.media === short[0].media && /html:has\(\.flash-actions\)/.test(r.selector) && /scroll-padding-bottom/.test(r.body))).toBe(true);
  });

  it('課文每一節裡的區塊畫面外先不排版；有預估高度', () => {
    const cv = find(/^\.lsec :is\(/, /content-visibility:\s*auto/);
    expect(cv).toHaveLength(1);
    for (const cls of ['.gram', '.dialog', '.drill-item', '.kj', '.words-block', '.callout']) expect(cv[0].selector).toContain(cls);
    expect(cv[0].body).toMatch(/contain-intrinsic-height:\s*auto \d+px/);
  });
});
