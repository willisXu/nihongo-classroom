import { describe, expect, it } from 'vitest';
import { DECKS } from '../src/data/vocab';
import { COURSE_LESSONS, courseLessonById } from '../src/data/lessons/meta';
import type { LessonProgress } from '../src/state';
import { jaPlain, jaReading, parseJa } from '../src/lib/ja';
import { conjugate } from '../src/lib/verbs';
import {
  DRILL_FORMS, FAKE_ICHIDAN_NOTE, FORM_LESSON, RULE_SHEET, ROUND_SIZE, buildRound, canDrill, checkTyped, courseReach, defaultForms, drillVerb,
  formOf, formsFor, formVerbs, learnedForms, makeQuestion, mistakesFor, parseForms, retryRound, ruleOf, verbDeckIds, verbPool, whyWrong, withRuby,
  type DrillForm, type DrillVerb, type Mistake, type Question,
} from '../src/lib/verbDrill';

const ITEMS = DECKS.flatMap((d) => d.items);

/** 完成第 1 課到第 n 課 */
const upTo = (n: number): LessonProgress => {
  const done: Record<string, number> = {};
  for (let i = 1; i <= n; i++) done[i] = i;
  return { done, hw: {} };
};
const ALL_DONE = upTo(56);

/** 固定的亂數（測試每次結果一樣） */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const POOL = verbPool(ITEMS, ALL_DONE);
const find = (written: string, kana?: string): DrillVerb => {
  const v = POOL.all.find((x) => x.written === written && (!kana || x.kana === kana));
  if (!v) throw new Error(`找不到動詞 ${written}`);
  return v;
};
const wrongKana = (w: string, form: DrillForm, kana?: string) => mistakesFor(find(w, kana), form).map((m) => m.written);

/** Inline 裡的日文標記都要拆得開（{{ }} 裡用《》標讀音） */
function inlineOk(text: string): boolean {
  for (const m of text.matchAll(/\{\{([^}]+)\}\}/g)) parseJa(m[1]);
  return !/\{\{|\}\}/.test(text.replace(/\{\{[^}]+\}\}/g, ''));
}

describe('動詞變化練習：每一種形是第幾課教的', () => {
  it('照課程摘要的文法清單找到教的那一課', () => {
    expect(FORM_LESSON).toEqual({
      masu: 25, te: 25, nai: 29, dict: 30, ta: 31, potential: 36, volitional: 38, passive: 40, ba: 43, imperative: 49, prohibitive: 49, causative: 54,
    });
    // 那一課真的教這個（文法清單裡有）：第 25 課教動詞的三類和て形、第 30 課教辭書形…
    expect(courseLessonById(25)!.grammar).toEqual(expect.arrayContaining(['動詞のグループ', 'て形']));
    expect(courseLessonById(49)!.grammar).toContain('命令形・禁止形');
    // 選擇鈕照教的順序排
    const lessons = DRILL_FORMS.map((f) => FORM_LESSON[f]);
    expect([...lessons].sort((a, b) => a - b)).toEqual(lessons);
  });

  it('網址參數 form：可以列好幾個、不認得的忽略、照課程順序', () => {
    expect(parseForms('te')).toEqual(['te']);
    expect(parseForms('te,ta')).toEqual(['te', 'ta']);
    expect(parseForms('ta,te')).toEqual(['te', 'ta']);
    expect(parseForms(' TE , nai ,te')).toEqual(['te', 'nai']);
    expect(parseForms('te,xyz,dict')).toEqual(['te', 'dict']);
    expect(parseForms('xyz')).toEqual([]);
    expect(parseForms('')).toEqual([]);
    expect(parseForms(null)).toEqual([]);
    expect(parseForms(DRILL_FORMS.join(','))).toEqual(DRILL_FORMS);
  });

  it('照進度預選：上到的課教過的形；一種都還沒教時先練第 25 課的', () => {
    expect(courseReach({ done: {}, hw: {} })).toBe(0);
    // 五十音學完、還沒開始上第 9 課：正在上第 9 課
    expect(courseReach(upTo(8))).toBe(9);
    expect(learnedForms(upTo(20))).toEqual([]);
    expect(defaultForms(upTo(20))).toEqual(['masu', 'te']);
    // 剛上完第 25 課（正在上第 26 課）
    expect(defaultForms(upTo(25))).toEqual(['masu', 'te']);
    // 正在上的那一課教的形也算（上完第 28 課 → 正在上第 29 課的ない形）
    expect(learnedForms(upTo(28))).toEqual(['masu', 'te', 'nai']);
    expect(defaultForms(upTo(32))).toEqual(['masu', 'te', 'nai', 'dict', 'ta']);
    expect(defaultForms(ALL_DONE)).toEqual(DRILL_FORMS);
    // 不照順序完成：上到最遠的那一課
    expect(learnedForms({ done: { 8: 1, 36: 2 }, hw: {} })).toContain('potential');
  });
});

