/**
 * 漢字表（data/kanji.ts）的讀音要涵蓋課文實際用到的念法。
 * 漢字區塊、手寫描字頁的「音讀／訓讀」都是從漢字表來的；content-checks 只檢查漢字區塊的例詞裡「那個字」，
 * 例詞裡的其他字、課文其他地方的念法都沒有檢查，所以 祝日《しゅくじつ》 的 日（ジツ）、一日中《いちにちじゅう》 的 中（ジュウ）
 * 一直沒有列進漢字表。這裡把課文裡每一個「漢字《讀音》」拆開：漢字表裡有的字，都要用表上的讀音（加上連濁、促音化）念。
 */
import { describe, expect, it } from 'vitest';
import { COURSE_LESSON_DATA } from './lessonData';
import { kanjiInfo } from '../src/data/kanji';
import { isKanji } from '../src/lib/ja';
import { toHiragana } from '../src/lib/romaji';

const DAKU: Record<string, string> = { か: 'が', き: 'ぎ', く: 'ぐ', け: 'げ', こ: 'ご', さ: 'ざ', し: 'じ', す: 'ず', せ: 'ぜ', そ: 'ぞ', た: 'だ', ち: 'ぢ', つ: 'づ', て: 'で', と: 'ど', は: 'ば', ひ: 'び', ふ: 'ぶ', へ: 'べ', ほ: 'ぼ' };
const HANDAKU: Record<string, string> = { は: 'ぱ', ひ: 'ぴ', ふ: 'ぷ', へ: 'ぺ', ほ: 'ぽ' };
const I_ROW: Record<string, string> = { う: 'い', く: 'き', ぐ: 'ぎ', す: 'し', つ: 'ち', ぬ: 'に', ぶ: 'び', む: 'み', る: 'り' };

/** 一個讀音在詞裡可能的樣子：連濁（か→が、は→ば・ぱ）、促音化（いち→いっ、がく→がっ、じゅう→じゅっ） */
function soundChanges(r: string): string[] {
  const out = new Set([r]);
  const head = r[0];
  if (DAKU[head]) out.add(DAKU[head] + r.slice(1));
  if (HANDAKU[head]) out.add(HANDAKU[head] + r.slice(1));
  for (const x of [...out]) {
    if (x.length >= 2 && /[つちくき]$/.test(x)) out.add(x.slice(0, -1) + 'っ');
    if (x === 'じゅう') out.add('じゅっ');
  }
  return [...out];
}

/** 漢字表上這個字的讀音：音讀、訓讀的詞幹（食《た》べる）和名詞形（割引《わりびき》、試合《しあい》、建物《たてもの》） */
function tableReadings(ch: string): string[] {
  const info = kanjiInfo(ch)!;
  const base = new Set<string>(info.on.map(toHiragana));
  for (const k of info.kun) {
    const [stem, okuri = ''] = k.split('・');
    base.add(stem);
    if (!okuri) continue;
    base.add(stem + okuri);
    const last = okuri.slice(-1);
    if (I_ROW[last]) base.add(stem + okuri.slice(0, -1) + I_ROW[last]);
    if (last === 'る') base.add(stem + okuri.slice(0, -1));
  }
  return [...base].flatMap(soundChanges);
}

/**
 * 不照一個字一個字念的詞（整個詞一起比對），漢字表不列這些念法。
 * 每一個都要是課文真的需要的（拿掉就拆不開，測試會檢查）；新的課用到別的特別念法時，先想想是不是漢字表漏了讀音。
 */
