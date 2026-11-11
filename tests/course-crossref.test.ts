/**
 * 課程內容的前後關係：
 * 1. 說明裡寫「第 N 課學過／會學」的詞，第 N 課真的有教（文法、單字、漢字）。
 * 2. 練習題、聽力題（含單元小測驗）用到的詞，單字卡不能排在更後面的課（上完這一課練「這一課的單字」才會有它）。
 */
import { describe, expect, it } from 'vitest';
import { COURSE_LESSON_DATA } from './lessonData';
import { DECKS, vocabById } from '../src/data/vocab';
import type { CourseLesson, DrillItem, Inline, LessonBlock, VocabItem } from '../src/data/types';
import { jaPlain, jaReading } from '../src/lib/ja';
import { conjugate, type VerbForm } from '../src/lib/verbs';
import { homeworkInlines } from '../src/lib/homework';
import { fillBlank, fillTarget } from '../src/components/Drill';

const lessonById = new Map(COURSE_LESSON_DATA.map((l) => [l.id, l]));

/* ---------------- 說明文字 ---------------- */

function blockInlines(b: LessonBlock): Inline[] {
  switch (b.type) {
    case 'p':
      return [b.text];
    case 'callout':
      return b.items;
    case 'table':
      return b.rows.flat();
    case 'dialog':
    case 'reading':
      return b.scene ? [b.scene] : [];
    case 'grammar':
      return [...b.points, ...b.examples.flatMap((e) => (e.note ? [e.note] : []))];
    case 'examples':
      return b.items.flatMap((e) => (e.note ? [e.note] : []));
    case 'vocab':
      return [...(b.note ? [b.note] : []), ...b.items.flatMap((w) => (w.note ? [w.note] : []))];
    case 'kanji':
      return b.items.flatMap((k) => (k.note ? [k.note] : []));
    case 'drill':
      return [...(b.intro ? [b.intro] : []), ...b.items.flatMap((d) => [...('q' in d && d.q ? [d.q] : []), ...(d.why ? [d.why] : [])])];
    default:
      return [];
  }
}

function inlinesOf(l: CourseLesson): Inline[] {
  const out: Inline[] = [l.summary, ...l.goals, ...l.homework.flatMap(homeworkInlines), ...(l.next ? [l.next] : [])];
  for (const s of l.sections) for (const b of s.blocks) out.push(...blockInlines(b));
  return out;
}

/** 說明裡的日文（[[ ]] 的 | 前面、{{ }}） */
const TERM = /\[\[([^\]]+)\]\]|\{\{([^}]+)\}\}/g;
const termsOf = (s: string) => [...s.matchAll(TERM)].map((m) => (m[1] ?? m[2]).split('|')[0]);

/** 比較用的寫法：讀音、句型的空格、〜 和標點拿掉 */
function norm(t: string): string {
  let p = t;
  try {
    p = jaPlain(t);
  } catch {
    // 格式錯誤由 course.test.ts 抓
  }
  return p.replace(/〔[^〕]*〕/g, ' ').replace(/[〜～\s　、。，．・？！?!「」（）()：:／/…―✗✓△]/g, '');
}

/** 語尾不同也算同一個（〜ます／〜ました、〜てもらう／〜てもらいます、する／します） */
const ENDINGS = /(ませんでした|ました|ません|ます|でした|です|る|た|だ|て|で|ない)$/;
const U_TO_I: Record<string, string> = { う: 'い', く: 'き', ぐ: 'ぎ', す: 'し', つ: 'ち', ぬ: 'に', ぶ: 'び', む: 'み', る: 'り' };
function variants(t: string): string[] {
  const out = new Set([t]);
  const stem = t.replace(ENDINGS, '');
  if (stem.length >= 2 && stem !== t) out.add(stem);
  if (/ています$/.test(t)) out.add(t.replace(/ています$/, 'ている'));
  if (/ている$/.test(t)) out.add(t.replace(/ている$/, 'ています'));
  if (/する$/.test(t)) out.add(t.replace(/する$/, 'し'));
  // 辭書形 → ます形的詞幹（〜てもらう → 〜てもらい）
  const last = t.slice(-1);
  if (U_TO_I[last] && t.length >= 2) out.add(t.slice(0, -1) + U_TO_I[last]);
  const lead = t.replace(/^(です|ます)/, '');
  if (lead) out.add(lead);
  return [...out];
}