describe('動詞變化練習：出題範圍照進度', () => {
  it('上到的課教過的動詞；同一個動詞在好幾個牌組只算一個', () => {
    const p = verbPool(ITEMS, upTo(25));
    const taught = new Set(COURSE_LESSONS.filter((l) => l.id <= 26).flatMap((l) => l.words));
    expect(p.learned.length).toBeGreaterThan(50);
    expect(p.learned.every((v) => taught.has(v.id))).toBe(true);
    // 第 27 課以後才教的動詞不會出
    expect(p.learned.some((v) => v.written === '吸う')).toBe(false);
    expect(p.learned.some((v) => v.written === '待つ')).toBe(true);
    // 不重複
    expect(new Set(p.learned.map((v) => `${v.written}|${v.kana}`)).size).toBe(p.learned.length);
    // 全部學完：N4 的動詞也出
    expect(POOL.learned.some((v) => v.written === '届ける')).toBe(true);
  });

  it('上到的課還沒有動詞時用 N5 牌組的常用動詞', () => {
    const p = verbPool(ITEMS, upTo(10));
    expect(p.learned).toEqual([]);
    const te = formVerbs(p, 'te');
    expect(te.common).toBe(true);
    expect(te.verbs.length).toBeGreaterThan(40);
    expect(te.verbs.every((v) => v.id.startsWith('n5-'))).toBe(true);
    const round = buildRound(['te'], p, seeded(1));
    expect(round).toHaveLength(ROUND_SIZE);
    expect(round.every((q) => q.verb.id.startsWith('n5-'))).toBe(true);
    // 有教過的動詞就只出教過的
    const p13 = verbPool(ITEMS, upTo(13));
    expect(formVerbs(p13, 'te').common).toBe(false);
    expect(buildRound(['te'], p13, seeded(2)).every((q) => p13.learned.some((v) => v.id === q.verb.id))).toBe(true);
  });

  it('只下載用得到的牌組', () => {
    expect(verbDeckIds({ done: {}, hw: {} })).toEqual(['n5']);
    expect(verbDeckIds(upTo(25))).not.toContain('n4');
    expect(verbDeckIds(ALL_DONE)).toContain('n4');
    expect(verbDeckIds(ALL_DONE)).not.toContain('n4plus');
    // 載入的牌組裡有全部要出的動詞
    for (const n of [13, 25, 32, 56]) {
      const decks = new Set(verbDeckIds(upTo(n)));
      const items = DECKS.filter((d) => decks.has(d.id)).flatMap((d) => d.items);
      expect(verbPool(items, upTo(n)).learned.length, `第 ${n} 課`).toBe(verbPool(ITEMS, upTo(n)).learned.length);
    }
  });

  it('意思上不自然、敬語的形不出', () => {
    expect(formsFor(find('ある'))).toEqual(['masu', 'te', 'nai', 'dict', 'ta', 'ba']);
    expect(canDrill(find('ある'), 'potential')).toBe(false);
    expect(canDrill(find('分かる'), 'volitional')).toBe(false);
    // 同一個寫法、不同念法：開く（あく，門開了）只練 ば形；開く（ひらく，舉辦）都練
    expect(canDrill(find('開く', 'あく'), 'potential')).toBe(false);
    expect(canDrill(find('開く', 'ひらく'), 'potential')).toBe(true);
    expect(canDrill(find('いらっしゃる'), 'masu')).toBe(true);
    expect(canDrill(find('いらっしゃる'), 'imperative')).toBe(false);
    expect(canDrill(find('申す'), 'te')).toBe(false);
    // 見せる 本身是一個動詞：見る 不練使役形（不放 見せる 當錯的選項）
    expect(wrongKana('見る', 'causative')).not.toContain('見せる');
  });
});

