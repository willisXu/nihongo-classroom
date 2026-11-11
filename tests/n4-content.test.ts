/**
 * N4 課程（第 33–56 課）、單元小測驗和 N4 模擬考的內容檢查（第五次審查的修正）：
 * 每個常考的文法點至少練兩題、小測驗和模擬考不考同一個詞、模擬考的選項個數像正式考試、
 * 念出來的文字不念括號和填空的編號，以及幾處會話、說明的寫法。
 */
import { describe, expect, it } from 'vitest';
import { COURSE_LESSON_DATA } from './lessonData';
import { mock } from '../src/data/mock/n4';
import type { CourseLesson, DrillItem, LessonBlock } from '../src/data/types';
import { jaPlain, jaSpeech } from '../src/lib/ja';
import { orderCorrect, fillBlank } from '../src/components/Drill';

const lessonById = (id: number): CourseLesson => {
  const l = COURSE_LESSON_DATA.find((x) => x.id === id);
  if (!l) throw new Error(`沒有第 ${id} 課`);
  return l;
};
const blocksOf = (l: CourseLesson): LessonBlock[] => l.sections.flatMap((s) => s.blocks);
/** 課後練習（不含單元小測驗） */
const practiceOf = (l: CourseLesson): DrillItem[] =>
  l.sections.filter((s) => s.id === 'practice').flatMap((s) => s.blocks.flatMap((b) => (b.type === 'drill' ? b.items : [])));

/** 一題的「正確答案」那一句（選擇題把答案填進去；排列題照答案的順序；聽力念的句子） */
function answerText(d: DrillItem): string {
  switch (d.kind) {
    case 'choice':
      return jaPlain(d.ja && /＿＿/.test(d.ja) ? fillBlank(d.ja, d.options[d.answer]) : `${d.ja ?? ''}${d.options[d.answer]}`);
    case 'order':
      return jaPlain(d.tiles.join(''));
    case 'listen':
      return jaPlain(d.ja);
    case 'talk':
      return d.lines.map((l) => jaPlain(l.ja)).join('');
  }
}

describe('N4 常考的文法點，在教的那一課至少練兩題（第五次審查 C）', () => {
  const POINTS: [number, string, RegExp][] = [
    [52, '〜らしい', /らしい/],
    [41, '〜かどうか', /かどうか/],
    [44, '〜すぎる', /すぎ/],
    [46, '〜だけじゃなくて〜も', /だけじゃなくて/],
    [46, '疑問詞＋〜ても', /(?:いつ|どこ|何|だれ|何回)[^。、]*?(?:て|で)も/],
    [48, '〜のに（用途）', /[うくすつぬぶむるぐ]のに[^。]*?(?:便利|使|かか|必要)/],
    [54, '〜させてください', /せてください/],
    [55, 'お〜になる', /お[^、。]{1,4}になり/],
  ];
  for (const [id, name, re] of POINTS) {
    it(`第 ${id} 課 ${name}`, () => {
      const hits = practiceOf(lessonById(id)).filter((d) => re.test(answerText(d)));
      expect(hits.length).toBeGreaterThanOrEqual(2);
    });
  }
});

/** 單元小測驗、模擬考的文字・語彙題要考的詞：⟦⟧ 裡的詞（選項有⟦⟧時用正確的選項），沒有就是填空的正確選項 */
function vocabTarget(d: DrillItem): string | null {
  if (d.kind !== 'choice') return null;
  const answer = d.options[d.answer];
  const under = (t: string) => /⟦([^⟧]+)⟧/.exec(t)?.[1];
  return jaPlain(under(answer) ?? (d.ja ? under(d.ja) : undefined) ?? answer);
}