/**
 * 一課教的東西：
 * - grammar：文法段落的標題、句型、課程摘要的文法（切成一段一段：「〜から〜まで」→ から、まで）
 * - words：單字區塊的詞（動詞、形容詞也算變化的詞幹）、漢字和漢字的例詞
 * - explained：文法段落的說明、表格、提醒裡的日文（第 N 課在說明裡教的東西，例如第 12 課的 [[よじ]]）
 */
function taughtIn(l: CourseLesson) {
  const grammar: string[] = [...l.grammar];
  const words: string[] = [];
  const explained: string[] = [];
  for (const s of l.sections) {
    for (const b of s.blocks) {
      if (b.type === 'grammar') grammar.push(s.title, b.title, b.form);
      if (/^g\d/.test(s.id) && (b.type === 'grammar' || b.type === 'table' || b.type === 'callout')) for (const t of blockInlines(b)) explained.push(...termsOf(t));
      if (b.type === 'vocab') {
        for (const w of b.items) {
          words.push(jaPlain(w.ja), jaReading(w.ja));
          const card = w.id ? vocabById(w.id) : undefined;
          const pos = card?.pos ?? w.pos;
          const group = card?.verbGroup ?? w.group;
          if (pos === 'verb' && group) {
            // 單字卡存辭書形（第 25 課以前的單字區塊寫ます形）：辭書形、各種變化和詞幹都算
            for (const base of [card?.kanji ?? jaPlain(w.ja), card?.kana ?? jaReading(w.ja)]) {
              const dict = base.replace(/[〜～]/g, '');
              words.push(dict);
              for (const f of ['masu', 'te', 'ta', 'nai'] as VerbForm[]) {
                try {
                  const form = conjugate(dict, group, f);
                  words.push(form, form.replace(/(ます|て|で|た|だ|ない)$/, ''));
                } catch {
                  // 單字區塊寫ます形、沒有單字卡的詞：上面已經放了寫法
                }
              }
            }
          }
          if (pos === 'i-adj') words.push(jaPlain(w.ja).replace(/い$/, ''));
        }
      }
      if (b.type === 'kanji') for (const k of b.items) words.push(k.ch, ...k.words.map((w) => jaPlain(w.ja)));
    }
  }
  const pieces = (xs: string[]) => xs.flatMap((x) => x.split(/[／/、・，,：]|\s+|〔[^〕]*〕/)).map(norm).filter(Boolean);
  return { grammar: [...pieces(grammar), ...grammar.map(norm)].filter(Boolean), words: [...words.map(norm), ...pieces(explained)].filter(Boolean) };
}

/** 這個詞是不是那一課教的：寫法一樣，或一個包含另一個（短的要 2 個字以上；一個字的助詞要是句型的開頭） */
function taughtTerm(term: string, taught: { grammar: string[]; words: string[] }): boolean {
  const t0 = norm(term);
  if (!t0) return true;
  for (const t of variants(t0)) {
    for (const g of taught.grammar) {
      for (const gv of variants(g)) {
        if (gv === t || (t.length >= 2 && gv.includes(t)) || (gv.length >= 2 && t.includes(gv))) return true;
        // 一個字的助詞（[[が]]、[[に]]）：句型裡接在空格後面的那個助詞
        if (t0.length === 1 && gv.startsWith(t0)) return true;
      }
    }
    for (const w of taught.words) for (const wv of variants(w)) if (wv === t || (wv.length >= 2 && t.includes(wv)) || (t.length >= 2 && wv.includes(t))) return true;
  }
  return false;
}