describe('動詞變化練習：選項', () => {
  it('每一題 4 個選項、不重複、只有一個對（全部牌組的動詞、每一種形）', () => {
    const rand = seeded(7);
    const skipped: string[] = [];
    let n = 0;
    for (const v of POOL.all) {
      for (const f of DRILL_FORMS) {
        if (!canDrill(v, f)) continue;
        const q = makeQuestion(v, f, rand, POOL.all);
        if (!q) {
          skipped.push(`${v.written}:${f}`);
          continue;
        }
        n++;
        const where = `${v.written}（${v.kana}）${f}`;
        expect(q.choices, where).toHaveLength(4);
        expect(new Set(q.choices.map((c) => c.written)).size, where).toBe(4);
        expect(new Set(q.choices.map((c) => c.kana)).size, where).toBe(4);
        const ok = q.choices.filter((c) => c.ok);
        expect(ok, where).toHaveLength(1);
        expect(ok[0].kana, where).toBe(formOf(v, f).kana);
        // 正確答案的寫法：来る 寫假名，其他照 conjugate
        expect(ok[0].written, where).toBe(v.kana === 'くる' ? formOf(v, f).kana : f === 'dict' ? v.written : conjugate(v.written, v.group, f));
        // 少了 ら 的可能形（口語也這樣說）不當錯的選項
        if (f === 'potential') expect(q.choices.some((c) => !c.ok && c.kana === ok[0].kana.replace(/られる$/, 'れる')), where).toBe(false);
      }
    }
    expect(n).toBeGreaterThan(1500);
    // 湊不出 3 個錯的選項的很少（降《お》ります 的辭書形：降る 是別的動詞的答案）
    expect(skipped.length, skipped.join(' ')).toBeLessThan(5);
  });

  it('錯的選項是學習者真的會犯的錯', () => {
    // て形：ます形去掉ます加て、く・ぐ 搞混、口訣記混
    expect(wrongKana('書く', 'te')).toEqual(expect.arrayContaining(['書きて', '書いで', '書って']));
    expect(wrongKana('泳ぐ', 'te')).toEqual(expect.arrayContaining(['泳ぎて', '泳いて']));
    expect(wrongKana('飲む', 'te')).toEqual(expect.arrayContaining(['飲みて', '飲って']));
    expect(wrongKana('話す', 'te')).toEqual(expect.arrayContaining(['話って']));
    // 行く 照一般規則
    expect(wrongKana('行く', 'te')[0]).toBe('行いて');
    expect(wrongKana('行く', 'ta')).toContain('行いた');
    // 第一類、第二類搞混；假二類
    expect(wrongKana('食べる', 'te')[0]).toBe('食べって');
    expect(wrongKana('寝る', 'nai')).toContain('寝らない');
    expect(wrongKana('帰る', 'te')).toContain('帰て');
    expect(wrongKana('帰る', 'nai')).toContain('帰ない');
    expect(wrongKana('帰る', 'masu')).toContain('帰ます');
    expect(wrongKana('起きる', 'te')).toContain('起いて');
    expect(wrongKana('起きる', 'dict')).toContain('起く');
    expect(wrongKana('いる', 'nai', 'いる')).toContain('いらない');
    // する・来る
    expect(wrongKana('する', 'te')).toEqual(expect.arrayContaining(['すて', 'すって']));
    expect(wrongKana('勉強する', 'nai')).toEqual(expect.arrayContaining(['勉強すない', '勉強さない']));
    expect(wrongKana('来る', 'te')).toEqual(expect.arrayContaining(['くて', 'くって']));
    expect(wrongKana('来る', 'nai')).toEqual(expect.arrayContaining(['きない', 'くない']));
    // ない形：ある、う → わ
    expect(wrongKana('ある', 'nai')[0]).toBe('あらない');
    expect(wrongKana('買う', 'nai')[0]).toBe('買あない');
    // N4 的形
    expect(wrongKana('書く', 'potential')).toContain('書けられる');
    expect(wrongKana('書く', 'passive')).toContain('書かられる');
    expect(wrongKana('書く', 'causative')).toContain('書かさせる');
    expect(wrongKana('買う', 'causative')[0]).toBe('買あせる');
    expect(wrongKana('書く', 'volitional')).toEqual(expect.arrayContaining(['書きよう', '書こよう']));
    expect(wrongKana('する', 'volitional')).toContain('しょう');
    expect(wrongKana('書く', 'imperative')).toContain('書けろ');
    expect(wrongKana('くれる', 'imperative')[0]).toBe('くれろ');
    expect(wrongKana('書く', 'ba')).toEqual(expect.arrayContaining(['書ければ', '書くば']));
    expect(wrongKana('書く', 'prohibitive')).toContain('書かないな');
    expect(wrongKana('いらっしゃる', 'masu')[0]).toBe('いらっしゃります');
  });

  it('来る 的選項寫假名（漢字一樣、念法不同）；題目標讀音', () => {
    const q = makeQuestion(find('来る'), 'nai', seeded(3), POOL.all)!;
    expect(q.choices.every((c) => c.written === c.kana)).toBe(true);
    expect(q.answer.ja).toBe('来《こ》ない');
    expect(q.prompt).toBe('来《く》る');
    const dict = makeQuestion(find('来る'), 'dict', seeded(3), POOL.all)!;
    expect(dict.prompt).toBe('来《き》ます');
    expect(dict.choices.find((c) => c.ok)!.written).toBe('くる');
  });

  it('同樣寫法的別的動詞，它的答案不當錯的選項（降《お》ります 的辭書形不放 降る）', () => {
    for (let s = 0; s < 20; s++) {
      const q = makeQuestion(find('降りる'), 'dict', seeded(s), POOL.all);
      if (q) expect(q.choices.map((c) => c.written)).not.toContain('降る');
    }
  });

  it('標讀音：漢字一段一段對上念法', () => {
    expect(withRuby('書いて', 'かいて')).toBe('書《か》いて');
    expect(withRuby('乗り換える', 'のりかえる')).toBe('乗《の》り換《か》える');
    expect(withRuby('ご覧になる', 'ごらんになる')).toBe('ご覧《らん》になる');
    expect(withRuby('気をつける', 'きをつける')).toBe('気《き》をつける');
    expect(withRuby('来ない', 'こない')).toBe('来《こ》ない');
    expect(withRuby('勉強する', 'べんきょうする')).toBe('勉強《べんきょう》する');
    expect(withRuby('コピーする', 'コピーする')).toBe('コピーする');
    // 每一個動詞的每一種形都拆得開，念法和寫法對得上
    for (const v of POOL.all) {
      for (const f of DRILL_FORMS) {
        let form: { written: string; kana: string };
        try {
          form = formOf(v, f);
        } catch {
          continue;
        }
        const ja = withRuby(form.written, form.kana);
        expect(jaPlain(ja), `${v.written} ${f}`).toBe(form.written);
        expect(jaReading(ja), `${v.written} ${f}`).toBe(form.kana);
      }
    }
  });

  it('從寫法變出來的念法和直接從假名變的一樣（只有 くれる／暮れる 的命令形分得出來）', () => {
    for (const it of ITEMS) {
      const v = drillVerb(it);
      if (!v) continue;
      for (const f of DRILL_FORMS) {
        if (f === 'dict') continue;
        let byKana: string;
        try {
          byKana = conjugate(v.kana, v.group, f);
        } catch {
          continue;
        }
        if (v.written === '暮れる' && f === 'imperative') {
          expect(formOf(v, f).kana).toBe('くれろ');
          continue;
        }
        expect(formOf(v, f).kana, `${v.written} ${f}`).toBe(byKana);
      }
    }
  });
});