describe('單元小測驗和 N4 模擬考', () => {
  it('文字・語彙：小測驗和模擬考不考同一個詞（做完小測驗接著做模擬考，分數才量得出程度）', () => {
    const mockTargets = new Set(
      mock.sections.find((s) => s.id === 'vocab')!.parts.flatMap((p) => p.items.flatMap((d) => vocabTarget(d) ?? [])),
    );
    const bad: string[] = [];
    for (const l of COURSE_LESSON_DATA) {
      for (const s of l.sections) {
        if (s.id !== 'unit-quiz') continue;
        for (const b of s.blocks) {
          if (b.type !== 'drill' || b.title !== '文字・語彙') continue;
          for (const d of b.items) {
            const t = vocabTarget(d);
            if (t && mockTargets.has(t)) bad.push(`第 ${l.id} 課的小測驗和模擬考都考「${t}」`);
          }
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it('模擬考：文字・語彙、文法、讀解的選擇題都是 4 個選項（和正式考試一樣）', () => {
    const bad: string[] = [];
    for (const s of mock.sections) {
      if (s.id === 'listening') continue;
      for (const p of s.parts) for (const d of p.items) if (d.kind === 'choice' && d.options.length !== 4) bad.push(`${p.title}：${d.options.map(jaPlain).join('／')}`);
    }
    expect(bad).toEqual([]);
  });

  it('模擬考問題 1：錯誤的選項是念法接近的音，不是把字拆開念', () => {
    const kanji = mock.sections[0].parts.find((p) => p.id === 'kanji')!;
    for (const d of kanji.items) if (d.kind === 'choice') expect(d.options).not.toContain('あにおとうと');
  });
});

describe('念出來的文字', () => {
  it('模擬考的作文：填空的（１）（２）（３）不念成數字，換成停頓（其他照課文的念法規則）', () => {
    const lines = mock.sections.flatMap((s) => s.parts.flatMap((p) => p.reading?.lines ?? [])).filter((l) => /（[０-９]）/.test(l.ja));
    expect(lines.length).toBe(3);
    for (const l of lines) {
      expect(l.say, l.ja).toBeDefined();
      expect(l.say).not.toMatch(/（[０-９0-9]）/);
      expect(l.say).toBe(jaSpeech(l.ja).replace(/（[０-９]）/, '、'));
    }
  });

  it('N4 的說明文字裡，括號只放一個助詞的句型（〜が（は）〜）要指定念法，不然兩個助詞連著念', () => {
    const bad: string[] = [];
    const texts = COURSE_LESSON_DATA.filter((l) => l.level === 'n4').flatMap((l) => JSON.stringify(l).match(/\[\[[^\]]+\]\]/g) ?? []);
    for (const t of texts) if (/（[はがをにもへで]）/.test(t) && !t.includes('|')) bad.push(t);
    expect(bad).toEqual([]);
  });
});

describe('第五次審查修正的會話、說明', () => {
  const dialogLines = (id: number) => blocksOf(lessonById(id)).flatMap((b) => (b.type === 'dialog' ? b.lines : []));

  it('排列題：「先說內容、再說誰講的」的語序也算對（第 38、49 課）', () => {
    const find = (id: number, zh: string) => {
      const d = practiceOf(lessonById(id)).find((x) => x.kind === 'order' && x.zh === zh);
      if (d?.kind !== 'order') throw new Error(zh);
      return d;
    };
    const check = (id: number, zh: string, order: string[]) => {
      const d = find(id, zh);
      const picked = order.map((t) => d.tiles.indexOf(t));
      expect(picked.includes(-1), order.join('／')).toBe(false);
      expect(orderCorrect(d.tiles, picked, d.also), order.join('／')).toBe(true);
    };
    check(38, '田中先生說他明天要去大阪。', ['明日《あした》', '大阪《おおさか》へ行《い》くと', '田中《たなか》さんは', '言《い》っていました。']);
    check(49, '醫生叫我每天走路三十分鐘。', ['毎日《まいにち》', '｜30分《さんじゅっぷん》', '歩《ある》くように', '医者《いしゃ》に', '言《い》われました。']);
  });

  it('「もし」不和「〜とき」一起用（課程教的是 もし＋〜たら・〜ば・〜なら）', () => {
    const bad: string[] = [];
    for (const l of COURSE_LESSON_DATA) {
      for (const b of blocksOf(l)) {
        if (b.type !== 'dialog' && b.type !== 'reading') continue;
        for (const ln of b.lines) if (/(?<![かおも])もし(?![もろれ])[^。？！]*とき/.test(jaPlain(ln.ja))) bad.push(`第 ${l.id} 課：${jaPlain(ln.ja)}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('第 39 課：站務員不確認客人沒說過的班次', () => {
    expect(dialogLines(39).some((l) => /発の特急ですね/.test(jaPlain(l.ja)))).toBe(false);
  });

  it('第 49 課：公司的防災演練檢討，中村先生說「私」（第 34 課：工作上男生女生都說「私」）', () => {
    const work = blocksOf(lessonById(49)).find((b) => b.type === 'dialog');
    if (work?.type !== 'dialog') throw new Error('第 49 課沒有會話');
    for (const l of work.lines) if (/中村/.test(l.who)) expect(jaPlain(l.ja)).not.toContain('僕');
  });

  it('第 48 課：會話說總務部的 Email 寫了「最後回去的人關燈和冷氣」，Email 真的有寫', () => {
    const email = blocksOf(lessonById(48)).find((b) => b.type === 'reading');
    if (email?.type !== 'reading') throw new Error('第 48 課沒有閱讀');
    expect(email.lines.some((l) => /最後に帰る人が消して/.test(jaPlain(l.ja)))).toBe(true);
  });

  it('第 48 課：小知識不寫查不到出處的「定時至少 3～4 個小時」', () => {
    expect(JSON.stringify(lessonById(48))).not.toMatch(/3～4 個小時/);
  });

  it('第 56 課：商務 Email 用「ご質問への回答」（「答え」像考試的答案）', () => {
    const email = blocksOf(lessonById(56)).find((b) => b.type === 'reading');
    if (email?.type !== 'reading') throw new Error('第 56 課沒有閱讀');
    const text = email.lines.map((l) => jaPlain(l.ja)).join('');
    expect(text).toContain('ご質問への回答');
    expect(text).not.toContain('ご質問の答え');
  });

  it('第 38 課：「です 不放在 と 前面」補上照原話引用（加「」）的例外', () => {
    const q = practiceOf(lessonById(38)).find((d) => d.kind === 'choice' && d.ja?.includes('休《やす》み＿＿と言《い》っていました'));
    expect(q?.why).toMatch(/照原話引用/);
    const callout = JSON.stringify(blocksOf(lessonById(38)).filter((b) => b.type === 'callout'));
    expect(callout).toMatch(/照原話引用時加「」/);
  });

  it('第 42 課：台灣公司辦普渡不是「有時候」', () => {
    expect(dialogLines(42).some((l) => /会社の人がみんなでやることがある/.test(jaPlain(l.ja)))).toBe(false);
  });

  it('第 34 課：「っていう」不說成第 38 課教的（第 38 課教的是常體的「って」）', () => {
    expect(JSON.stringify(lessonById(34))).toMatch(/\{\{って\}\} 是常體裡代替 \[\[と\]\] 的說法/);
  });

  it('第 47 課小測驗：拜託前輩改 Email 的題目，說明裡提到更客氣的「〜ていただけませんか」', () => {
    const quiz = lessonById(47).sections.find((s) => s.id === 'unit-quiz')!;
    const q = quiz.blocks.flatMap((b) => (b.type === 'drill' ? b.items : [])).find((d) => d.kind === 'choice' && d.ja?.includes('先輩《せんぱい》、このメール'));
    expect(q?.why).toMatch(/直《なお》していただけませんか/);
  });

  it('第 43 課小測驗：寫法題用到第 54 課才教的「家」，說明裡講清楚這一題看哪個字', () => {
    const quiz = lessonById(43).sections.find((s) => s.id === 'unit-quiz')!;
    const q = quiz.blocks.flatMap((b) => (b.type === 'drill' ? b.items : [])).find((d) => d.kind === 'choice' && d.ja?.includes('⟦かぞく⟧'));
    expect(q?.why).toMatch(/第 54 課才學/);
  });
});