/** 句子（。！？；切開，[[ ]]、{{ }} 裡面的標點不算） */
function sentencesOf(text: string): string[] {
  const masked = text.replace(/\[\[[^\]]*\]\]|\{\{[^}]*\}\}/g, (m) => m.replace(/[。！？；]/g, '\u0001'));
  return masked.split(/(?<=[。！？；])/).map((x) => x.replace(/\u0001/g, '？'));
}

/**
 * 說明裡的「第 N 課」和它說的詞：
 * - [[詞]]（第 N 課）：括號前面那個詞
 * - 第 N 課學／教／學過／才學……：同一句裡的日文；這一句沒有日文、而且是接在上一句後面的括號（「（第 25 課學了て形，就能連成一句。）」），用上一句的日文
 * 其他的「第 N 課」（「時間（第 12 課）」、「第 25 課的複誦」）只能人工看，不檢查。
 */
function lessonRefs(text: string): { n: number; terms: string[]; sentence: string }[] {
  const out: { n: number; terms: string[]; sentence: string }[] = [];
  const sentences = sentencesOf(text);
  sentences.forEach((sen, si) => {
    for (const m of sen.matchAll(/第\s*(\d+)\s*課/g)) {
      const before = sen.slice(0, m.index);
      const after = sen.slice((m.index ?? 0) + m[0].length);
      // 《いろどり》《大家的日本語》的課次（[[ ]]、{{ }} 裡的《讀音》不算書名）
      if (/(》|いろどり|大家的日本語)[^。]{0,12}$/.test(before.replace(/\[\[[^\]]*\]\]|\{\{[^}]*\}\}/g, '□'))) continue;
      const n = Number(m[1]);
      const bareTerm = /（\s*$/.test(before) && /^\s*[）、，]/.test(after) ? /(\]\]|\}\})\s*（\s*$/.test(before) : false;
      const teach = /^\s*(?:才|會|就|再)?(?:學|教)/.test(after);
      if (bareTerm) {
        const t = termsOf(before.replace(/（\s*$/, ''));
        out.push({ n, terms: t.slice(-1), sentence: sen });
      } else if (teach) {
        let terms = termsOf(sen);
        if (!terms.length && /^\s*（/.test(sen) && si > 0) terms = termsOf(sentences[si - 1]);
        if (terms.length) out.push({ n, terms, sentence: sen });
      }
    }
  });
  return out;
}

describe('交叉引用：說明裡的「第 N 課」', () => {
  it('第 9–56 課：[[詞]]（第 N 課）、「第 N 課學／教」的詞，第 N 課的文法、單字、漢字或文法說明裡有', () => {
    const cache = new Map<number, ReturnType<typeof taughtIn>>();
    const bad: string[] = [];
    let checked = 0;
    // N5、N4 每一課（第 9–56 課）說的「第 N 課」；被引用的課可以是任何一課
    for (const l of COURSE_LESSON_DATA) {
      for (const text of inlinesOf(l)) {
        for (const ref of lessonRefs(text)) {
          const target = lessonById.get(ref.n);
          if (!target || ref.n === l.id) continue;
          if (!cache.has(ref.n)) cache.set(ref.n, taughtIn(target));
          checked++;
          if (!ref.terms.some((t) => taughtTerm(t, cache.get(ref.n)!))) bad.push(`第 ${l.id} 課「${ref.sentence.trim()}」：第 ${ref.n} 課沒有教 ${ref.terms.join('、')}`);
        }
      }
    }
    expect(bad).toEqual([]);
    // 有真的檢查到（寫法改了、規則抓不到時會變少；擴大到 N4 時約 480 處）
    expect(checked).toBeGreaterThan(400);
  });

  it('抓得到第五次審查的那一種錯（第 24 課原本的寫法）', () => {
    const l24 = lessonById.get(24)!;
    const wrong = '一句說完，再用 [[それから]] 接下一件事。（第 25 課學了て形，就能連成一句。）';
    const right = '一句說完，再用 [[それから]] 接下一件事。（第 27 課會學用て形把動作連成一句：{{〜て、〜て}}。）';
    const check = (text: string) => lessonRefs(text).filter((r) => !r.terms.some((t) => taughtTerm(t, taughtIn(lessonById.get(r.n)!))));
    expect(check(wrong).length).toBe(1);
    expect(check(right)).toEqual([]);
    expect(inlinesOf(l24)).toContain(right);
  });
});