describe('動詞變化練習：一輪的題目', () => {
  it('一輪 10 題；選的形輪流出；動詞不重複，各種規則都出到', () => {
    const r = buildRound(['te'], POOL, seeded(11));
    expect(r).toHaveLength(ROUND_SIZE);
    expect(new Set(r.map((q) => q.verb.id)).size).toBe(ROUND_SIZE);
    // て形的規則：う・つ・る、む・ぶ・ぬ、く、ぐ、す、假二類、第二類、第三類……至少出到 6 種
    const groups = new Set(r.map((q) => (q.verb.group === 1 ? (/[いきしちにひみりぎじぢびぴえけせてねへめれげぜでべぺ]る$/.test(q.verb.kana) ? 'fake' : q.verb.kana.slice(-1).replace(/[つる]/, 'う').replace(/[ぶぬ]/, 'む')) : `g${q.verb.group}`)));
    expect(groups.size).toBeGreaterThanOrEqual(6);
    const two = buildRound(['te', 'ta'], POOL, seeded(12));
    expect(two.filter((q) => q.form === 'te')).toHaveLength(5);
    expect(two.filter((q) => q.form === 'ta')).toHaveLength(5);
    const twelve = buildRound(DRILL_FORMS, POOL, seeded(13));
    expect(new Set(twelve.map((q) => q.form)).size).toBe(ROUND_SIZE);
    // 剛上完第 25 課：只出上到第 26 課教過的動詞
    const p25 = verbPool(ITEMS, upTo(25));
    for (let s = 0; s < 10; s++) for (const q of buildRound(['masu', 'te'], p25, seeded(s))) expect(p25.learned.some((v) => v.id === q.verb.id)).toBe(true);
    // 不會連續兩題同一個動詞
    for (let s = 0; s < 20; s++) {
      const qs = buildRound(['te', 'ta', 'nai'], verbPool(ITEMS, upTo(13)), seeded(s));
      for (let i = 1; i < qs.length; i++) expect(qs[i].verb.id === qs[i - 1].verb.id && qs[i].form === qs[i - 1].form).toBe(false);
    }
  });

  it('只練答錯的：同樣的動詞和形，選項重新打亂', () => {
    const r = buildRound(['te', 'nai'], POOL, seeded(21));
    const wrong = [r[1], r[4], r[7]];
    const again = retryRound(wrong, POOL, seeded(22));
    expect(again.map((q) => `${q.verb.id}:${q.form}`).sort()).toEqual(wrong.map((q) => `${q.verb.id}:${q.form}`).sort());
    for (const q of again) expect(q.choices.filter((c) => c.ok)).toHaveLength(1);
  });
});

