/**
 * 五十音、N5 課程（第 1–32 課）的內容檢查：單元小測驗、作業的參考答案和自我檢查、動詞變化練習的連結，
 * 以及第五次審查修正過的地方（改回去或漏改時會提醒）。
 */
import { describe, expect, it } from 'vitest';
import { COURSE_LESSON_DATA, KANA_LESSON_DATA, LESSONS } from './lessonData';
import { courseLessonById } from '../src/data/lessons/meta';
import type { CourseLesson, DrillItem, HomeworkItem, Lesson, LessonBlock } from '../src/data/types';
import { jaSpeech } from '../src/lib/ja';
import { homeworkText } from '../src/lib/homework';

const lesson = (id: number) => LESSONS.find((l) => l.id === id)!;
const course = (id: number) => COURSE_LESSON_DATA.find((l) => l.id === id)!;
const N5 = COURSE_LESSON_DATA.filter((l) => l.level === 'n5');

/** 一個物件裡所有的字串 */
function strings(o: unknown, out: string[] = []): string[] {
  if (typeof o === 'string') out.push(o);
  else if (Array.isArray(o)) for (const v of o) strings(v, out);
  else if (o && typeof o === 'object') for (const v of Object.values(o)) strings(v, out);
  return out;
}

const textOf = (l: Lesson) => strings(l.sections).join('\n');
const blocks = (l: Lesson) => l.sections.flatMap((s) => s.blocks);

describe('第 1 課三種文字的例句', () => {
  it('念的文字（say）照課文的規則：容易念錯的漢字念讀音（私 念 わたし，不念 わたくし）', () => {
    for (const l of KANA_LESSON_DATA) {
      for (const b of blocks(l)) {
        if (b.type !== 'sentence') continue;
        const ja = b.segments.map((s) => (s.ruby ? `${s.text}《${s.ruby}》` : s.text)).join('');
        expect(b.say, ja).toBe(jaSpeech(ja));
      }
    }
    expect(blocks(lesson(1)).some((b) => b.type === 'sentence' && b.say.startsWith('わたし'))).toBe(true);
  });
});

describe('單元小測驗（N5）', () => {
  const UNIT_END: Record<number, [number, number]> = { 12: [9, 12], 16: [13, 16], 20: [17, 20], 24: [21, 24], 28: [25, 28], 32: [29, 32] };

  it('每個單元的最後一課有一份，其他課沒有', () => {
    for (const l of N5) expect(l.sections.some((s) => s.id === 'unit-quiz'), `第 ${l.id} 課`).toBe(l.id in UNIT_END);
  });

  for (const [id, [from, to]] of Object.entries(UNIT_END).map(([k, v]) => [Number(k), v] as const)) {
    it(`第 ${id} 課：第 ${course(id).unit} 單元小測驗，範圍第 ${from}–${to} 課，文字・語彙、文法、聽力，約 15 題`, () => {
      const l = course(id);
      const s = l.sections.find((x) => x.id === 'unit-quiz')!;
      expect(s.title).toBe(`第 ${l.unit} 單元小測驗`);
      const intro = s.blocks.find((b): b is Extract<LessonBlock, { type: 'p' }> => b.type === 'p')!;
      expect(intro.text).toContain(`範圍是第 ${from}–${to} 課`);
      const drills = s.blocks.filter((b): b is Extract<LessonBlock, { type: 'drill' }> => b.type === 'drill');
      expect(drills.map((d) => d.title)).toEqual(['文字・語彙', '文法', '聽力']);
      const items: DrillItem[] = drills.flatMap((d) => d.items);
      expect(items.length).toBeGreaterThanOrEqual(14);
      expect(items.length).toBeLessThanOrEqual(17);
      // 每一題標出自第幾課，而且在這個單元裡；每一課都考到
      for (const it of items) {
        expect(it.lesson, JSON.stringify(it).slice(0, 80)).toBeDefined();
        expect(it.lesson! >= from && it.lesson! <= to, `標第 ${it.lesson} 課`).toBe(true);
        expect(it.why, '每一題都有說明').toBeTruthy();
      }
      for (let n = from; n <= to; n++) expect(items.some((it) => it.lesson === n), `沒有考第 ${n} 課`).toBe(true);
      // 聽力有對話題，也有選中文意思、選回答的題目
      const listen = drills[2].items;
      expect(listen.some((it) => it.kind === 'talk')).toBe(true);
      expect(listen.some((it) => it.kind === 'listen')).toBe(true);
    });
  }

  it('第 32 課：小測驗在 N5 總複習前面，總複習還在', () => {
    const ids = course(32).sections.map((s) => s.id);
    expect(ids.indexOf('unit-quiz')).toBeGreaterThan(-1);
    expect(ids.indexOf('unit-quiz')).toBeLessThan(ids.indexOf('n5-review'));
  });

  it('考到審查列出、原本沒在句子裡出現過的詞', () => {
    const quizText = (id: number) => strings(course(id).sections.find((s) => s.id === 'unit-quiz')).join('\n');
    const words: Record<number, string[]> = {
      12: ['留学生《りゅうがくせい》', 'こんにちは', '時計《とけい》'],
      16: ['嫌《きら》い', 'まんが'],
      20: ['つまらな', 'ドラッグストア', '百円'],
      24: ['曇《くも》り', '神社《じんじゃ》'],
      28: ['女の子', '男《おとこ》の子《こ》', '交差点《こうさてん》'],
      32: ['お大事《だいじ》に', '覚《おぼ》え', '飲《の》み会《かい》', '忘年会《ぼうねんかい》', 'じゃあね', '曲《きょく》'],
    };
    for (const [id, ws] of Object.entries(words)) for (const w of ws) expect(quizText(Number(id)), `第 ${id} 課的小測驗沒有「${w}」`).toContain(w);
  });
});