/* ---------------- 單字卡分課 ---------------- */

const ALL_CARDS: VocabItem[] = DECKS.flatMap((d) => d.items);
const HAN = /\p{Script=Han}/u;
const KATA_ONLY = /^[ァ-ヺー・]+$/;

/** 單字卡的字在句子裡的樣子：寫法（有漢字時用漢字）、動詞的ます形／て形／た形／ない形的詞幹、い形容詞的詞幹 */
function cardForms(it: VocabItem): string[] {
  const out = new Set<string>();
  const w = (it.kanji ?? it.kana).replace(/[〜～]/g, '');
  out.add(w);
  if (it.pos === 'verb' && it.verbGroup) {
    for (const form of ['masu', 'te', 'ta', 'nai'] as VerbForm[]) {
      try {
        out.add(conjugate(w, it.verbGroup, form).replace(/(ます|て|で|た|だ|ない)$/, ''));
      } catch {
        // ある 這種沒有某個形的
      }
    }
  }
  if (it.pos === 'i-adj') out.add(w.replace(/い$/, ''));
  // 太短的假名會出現在別的詞裡（した、せん）：漢字都留，片假名 2 個字以上，平假名 3 個字以上
  return [...out].filter((x) => (HAN.test(x) ? true : KATA_ONLY.test(x) ? x.length >= 2 : x.length >= 3));
}

const PARTICLES = 'をがはにでとものへやかねよ';
/** 句子裡有這個詞：一個漢字的詞前後不能是別的漢字（鈴木、田中），片假名前後不能是片假名，平假名前後要是助詞、漢字或標點 */
function hasWord(text: string, f: string): boolean {
  for (let at = text.indexOf(f); at >= 0; at = text.indexOf(f, at + 1)) {
    const prev = text[at - 1] ?? '';
    const next = text[at + f.length] ?? '';
    if (HAN.test(f)) {
      if ([...f].length === 1 && (HAN.test(prev) || HAN.test(next) || /[ぁ-ゖ]/.test(next) && !PARTICLES.includes(next))) continue;
      if (HAN.test(prev) && HAN.test(f[0])) continue;
      return true;
    }
    if (KATA_ONLY.test(f)) {
      if (/[ァ-ヺー]/.test(prev) || /[ァ-ヺー]/.test(next)) continue;
      return true;
    }
    const okPrev = !/[ぁ-ゖー]/.test(prev) || PARTICLES.includes(prev);
    const okNext = !/[ぁ-ゖー]/.test(next) || PARTICLES.includes(next);
    if (okPrev && okNext) return true;
  }
  return false;
}

/** 題目上會看到、聽到的正確句子：選擇題填好答案的句子（沒有題目句時是正確的選項）、排列題、聽力題 */
function drillTexts(d: DrillItem): string[] {
  switch (d.kind) {
    case 'choice': {
      const ans = d.options[d.answer];
      if (!d.ja) return [jaPlain(ans)];
      return [jaPlain(/＿＿/.test(d.ja) ? fillBlank(d.ja, ans) : fillTarget(d.ja, ans))];
    }
    case 'order':
      return [d.tiles.map(jaPlain).join('')];
    case 'listen':
      return [jaPlain(d.ja), ...(d.optionsJa ? [jaPlain(d.options[d.answer])] : [])];
    case 'talk':
      return [...d.lines.map((l) => jaPlain(l.ja)), ...(d.optionsJa ? [jaPlain(d.options[d.answer])] : [])];
  }
}