const SPECIAL: Record<string, string[]> = {
  // 熟字訓、特別的念法（整個詞一起念）
  今日: ['きょう'],
  明日: ['あした', 'あす'],
  昨日: ['きのう'],
  今朝: ['けさ'],
  今年: ['ことし'],
  '1日': ['ついたち'],
  二十歳: ['はたち'],
  八日: ['ようか'],
  一人: ['ひとり'],
  二人: ['ふたり'],
  大人: ['おとな'],
  時計: ['とけい'],
  上手: ['じょうず'],
  下手: ['へた'],
  風邪: ['かぜ'],
  梅雨: ['つゆ'],
  田舎: ['いなか'],
  七夕: ['たなばた'],
  土産: ['みやげ'],
  八百屋: ['やおや'],
  海老: ['えび'],
  小雨: ['こさめ'],
  日本: ['にほん'],
  切手: ['きって'],
  文字: ['もじ'],
  // お父《とう》さん、お母《かあ》さん、お兄《にい》さん、お姉《ねえ》さん：讀音只標在漢字上
  父: ['とう'],
  母: ['かあ'],
  兄: ['にい'],
  姉: ['ねえ'],
  // 来る 是第三類動詞：来《き》ます、来《こ》ない
  来: ['き', 'こ'],
  // 第 33 課說「平常寫假名」的漢字寫法：{{下《くだ》さい}}、{{有難《ありがと》う}}
  下: ['くだ'],
  有難: ['ありがと'],
  // 人名、地名、專有名詞（八《や》ツ橋 是京都的點心）
  台北: ['たいぺい'],
  中野: ['なかの'],
  千葉: ['ちば'],
  山本: ['やまもと'],
  小川: ['おがわ'],
  函館: ['はこだて'],
  新潟: ['にいがた'],
  三鷹: ['みたか'],
  八: ['や'],
  // 超出 N4 範圍、課文只在說明或告示裡出現一次的詞
  家賃: ['やちん'],
  工夫: ['くふう'],
  足元: ['あしもと'],
  上座: ['かみざ'],
};

/** 一串數字（含中間的逗號、頓號）換成一個 0 */
const digitsAsOne = (s: string) => s.replace(/[0-9０-９]+(?:[,，、][0-9０-９]+)*/g, '0');

/**
 * 讀音能不能拆成：漢字表裡的字用表上的讀音、特別的詞整個比對、其他漢字和數字至少一個假名、假名照寫。
 * 一串數字當成一個字（0 常常不念：｜1,005円《せんごえん》；逗號、頓號不念：｜2、3年《にさんねん》）。
 */
function splittable(word: string, reading: string, special: Record<string, string[]> = SPECIAL): boolean {
  const chars = [...digitsAsOne(toHiragana(word))];
  const r = toHiragana(reading);
  const memo = new Map<string, boolean>();
  const go = (i: number, j: number): boolean => {
    const key = `${i},${j}`;
    if (memo.has(key)) return memo.get(key)!;
    let ok = false;
    if (i === chars.length) ok = j === r.length;
    else {
      const rest = chars.slice(i).join('');
      for (const [w, rs] of Object.entries(special)) {
        const sw = digitsAsOne(w);
        if (ok || !rest.startsWith(sw)) continue;
        ok = rs.some((x) => r.startsWith(x, j) && go(i + [...sw].length, j + x.length));
      }
      const ch = chars[i];
      if (ok) {
        // 特別的詞拆得開就好
      } else if (kanjiInfo(ch)) {
        ok = tableReadings(ch).some((m) => r.startsWith(m, j) && go(i + 1, j + m.length));
      } else if (ch === '々' && i > 0 && kanjiInfo(chars[i - 1])) {
        // 時々《ときどき》、人々《ひとびと》：重複前一個字的讀音
        ok = tableReadings(chars[i - 1]).some((m) => r.startsWith(m, j) && go(i + 1, j + m.length));
      } else if (/[\p{Script=Han}々ヶ0-9０-９]/u.test(ch)) {
        for (let k = j + 1; k <= r.length && !ok; k++) ok = go(i + 1, k);
      } else ok = r[j] === ch && go(i + 1, j + 1);
    }
    memo.set(key, ok);
    return ok;
  };
  return go(0, 0);
}

