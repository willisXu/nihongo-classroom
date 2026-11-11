/**
 * 模擬考的考試模式（振假名）：只用課程教過的漢字寫的詞不標讀音（.furi-known），沒教過的字照樣標；
 * 課文頁（沒有 KnownKanji）全部照標。
 */
import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Ja, KnownKanji, allKnown } from '../src/components/Ja';
import { COURSE_LESSONS } from '../src/data/lessons/meta';
import { mock } from '../src/data/mock/n4';
import { rubyPairs } from '../src/lib/ja';
import type { DrillItem } from '../src/data/types';

const TAUGHT: ReadonlySet<string> = new Set(COURSE_LESSONS.flatMap((l) => [...l.kanji]));

const render = (text: string, known: ReadonlySet<string> | null) =>
  renderToStaticMarkup(createElement(KnownKanji, { value: known }, createElement(Ja, { text })));

/** 模擬考裡所有的日文（題目、選項、短文、對話） */
function mockTexts(): string[] {
  const out: string[] = [];
  const ofItem = (d: DrillItem) => {
    if (d.kind === 'choice') out.push(...(d.ja ? [d.ja] : []), ...d.options);
    if (d.kind === 'order') out.push(...d.tiles);
    if (d.kind === 'listen') out.push(d.ja, ...(d.optionsJa ? d.options : []));
    if (d.kind === 'talk') out.push(...d.lines.flatMap((l) => [l.ja, l.who]), ...(d.optionsJa ? d.options : []));
  };
  for (const s of mock.sections) for (const p of s.parts) {
    for (const ln of p.reading?.lines ?? []) out.push(ln.ja);
    p.items.forEach(ofItem);
  }
  return out;
}

describe('模擬考的考試模式（振假名）', () => {
  it('學過的字：課程的 284 個漢字，intro 寫的數字和它一樣', () => {
    expect(TAUGHT.size).toBe(284);
    expect(mock.intro).toContain(`${TAUGHT.size} 個漢字`);
  });

  it('只用學過的字寫的詞算「學過」：々、ヶ、數字、假名不算要學的字', () => {
    expect(allKnown('駅', TAUGHT)).toBe(true);
    expect(allKnown('会社', TAUGHT)).toBe(true);
    expect(allKnown('時々', TAUGHT)).toBe(true);
    expect(allKnown('3ヶ月', TAUGHT)).toBe(true);
    expect(allKnown('10時半', TAUGHT)).toBe(true);
    // 傘、資料的 資 都不在 284 個字裡
    expect(allKnown('傘', TAUGHT)).toBe(false);
    expect(allKnown('資料', TAUGHT)).toBe(false);
  });

  it('考試模式：學過的詞加上 furi-known（CSS 藏起讀音），沒學過的照樣標，⟦⟧ 考念法的詞照舊不標', () => {
    const html = render('駅《えき》で傘《かさ》を⟦住所⟧に送《おく》りました。', TAUGHT);
    expect(html).toContain('<ruby class="furi-known">駅<rp>（</rp><rt>えき</rt>');
    expect(html).toContain('<ruby class="furi-known">送<rp>（</rp><rt>おく</rt>');
    expect(html).toContain('<ruby>傘<rp>（</rp><rt>かさ</rt>');
    expect(html).toContain('<u class="ja-target">住所</u>');
    expect(html.match(/<rt>/g)?.length).toBe(3);
  });

  it('課文頁（沒有包 KnownKanji）：全部照標，不加 class', () => {
    const html = render('駅《えき》で傘《かさ》を買《か》いました。', null);
    expect(html).not.toContain('furi-known');
    expect(html.match(/<ruby>/g)?.length).toBe(3);
  });

  it('模擬考裡大部分的讀音是學過的字（正式考試不標），沒教過的字照樣標', () => {
    const pairs = mockTexts().flatMap(rubyPairs);
    const known = pairs.filter(([base]) => allKnown(base, TAUGHT)).length;
    // 報告量到的比例約七成：題目改了以後也不會差太多
    expect(known / pairs.length).toBeGreaterThan(0.6);
    expect(pairs.length - known).toBeGreaterThan(100);
  });
});