/**
 * 刻意在卡片那一課以前就用的詞（第幾課起可以用、為什麼）：整句的招呼語、寫法一樣但意思不同的詞。
 * 第 9–56 課都算；卡片沒有分到課的，until 寫到最後一課（56）。改了內容不再需要時要拿掉（測試會檢查）。
 */
const EARLY_USE: { word: string; from: number; until: number; why: string }[] = [
  { word: 'お願いします', from: 9, until: 16, why: '第 9 課的 [[どうぞよろしくお願いします]] 是整句的招呼語；[[お願いします]]（麻煩你）第 17 課點餐時學' },
  { word: '住ん', from: 11, until: 25, why: '第 11 課的 [[〜に住んでいます]] 先當整句記；[[住む]] 和 {{〜ています}} 第 26 課學' },
  { word: 'よかった', from: 20, until: 31, why: '第 20 課的 [[よかったです]] 是 [[いい]] 的過去；第 32 課的卡片是「太好了」（[[よかった]]）' },
  {
    word: 'お元気ですか',
    from: 55,
    until: 56,
    why: '第 55、56 課的 [[ご家族はお元気ですか]] 是問對方的家人好不好：[[元気]]（第 28 課）前面加尊敬的 [[お]]（第 55 課：說對方的事，名詞前面加 [[お]]、[[ご]]）。卡片 n5-0028 是很久不見時打招呼的整句「你好嗎？」，課程沒有當單字教',
  },
  { word: 'ただいま', from: 56, until: 56, why: '第 56 課的 [[ただいま]]（[[高橋はただいま会議中でございます]]）是「現在、馬上」的鄭重說法，第 56 課的單字區塊有教（不做卡片）；卡片 n5-0016 是回到家時說的「我回來了」' },
];