describe('動詞變化練習：自己打字', () => {
  const te = makeQuestion(find('書く'), 'te', seeded(1), POOL.all)!;
  it('平假名、漢字寫法、片假名都算對；空白和句號不影響', () => {
    for (const s of ['かいて', '書いて', 'カイテ', ' かいて。', 'かいて！', 'ｶｲﾃ']) expect(checkTyped(te, s).status, s).toBe('right');
    const kuru = makeQuestion(find('来る'), 'te', seeded(1), POOL.all)!;
    expect(checkTyped(kuru, 'きて').status).toBe('right');
    expect(checkTyped(kuru, '来て').status).toBe('right');
    expect(checkTyped(kuru, 'くて')).toMatchObject({ status: 'wrong' });
  });

  it('沒打字、打英文字母不算答錯', () => {
    expect(checkTyped(te, '')).toEqual({ status: 'invalid', reason: 'empty' });
    expect(checkTyped(te, '  ')).toEqual({ status: 'invalid', reason: 'empty' });
    expect(checkTyped(te, 'kaite')).toEqual({ status: 'invalid', reason: 'latin' });
  });

  it('答錯時說得出錯在哪裡：常見的錯、寫成別的形、少了 ら', () => {
    expect(checkTyped(te, '書きて')).toEqual({ status: 'wrong', kind: 'masuStem' });
    expect(checkTyped(te, 'かいた')).toEqual({ status: 'wrong', other: ['ta'] });
    expect(checkTyped(te, 'かく')).toEqual({ status: 'wrong', other: ['dict'] });
    expect(checkTyped(te, 'かかれて')).toEqual({ status: 'wrong' });
    const pot = makeQuestion(find('食べる'), 'potential', seeded(1), POOL.all)!;
    expect(checkTyped(pot, 'たべられる').status).toBe('right');
    expect(checkTyped(pot, '食べれる')).toEqual({ status: 'wrong', kind: 'raNuki' });
    const dict = makeQuestion(find('書く'), 'dict', seeded(1), POOL.all)!;
    expect(checkTyped(dict, 'かきます')).toEqual({ status: 'wrong', other: ['masu'] });
  });
});