/** 課文裡的每一個字串（會話、例句、說明、練習題…） */
function strings(o: unknown): string[] {
  if (typeof o === 'string') return [o];
  if (Array.isArray(o)) return o.flatMap(strings);
  if (o && typeof o === 'object') return Object.values(o).flatMap(strings);
  return [];
}

/**
 * 字串裡標了讀音的詞 [寫法, 讀音]（和 lib/ja.ts 的 parseJa 一樣：｜ 到《之間，或《前面連續的漢字）。
 * 說明文字是中文，書名號《いろどり 生活の日本語》不是讀音：《》裡只有假名時才算。
 */
function rubyOf(s: string): [string, string][] {
  const out: [string, string][] = [];
  let from = 0;
  for (const m of s.matchAll(/《([^》]*)》/g)) {
    const before = s.slice(from, m.index);
    from = m.index + m[0].length;
    if (!/^[ぁ-ゖァ-ヺー]+$/.test(m[1])) continue;
    const bar = before.lastIndexOf('｜');
    let base = bar >= 0 ? before.slice(bar + 1) : '';
    if (!base) {
      const chars = [...before];
      let k = chars.length;
      while (k > 0 && isKanji(chars[k - 1])) k--;
      base = chars.slice(k).join('');
    }
    if (base) out.push([base, m[1]]);
  }
  return out;
}

describe('漢字表的讀音涵蓋課文的念法', () => {
  it('課文裡每一個「漢字《讀音》」，漢字表裡有的字都能用表上的讀音拆出來（特別的念法列在 SPECIAL）', () => {
    const bad = new Map<string, number[]>();
    const usedSpecial = new Set<string>();
    let checked = 0;
    for (const l of COURSE_LESSON_DATA) {
      for (const s of strings(l)) {
        for (const [word, reading] of rubyOf(s)) {
          if (![...word].some((ch) => kanjiInfo(ch))) continue;
          checked++;
          if (splittable(word, reading)) {
            // 這個特別的詞是不是非用不可（拿掉就拆不開）
            for (const w of Object.keys(SPECIAL)) {
              if (usedSpecial.has(w) || !word.includes(w)) continue;
              const { [w]: _drop, ...rest } = SPECIAL;
              if (!splittable(word, reading, rest)) usedSpecial.add(w);
            }
            continue;
          }
          const key = `${word}《${reading}》`;
          bad.set(key, [...(bad.get(key) ?? []), l.id]);
        }
      }
    }
    const list = [...bad].map(([key, ls]) => {
      const chars = [...new Set([...key.split('《')[0]].filter((ch) => kanjiInfo(ch)))];
      const table = chars.map((ch) => `${ch}：${[...kanjiInfo(ch)!.on, ...kanjiInfo(ch)!.kun].join('、')}`).join('；');
      return `${key}（第 ${[...new Set(ls)].join('、')} 課）漢字表：${table}`;
    });
    expect(list).toEqual([]);
    expect(checked).toBeGreaterThan(5000);
    // 用不到的特別念法（課文改掉了，或漢字表已經有這個讀音）要拿掉
    expect(Object.keys(SPECIAL).filter((w) => !usedSpecial.has(w))).toEqual([]);
  });

  it('拆讀音的規則', () => {
    expect(splittable('祝日', 'しゅくじつ')).toBe(kanjiInfo('日')!.on.includes('ジツ'));
    expect(splittable('学校', 'がっこう')).toBe(true); // がく → がっ
    expect(splittable('時々', 'ときどき')).toBe(true); // 々 重複前一個字（連濁）
    expect(splittable('三百', 'さんびゃく')).toBe(true); // ひゃく → びゃく
    expect(splittable('今日中', 'きょうじゅう')).toBe(kanjiInfo('中')!.on.includes('ジュウ'));
    expect(splittable('日本語', 'にほんご')).toBe(true); // 特別的詞整個比對
    expect(splittable('山', 'かわ')).toBe(false);
    expect(splittable('一か月', 'いっかげつ')).toBe(true); // 中間的假名照寫
  });
});