describe('作業（N5）', () => {
  const isObj = (h: HomeworkItem): h is Exclude<HomeworkItem, string> => typeof h !== 'string';

  it('寫句子給 AI 家教批改的作業，附 2～3 句參考答案和 2～4 條自我檢查', () => {
    let n = 0;
    for (const l of N5) {
      for (const h of l.homework) {
        if (!homeworkText(h).includes('/tutor?mode=correct')) continue;
        n++;
        expect(isObj(h), `第 ${l.id} 課：${homeworkText(h)}`).toBe(true);
        if (!isObj(h)) continue;
        expect(h.answers?.length ?? 0, `第 ${l.id} 課的參考答案`).toBeGreaterThanOrEqual(2);
        expect(h.answers?.length ?? 0, `第 ${l.id} 課的參考答案`).toBeLessThanOrEqual(3);
        expect(h.check?.length ?? 0, `第 ${l.id} 課的自我檢查`).toBeGreaterThanOrEqual(2);
        expect(h.check?.length ?? 0, `第 ${l.id} 課的自我檢查`).toBeLessThanOrEqual(4);
        // 畫面會自己加方框
        for (const c of h.check ?? []) expect(c.startsWith('□'), c).toBe(false);
        expect(h.text, 'AI 批改是進一步的檢查').toContain('進一步檢查');
      }
    }
    expect(n).toBe(24);
  });

  it('和 AI 家教聊天的作業，說明沒有 AI 家教時怎麼練', () => {
    for (const l of N5) {
      for (const h of l.homework) {
        const t = homeworkText(h);
        if (!/\]\(\/tutor\?scenario=/.test(t)) continue;
        expect(t, `第 ${l.id} 課`).toContain('沒有 AI 家教時');
      }
    }
  });

  it('第 25、29–31 課連到動詞變化練習（て形、ない形、辭書形、た形）', () => {
    const forms = (l: CourseLesson) =>
      l.homework.flatMap((h) => [...homeworkText(h).matchAll(/\]\(\/verbs\?form=([\w,]+)\)/g)].flatMap((m) => m[1].split(',')));
    expect(forms(course(25))).toEqual(['te']);
    expect(forms(course(29))).toEqual(['nai']);
    expect(forms(course(30))).toEqual(['dict']);
    expect(forms(course(31))).toEqual(['te', 'ta']);
    // N5 的課只連 N5 的形（N4 的課連可能形、意向形…，見 tests/n4-homework.test.ts）
    for (const l of COURSE_LESSON_DATA.filter((x) => x.level === 'n5')) for (const f of forms(l)) expect(['te', 'nai', 'ta', 'dict'], `第 ${l.id} 課`).toContain(f);
  });
});