describe('動詞變化練習：說明', () => {
  it('規則：例如「く → いて（例外：行く → 行って）」，標記都拆得開', () => {
    expect(ruleOf(find('書く'), 'te')).toBe('第一類：{{く}} → {{いて}}（例外：{{行《い》く}} → {{行《い》って}}）。');
    expect(ruleOf(find('行く'), 'te')).toContain('{{行《い》って}}');
    expect(ruleOf(find('帰る'), 'te')).toContain('假二類');
    expect(ruleOf(find('ある'), 'nai')).toContain('{{ない}}');
    expect(ruleOf(find('来る'), 'nai')).toContain('{{来《こ》ない}}');
    expect(ruleOf(find('くれる'), 'imperative')).toContain('{{くれ}}');
    const kinds: Mistake[] = ['asG1', 'asG2', 'masuStem', 'dictPlus', 'dropEnd', 'iku', 'uToA', 'aru', 'honor', 'kureru', 'double', 'saIre', 'rareru', 'mixSuru', 'yoo', 'spell', 'shou', 'naiNa', 'impNa', 'stemOnly', 'dropSa', 'raNuki', 'other'];
    const rand = seeded(5);
    for (const v of POOL.all) {
      for (const f of DRILL_FORMS) {
        if (!canDrill(v, f)) continue;
        expect(inlineOk(ruleOf(v, f)), `${v.written} ${f}`).toBe(true);
        const q = makeQuestion(v, f, rand) as Question;
        for (const k of kinds) {
          const why = whyWrong(q, k);
          if (why) expect(inlineOk(why), `${v.written} ${f} ${k}`).toBe(true);
        }
      }
    }
  });

  it('規則速查的例子都變得對', () => {
    const lookup = (dict: string) => POOL.all.find((v) => v.written === dict) ?? POOL.all.find((v) => v.kana === dict);
    let checked = 0;
    for (const f of DRILL_FORMS) {
      for (const [, text] of RULE_SHEET[f]) {
        expect(inlineOk(text)).toBe(true);
        for (const m of text.matchAll(/\{\{([^}]+)\}\} → \{\{([^}]+)\}\}/g)) {
          // 「書きます → 書く」：左邊是ます形的是辭書形題
          const [from, to] = [m[1], m[2]];
          const dictForm = f === 'dict' ? to : from;
          const v = lookup(jaPlain(dictForm));
          if (!v) continue; // 「く → いて」這種只寫語尾的
          const want = f === 'dict' ? formOf(v, 'masu') : formOf(v, f);
          const got = f === 'dict' ? from : to;
          expect([jaPlain(got), jaReading(got)], `${f}：${m[0]}`).toEqual([want.written, want.kana]);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(30);
    expect(inlineOk(FAKE_ICHIDAN_NOTE)).toBe(true);
  });
});
