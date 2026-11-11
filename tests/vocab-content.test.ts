/**
 * 單字卡的內容：卡片會脫離課文單獨出現（全部牌組、錯題本），課文單字區塊的提醒要寫在卡片上，說明也要自己看得懂。
 * 第五次審查找到的問題（同形異義、同字不同念法、連體詞、假二類的說法…）都在這裡擋住。
 */
import { describe, expect, it } from 'vitest';
import { DECKS, vocabById } from '../src/data/vocab';
import type { VocabItem } from '../src/data/types';
import { COURSE_LESSON_DATA } from './lessonData';
import { kanaInfo } from '../src/data/kana';

const ALL: VocabItem[] = DECKS.flatMap((d) => d.items);
const card = (id: string) => vocabById(id)!;

describe('用法說明', () => {
  it('中日同形異義的詞，卡片上都提醒和中文不一樣', () => {
    const ids = [
      'n5-0724', 'n4-0030', 'n4-0204', 'travel-0191', 'n5-0290', 'n4-0248', 'n5-0451', 'n4-0025', 'n4-0101',
      'n4-0128', 'n5-0537', 'n5-0721', 'anime-0036', 'n5-0644', 'anime-0076', 'course-0015', 'n5-0243',
    ];
    for (const id of ids) expect(card(id).note ?? '', `${id} ${card(id).kanji}`).toMatch(/不是|不說|無關/);
    expect(card('n4-0174').note).toContain('ほおん');
  });

  it('同一個漢字、不同讀音的卡片，說明都提到另一個念法（辛い からい／つらい、開く あく／ひらく…）', () => {
    const byKanji = new Map<string, VocabItem[]>();
    // 只寫假名、說明裡寫「漢字寫作「〜」」的卡片也算（やめる＝止める、うち＝家、ほか＝外）
    const spellings = (it: VocabItem): string[] =>
      it.kanji ? [it.kanji] : [...(it.note ?? '').matchAll(/漢字(?:寫作|寫)「([^」]+)」(?:（[^）]*）)?(?:或「([^」]+)」)?/g)].flatMap((m) => [m[1], m[2]].filter((x): x is string => !!x));
    for (const it of ALL) for (const k of spellings(it)) byKanji.set(k, [...(byKanji.get(k) ?? []), it]);
    const bad: string[] = [];
    let groups = 0;
    for (const [kanji, items] of byKanji) {
      const readings = new Set(items.map((it) => it.kana));
      if (readings.size < 2) continue;
      groups++;
      for (const it of items) {
        for (const other of readings) {
          if (other === it.kana) continue;
          if (!(it.note ?? '').includes(other.replace(/[〜～]/g, ''))) bad.push(`${it.id} ${kanji}（${it.kana}）沒有提到「${other}」`);
        }
      }
    }
    expect(groups).toBeGreaterThanOrEqual(10);
    expect(bad).toEqual([]);
  });

  it('外形像第二類的第一類動詞，說明都和課文一樣說「假二類」', () => {
    const fake = ALL.filter((it) => it.pos === 'verb' && it.verbGroup === 1 && /[いきぎしじちぢにひびぴみりえけげせぜてでねへべぺめれ]る$/.test(it.kana));
    expect(fake.length).toBeGreaterThanOrEqual(10);
    for (const it of fake) expect(it.note ?? '', `${it.id} ${it.kanji ?? it.kana}`).toContain('看起來像第二類，其實是第一類（假二類）');
    // 舊的說法「外形像第2類」和課文不一致
    for (const it of ALL) expect(it.note ?? '', it.id).not.toMatch(/第\s*[123]\s*類/);
  });

  it('自動詞的中文不寫他動詞的意思（ぬれる 是「濕」，不是「弄濕」）', () => {
    for (const it of ALL) if (/^自動詞/.test(it.note ?? '')) expect(it.zh, `${it.id} ${it.kanji ?? it.kana}`).not.toContain('弄');
    expect(card('n4-0284').note).toContain('ぬらす');
  });

  it('說明不提課內的編號（第幾課、文法幾）：卡片單獨出現時看不懂', () => {
    const bad = ALL.filter((it) => /第\s*\d+\s*課|文法\s*\d/.test(it.note ?? '')).map((it) => `${it.id}：${it.note}`);
    expect(bad).toEqual([]);
  });

  it('中文用教育部辭典的寫法：「拜拜」不寫「掰掰」', () => {
    for (const it of ALL) expect([it.zh, it.note ?? '', it.ex?.zh ?? ''].join(''), it.id).not.toContain('掰');
  });
});