describe('單字卡分課', () => {
  // 卡片在第幾課的單字區塊；N5 牌組和課程補充牌組的卡沒有分到課的，算「沒有課」
  const cardLesson = new Map<string, number>();
  for (const l of COURSE_LESSON_DATA) for (const s of l.sections) for (const b of s.blocks) if (b.type === 'vocab') for (const w of b.items) if (w.id) cardLesson.set(w.id, l.id);
  for (const it of ALL_CARDS) if (/^(n5|course)-/.test(it.id) && !cardLesson.has(it.id)) cardLesson.set(it.id, Infinity);
  // 每個寫法最早在哪一課有卡片
  const formLesson = new Map<string, { lesson: number; id: string }>();
  for (const [id, lesson] of cardLesson) {
    for (const f of cardForms(vocabById(id)!)) if (!formLesson.has(f) || formLesson.get(f)!.lesson > lesson) formLesson.set(f, { lesson, id });
  }
  // 漢字區塊教過的詞（讀音、意思都有）也算教過
  const kanjiWordLesson = new Map<string, number>();
  for (const l of COURSE_LESSON_DATA) for (const s of l.sections) for (const b of s.blocks) if (b.type === 'kanji') for (const k of b.items) for (const w of k.words) {
    const p = jaPlain(w.ja).replace(/[〜～]/g, '');
    if (!kanjiWordLesson.has(p)) kanjiWordLesson.set(p, l.id);
  }

  it('第 9–56 課的練習題、聽力題、單元小測驗用到的詞，卡片在這一課或前面的課（漢字區塊教過的也算）', () => {
    const bad: string[] = [];
    const usedEarly = new Set<string>();
    for (const l of COURSE_LESSON_DATA) {
      for (const s of l.sections) {
        for (const b of s.blocks) {
          if (b.type !== 'drill') continue;
          b.items.forEach((d, i) => {
            for (const t of drillTexts(d)) {
              for (const [f, { lesson, id }] of formLesson) {
                if (lesson <= l.id || !hasWord(t, f)) continue;
                // 前面的課有教更長的詞包含它（日本語 ⊃ 日本）
                if ([...formLesson].some(([g, gv]) => gv.lesson <= l.id && g.length > f.length && g.includes(f) && t.includes(g))) continue;
                if ((kanjiWordLesson.get(f) ?? Infinity) <= l.id) continue;
                const early = EARLY_USE.find((e) => e.word === f && e.from <= l.id && l.id <= e.until);
                if (early) {
                  usedEarly.add(early.word);
                  continue;
                }
                const where = lesson === Infinity ? '沒有分到任何一課' : `在第 ${lesson} 課`;
                bad.push(`第 ${l.id} 課「${s.title}」第 ${i + 1} 題「${t}」：「${f}」（${id}）的卡片${where}`);
              }
            }
          });
        }
      }
    }
    expect(bad).toEqual([]);
    expect(EARLY_USE.map((e) => e.word).filter((w) => !usedEarly.has(w))).toEqual([]);
  });

  it('抓得到第五次審查找到的那一種情形', () => {
    // テレビ 原本沒有分到課，第 13 課的練習題就考了；現在分在第 13 課
    expect(cardLesson.get('n5-0445')).toBe(13);
    expect(hasWord('昨日はテレビを見ませんでした。', 'テレビ')).toBe(true);
    // 短的假名、名字裡的字不算（鈴木 的 木、じゃありません 的 あり）
    expect(hasWord('鈴木さんは日本人じゃありません。', '木')).toBe(false);
    expect(hasWord('鈴木さんは日本人じゃありません。', 'じゃあ')).toBe(false);
  });

  it('擴大到 N4 時找到的詞：卡片移到第一次用到的課，沒有分到課的 N5 基本字放進主題合適的課', () => {
    const at: Record<string, number> = {
      // 卡片原本在後面的課
      'n5-0435': 35, // 黒い（原本第 43 課）
      'n5-0250': 37, // 砂糖（原本第 55 課）
      'n5-0310': 39, // 問題（原本第 56 課）
      'n5-0301': 44, // エアコン（原本第 48 課）
      'n4-0278': 47, // できれば（原本第 51 課）
      'n5-0598': 48, // 出かける（原本第 50 課）
      'n4-0301': 49, // サッカー（原本第 53 課）
      // 第 55 課練習題的「申し訳ありません」原本沒有分到課，被當成第 56 課的「申す」
      'business-0107': 55,
      // 原本沒有分到課的 N5 基本字
      'n5-0320': 16, // 作文
      'n5-0072': 18, // 〜階
      'n5-0500': 19, // いかが
      'n5-0664': 19, // うるさい
      'n5-0286': 21, // ドア
      'n5-0121': 22, // 次
      'n5-0134': 22, // 今月
      'n5-0137': 22, // 毎月
      'n5-0135': 24, // 来月
      'n5-0026': 26, // もしもし
      'n5-0456': 28, // 地図
    };
    for (const [id, n] of Object.entries(at)) expect(cardLesson.get(id), `${id} 在第 ${n} 課`).toBe(n);
  });

  it('卡片的主題寫「第 N 課」的（N4、課程補充牌組），就是單字區塊在的那一課（移課時一起改）', () => {
    const bad: string[] = [];
    let checked = 0;
    for (const it of ALL_CARDS) {
      const m = /^第 (\d+) 課$/.exec(it.topic ?? '');
      if (!m) continue;
      checked++;
      if (cardLesson.get(it.id) !== Number(m[1])) bad.push(`${it.id} ${it.kanji ?? it.kana}：主題是「${it.topic}」，卡片在第 ${cardLesson.get(it.id)} 課`);
    }
    expect(bad).toEqual([]);
    expect(checked).toBeGreaterThan(300);
  });
});