describe('第五次審查修正過的地方', () => {
  it('單字卡分在第一次教、第一次考的課（審查列出的詞）', () => {
    const at: Record<string, number> = {
      'n5-0176': 11, // 兄弟
      'n5-0317': 16, // 英語
      'n5-0314': 16, // 漢字
      'n5-0242': 17, // 卵
      'n5-0141': 22, // 去年
      'n5-0130': 22, // 今週
      'n5-0445': 13, // テレビ
      'n5-0691': 23, // 速い
      'n5-0244': 23, // 果物
      'n5-0253': 22, // りんご
    };
    for (const [id, n] of Object.entries(at)) expect(courseLessonById(n)!.words, `${id} 在第 ${n} 課`).toContain(id);
  });

  it('第 11 課標 55 分鐘', () => {
    expect(courseLessonById(11)!.minutes).toBe(55);
  });

  it('N5 的中文一律用「你」', () => {
    for (const l of LESSONS.filter((x) => x.id <= 32)) expect(strings(l).filter((t) => t.includes('妳')), `第 ${l.id} 課`).toEqual([]);
  });

  it('說明的內容（改回去時會提醒）', () => {
    const has = (id: number, re: RegExp) => expect(textOf(lesson(id)), `第 ${id} 課：${re}`).toMatch(re);
    const hasNot = (id: number, re: RegExp) => expect(textOf(lesson(id)), `第 ${id} 課：${re}`).not.toMatch(re);
    // ひ 是舌面和上顎之間的摩擦音，不是喉音（和 data/kana.ts 的提示一致）
    has(3, /ひ 怎麼念？[^']*舌面和上顎/);
    hasNot(3, /ひ 怎麼念？[^']*喉嚨/);
    // 第 2 課預告「助詞 は 為什麼念 wa」：第 3 課要說原因
    has(3, /為什麼？這是以前的寫法留下來的/);
    // こんばんは 和單字卡一樣是「晚安」
    expect(strings(lesson(5)).filter((t) => t === '晚上好')).toEqual([]);
    // 台語的「八」：文讀 pat、白讀 peh（第 22 課）
    has(11, /文讀 pat/);
    // 味噌湯是 味噌汁，不是 スープ
    has(13, /味噌汁《みそしる》/);
    // 消費稅：寫成不容易過時的說法
    has(18, /2027 年 4 月/);
    hasNot(18, /食品和飲料是 8%/);
    // 第 17 課 ウーロン茶はありますか 和第 21 課 〜がありますか 的差別
    has(21, /第 17 課的 \[\[ウーロン茶《ちゃ》はありますか\]\]/);
    // 中 接在時間後面念 じゅう
    has(21, /一日中《いちにちじゅう》/);
    // 降《ふ》ります（下雨）和第 14 課的 降《お》ります（下車）
    has(23, /電車《でんしゃ》を降《お》ります/);
    // ぜんぜん 接肯定的口語用法
    has(16, /ぜんぜん大丈夫《だいじょうぶ》/);
    // 動詞＋でしょう 用辭書形（第 23 課答應之後會教）
    has(30, /辭書形也可以接第 23 課的 \[\[でしょう\]\]/);
    has(23, /第 30 課學的辭書形/);
  });

  it('第 28 課的 今度 註明第 16 課學過；第 32 課的 けど 有練習題', () => {
    const w = blocks(course(28)).flatMap((b) => (b.type === 'vocab' ? b.items : [])).find((x) => x.ja.startsWith('今度'))!;
    expect(w.note).toMatch(/第 16 課學過/);
    const practice = course(32).sections.find((s) => s.id === 'practice')!;
    const items = practice.blocks.flatMap((b) => (b.type === 'drill' ? b.items : []));
    expect(items.some((d) => d.kind === 'choice' && d.options[d.answer] === 'けど')).toBe(true);
  });
});
