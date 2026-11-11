import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { cardBacks, cardMeanings, collectChars, groupChars, planFonts, type GroupFile } from '../scripts/nk-fonts.mjs';

/* 單字卡背面的意思（.f-zh：先用標題字型，沒有的字用 NK Meaning）要用預先下載的字型組 */

describe('單字卡背面的字型', () => {
  const deck = `export const n5 = { items: [
    { id: 'n5-0001', kana: 'でんわばんごう', zh: '電話號碼', pos: 'noun', ex: { ja: '電話番号は？', kana: 'でんわばんごうは？', zh: '請問電話幾號？' } },
    { id: 'n5-0002', kana: 'えき', zh: '車站', pos: 'noun' },
  ] };`;

  it('只收卡片的意思，照卡片順序；例句的翻譯用內文字型，不收', () => {
    expect(cardMeanings('data/vocab/n5.ts', deck)).toBe('電話號碼車站');
    expect(cardMeanings('data/lessons/lesson9.ts', deck)).toBe('');
    const { meaning } = collectChars([{ file: 'data/vocab/n5.ts', text: deck }]);
    expect(meaning.has('號')).toBe(true);
    for (const ch of '請問幾') expect(meaning.has(ch), ch).toBe(false);
  });

  it('標題字型有、別的地方又不是標題字的字：分到牌組的「卡片背面」組（預先下載），不放「其餘」組', () => {
    const f = (file: string, text: string, chars: string, hot = ''): GroupFile => ({ file, text, chars: new Set(chars), hot: new Set(hot) });
    // 「號碼」只出現在 A 頁的說明文字裡（不是標題）；「車站」是 B 頁的標題字
    const files = [f('pages/A.tsx', '<p>號碼</p><h1>今天</h1>', '號碼今天', '今天'), f('pages/B.tsx', '<h1>車站</h1>', '車站', '車站'), f('data/vocab/n5.ts', deck, '')];
    const display = new Set('號碼今天車站');
    const before = groupChars(display, files, { core: 3 });
    expect(before.find((g) => g.chars.includes('號'))!.key).toMatch(/^rest:/);

    const backs = cardBacks(files, display);
    expect(backs.map((b) => [b.file, [...b.hot].join('')])).toEqual([['data/vocab/n5.ts#卡片背面', '號碼']]);
    const groups = groupChars(display, [...files, ...backs], { core: 3 });
    const keyOf = (ch: string) => groups.find((g) => g.chars.includes(ch))!.key;
    expect(keyOf('號')).toBe('hot:data/vocab/n5.ts#卡片背面');
    // 已經是別的頁的標題字：照原本的組，那一頁要下載的檔不變
    expect(keyOf('車')).toBe('hot:pages/B.tsx');
    // 卡片背面的組排在各頁的組後面（各頁的字型檔編號不變）
    expect(groups.map((g) => g.key).indexOf('hot:data/vocab/n5.ts#卡片背面')).toBeGreaterThan(groups.map((g) => g.key).indexOf('hot:pages/B.tsx'));
  });

  it('7 副牌組的卡片背面算同一頁：好幾副牌組都有的字不會變成每一頁都要下載的「常用」組', () => {
    const decks = ['n5', 'n4', 'travel', 'anime'].map((d): GroupFile => ({ file: `data/vocab/${d}.ts#卡片背面`, text: '號', chars: new Set('號'), hot: new Set('號') }));
    const groups = groupChars(new Set('號'), decks, { core: 3 });
    expect(groups[0].key).toMatch(/^hot:data\/vocab\/.*#卡片背面$/);
  });

  it('實際的牌組：每張卡片背面的字都在預先下載的組裡（標題字型的一般組或 NK Meaning）', () => {
    const src = join(process.cwd(), 'src');
    const walk = (dir: string): string[] =>
      readdirSync(dir).flatMap((n) => {
        const p = join(dir, n);
        if (statSync(p).isDirectory()) return p.endsWith('generated') ? [] : walk(p);
        return /\.(ts|tsx)$/.test(n) ? [p] : [];
      });
    const sources = walk(src).map((p) => ({ file: relative(src, p).split('\\').join('/'), text: readFileSync(p, 'utf8') }));
    const plan = planFonts(sources, readFileSync(join(src, 'styles/app.css'), 'utf8'));
    const where = new Map<string, string>();
    for (const { fam, groups } of plan) {
      if (fam.chars === 'ja') continue;
      for (const g of groups) for (const ch of g.chars) if (!where.has(ch) || fam.chars === 'display') where.set(ch, `${fam.prefix}:${g.key}`);
    }
    const meanings = sources.map((s) => cardMeanings(s.file, s.text)).join('');
    expect(meanings.length).toBeGreaterThan(5000);
    const bad = new Set([...meanings].filter((ch) => ch.trim() && (!where.has(ch) || where.get(ch)!.includes(':rest:'))));
    expect([...bad].join('')).toBe('');
  });
});
