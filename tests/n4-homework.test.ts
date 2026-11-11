/**
 * N4 課程（第 33–56 課）的作業：寫句子的作業附參考答案和自我檢查（沒有 AI 家教也能自己對），
 * AI 家教的會話練習寫出沒有 AI 家教時怎麼練，教動詞變化的課連到動詞變化練習。
 */
import { describe, expect, it } from 'vitest';
import { COURSE_LESSON_DATA } from './lessonData';
import { homeworkAnswers, homeworkText } from '../src/lib/homework';
import { bareKanji, jaPlain, parseJa } from '../src/lib/ja';

const N4 = COURSE_LESSON_DATA.filter((l) => l.level === 'n4');

/** 動詞變化練習（/verbs?form=…）認得的值，可以用逗號列多個 */
const VERB_FORMS = ['masu', 'te', 'ta', 'nai', 'dict', 'potential', 'passive', 'causative', 'volitional', 'imperative', 'ba', 'prohibitive'];

/** 教動詞變化的課 → 作業要連到的練習 */
const VERB_LINKS: Record<number, string[]> = {
  36: ['potential'],
  38: ['volitional'],
  40: ['passive'],
  43: ['ba'],
  49: ['imperative', 'prohibitive'],
  54: ['causative'],
  55: ['passive'],
  56: ['potential', 'volitional', 'passive', 'causative', 'ba', 'imperative', 'prohibitive'],
};

const verbLinks = (t: string) => [...t.matchAll(/\]\((\/verbs[^)]*)\)/g)].map((m) => new URL(m[1], 'https://x.test'));

describe('N4 課程的作業', () => {
  it('N4 有 24 課', () => expect(N4.map((l) => l.id)).toEqual(Array.from({ length: 24 }, (_, i) => 33 + i)));

  for (const lesson of N4) {
    describe(`第 ${lesson.id} 課`, () => {
      it('寫句子、拿去 AI 批改的作業：附 1 段以上的參考答案和 2～4 條自我檢查，AI 批改當成進一步檢查', () => {
        const bad: string[] = [];
        lesson.homework.forEach((h, i) => {
          const text = homeworkText(h);
          if (!text.includes('/tutor?mode=correct')) return;
          if (typeof h === 'string') return bad.push(`作業 ${i + 1} 沒有參考答案和自我檢查：${text}`);
          const answers = homeworkAnswers(h);
          if (answers.length < 1 || answers.length > 5) bad.push(`作業 ${i + 1}：參考答案 ${answers.length} 句`);
          if (!h.check || h.check.length < 2 || h.check.length > 4) bad.push(`作業 ${i + 1}：自我檢查要 2～4 條`);
          if (!/自我檢查/.test(text) || !/進一步檢查/.test(text)) bad.push(`作業 ${i + 1}：說明裡要先自己對照、再請 AI 批改：${text}`);
          for (const c of h.check ?? []) if (/^[□☐]/.test(c)) bad.push(`作業 ${i + 1}：自我檢查不用自己加方框：${c}`);
          for (const a of answers) {
            parseJa(a);
            // 參考答案是完整的日文句子：句尾有標點，漢字都標了讀音
            // Email 的範文最後是署名（公司和名字），不是句號
            const p = jaPlain(a);
            if (!/[。？！…]$/.test(p) && !(/^件名/.test(p) && /。　[^。]+$/.test(p))) bad.push(`作業 ${i + 1} 的參考答案沒有句尾：${a}`);
            if (bareKanji(a).length) bad.push(`作業 ${i + 1} 的參考答案有沒標讀音的字：${a}`);
          }
        });
        expect(bad).toEqual([]);
      });

      it('和 AI 家教會話的作業：寫出沒有 AI 家教時怎麼練', () => {
        for (const h of lesson.homework) {
          const text = homeworkText(h);
          if (text.includes('/tutor?scenario=')) expect(text, text).toMatch(/沒有 AI 家教的話，/);
        }
      });

      it('動詞變化練習的連結：form 的值都認得；教動詞變化的課有連過去', () => {
        const links = lesson.homework.flatMap((h) => verbLinks(homeworkText(h)));
        for (const u of links) {
          const forms = (u.searchParams.get('form') ?? '').split(',');
          expect(forms.every((f) => VERB_FORMS.includes(f)), u.href).toBe(true);
        }
        const want = VERB_LINKS[lesson.id];
        if (!want) return;
        // 連結加在最後面：前面的作業順序不變（勾選的進度照順序記在 nk.lessons）
        const last = homeworkText(lesson.homework[lesson.homework.length - 1]);
        expect(verbLinks(last).map((u) => u.searchParams.get('form')), last).toEqual([want.join(',')]);
      });
    });
  }
});