describe('詞性', () => {
  it('連體詞（只能放在名詞前面）不標代名詞：この、その、どんな、大きな…', () => {
    const PRENOUN = ['この', 'その', 'あの', 'どの', 'こんな', 'そんな', 'あんな', 'どんな', 'どういう', 'おおきな', 'ちいさな'];
    for (const kana of PRENOUN) {
      const items = ALL.filter((it) => it.kana === kana);
      expect(items.length, kana).toBeGreaterThan(0);
      for (const it of items) {
        expect(it.pos, it.id).toBe('prenoun');
        expect(it.note ?? '', it.id).toMatch(/接名詞|名詞前面/);
      }
    }
  });

  it('同一個字（假名、漢字都一樣）在不同牌組的詞性一樣（もしもし 都是感嘆詞）', () => {
    const pos = new Map<string, VocabItem>();
    const bad: string[] = [];
    for (const it of ALL) {
      const key = `${it.kana}|${it.kanji ?? ''}`;
      const first = pos.get(key);
      if (!first) pos.set(key, it);
      else if (first.pos !== it.pos) bad.push(`${it.id}（${it.pos}）和 ${first.id}（${first.pos}）`);
    }
    expect(bad).toEqual([]);
  });

  it('大きな、小さな：和 大きい、小さい 互相提醒差別', () => {
    expect(card('n5-0777')).toMatchObject({ kana: 'おおきな', kanji: '大きな', pos: 'prenoun' });
    expect(card('n5-0778')).toMatchObject({ kana: 'ちいさな', kanji: '小さな', pos: 'prenoun' });
    expect(card('n5-0777').note).toContain('大きい');
    expect(card('n5-0778').note).toContain('小さい');
    expect(ALL.find((it) => it.kanji === '大きい')!.note).toContain('大きな');
    expect(ALL.find((it) => it.kanji === '小さい')!.note).toContain('小さな');
  });
});

describe('例句', () => {
  it('N5 牌組裡課程教過的字都有例句', () => {
    const taught = new Set<string>();
    for (const l of COURSE_LESSON_DATA) {
      for (const s of l.sections) for (const b of s.blocks) if (b.type === 'vocab') for (const w of b.items) if (w.id?.startsWith('n5-')) taught.add(w.id);
    }
    expect(taught.size).toBeGreaterThan(400);
    const missing = [...taught].filter((id) => !card(id).ex);
    expect(missing).toEqual([]);
  });

  it('N5 牌組的例句短、數字寫成漢字（和全假名的讀音對得上）', () => {
    for (const it of DECKS.find((d) => d.id === 'n5')!.items) {
      if (!it.ex) continue;
      expect([...it.ex.ja].length, `${it.id}「${it.ex.ja}」`).toBeLessThanOrEqual(26);
      expect(it.ex.ja, it.id).not.toMatch(/[0-9０-９]/);
    }
  });

  it('同一副牌組裡，不同的字不共用同一句例句；N4 課程單字的例句不超過 30 字（脫離課文也看得懂）', () => {
    const bad: string[] = [];
    for (const d of DECKS) {
      const seen = new Map<string, VocabItem>();
      for (const it of d.items) {
        if (!it.ex) continue;
        const prev = seen.get(it.ex.ja);
        if (prev) bad.push(`${it.id} 和 ${prev.id}：「${it.ex.ja}」`);
        else seen.set(it.ex.ja, it);
      }
    }
    expect(bad).toEqual([]);
    for (const it of DECKS.find((d) => d.id === 'n4')!.items) expect([...it.ex!.ja].length, `${it.id}「${it.ex!.ja}」`).toBeLessThanOrEqual(30);
  });

  it('出る 的中文有「接（電話）」：例句「電話に出てください」用的是這個意思', () => {
    expect(card('n5-0600').ex!.ja).toContain('電話に出');
    expect(card('n5-0600').zh).toContain('接（電話）');
  });
});

describe('假名表的提示', () => {
  it('を：說明單獨列出寫 wo、句子的拼音寫 o（和例字的拼音一致）', () => {
    const tip = kanaInfo('を')!.cell.tip ?? '';
    expect(tip).toContain('wo');
    expect(tip).toContain('hon o yomu');
  });

  it('ん：提醒不要念出 ㄣ 裡的母音', () => {
    expect(kanaInfo('ん')!.cell.tip).toMatch(/ㄜ/);
  });
});
