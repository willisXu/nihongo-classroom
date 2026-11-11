/**
 * 念法（送進語音合成的字串）：單字卡例句自動套用課文的念法規則、句型卡的〜和開頭的助詞、
 * 課文裡要看前後文的幾條規則（日期後面的（木）、入《はい》れる、日本中《にほんじゅう》）。
 * 這裡沒有真的語音引擎，所以檢查的是交給語音的文字。
 */
import { describe, expect, it } from 'vitest';
import { DECKS } from '../src/data/vocab';
import { mock } from '../src/data/mock/n4';
import { COURSE_LESSON_DATA } from './lessonData';
import { inlineSay, isKanji, jaSpeech, kanaSay, kanaSayDetail, riskyWord, wordSay } from '../src/lib/ja';
import { exampleSpeech, speechText } from '../src/lib/vocab';

const ALL = DECKS.flatMap((d) => d.items);
const card = (id: string) => {
  const it = ALL.find((x) => x.id === id);
  if (!it) throw new Error(`沒有 ${id}`);
  return it;
};

/** 一句話裡連在一起的漢字（數字、英文）：kanaSay 換剩下的部分 */
const RUNS = /[^ぁ-ゖァ-ヺーゝゞヽヾ、。，．！？!?「」『』（）()…―・\s]+/gu;

describe('單字卡例句：和課文用同一套念法規則', () => {
  it('每一句都對得出容易念錯的詞的讀音（對不出來的要在資料裡加 ex.say）', () => {
    const bad: string[] = [];
    for (const it of ALL) {
      if (!it.ex || it.ex.say) continue;
      const { unresolved } = kanaSayDetail(it.ex.ja, it.ex.kana);
      if (unresolved.length) bad.push(`${it.id}「${it.ex.ja}」：${unresolved.join('、')} 對不出讀音，要加 ex.say`);
    }
    expect(bad).toEqual([]);
  });

  it('念出來的句子裡不再有容易念錯的詞；換上去的假名都照順序出現在讀音裡', () => {
    let changed = 0;
    for (const it of ALL) {
      if (!it.ex || it.ex.say) continue;
      const say = exampleSpeech(it.ex);
      if (say !== it.ex.ja) changed++;
      for (const run of say.match(RUNS) ?? []) expect(riskyWord(run), `${it.id}「${say}」的 ${run}`).toBe(false);
      // 漢字的部分拿掉以後，剩下的假名依序都在讀音裡（只換了詞，沒有多念、少念）。
      // 標點不比：「あと2、3年」的讀音寫成「あとにさんねん」
      const noPunct = (t: string) => t.replace(/[、。，．！？!?「」『』（）()…―・\s]/gu, '');
      const kana = noPunct(it.ex.kana);
      let at = 0;
      for (const part of say.split(RUNS).map(noPunct).filter(Boolean)) {
        const i = kana.indexOf(part, at);
        expect(i, `${it.id}：「${part}」不在讀音「${it.ex.kana}」裡`).toBeGreaterThanOrEqual(0);
        at = i + part.length;
      }
      // 漢字的部分都是原句裡的
      for (const run of say.match(RUNS) ?? []) expect(it.ex.ja, it.id).toContain(run);
    }
    // 第五次審查時有 138 句會改念讀音（明日、私、何、今日…）
    expect(changed).toBeGreaterThan(120);
  });

  it('念錯的正好是卡片要教的字：表、〜分、一日、〜行き、家、何、方、上手', () => {
    const cases: [string, string][] = [
      ['n4plus-0339', 'この紙のおもてに、名前を書いてください。'],
      ['n5-0077', 'いえから学校まで歩いてじゅっぷんです。'],
      ['n5-0118', 'いちにちに三回薬を飲みます。'],
      ['travel-0038', 'これはとうきょうゆきですか。'],
      ['n5-0108', 'あした、また来ます。'],
      ['n5-0279', 'わたしのいえは公園の近くです。'],
      ['n5-0490', 'なにを食べますか。'],
      ['n5-0201', 'あのかたはどなたですか。'],
      ['n5-0715', '田中さんは歌がじょうずです。'],
    ];
    for (const [id, say] of cases) expect(exampleSpeech(card(id).ex!), id).toBe(say);
  });

  it('指定了 say 的照 say；沒有容易念錯的詞的照原句', () => {
    const withSay = ALL.find((it) => it.ex?.say)!;
    expect(exampleSpeech(withSay.ex!)).toBe(withSay.ex!.say);
    expect(kanaSay('毎朝パンを食べます。', 'まいあさパンをたべます。')).toBe('毎朝パンを食べます。');
    expect(kanaSay('どうもありがとうございます。', 'どうもありがとうございます。')).toBe('どうもありがとうございます。');
  });

  it('對法有好幾種時挑自然的；分不出來就照寫，不猜', () => {
    // 「に」也在 いちにち 裡：一日＝いち、三回薬＝ちにさんかいくすり 也對得起來
    expect(kanaSay('一日に三回薬を飲みます。', 'いちにちにさんかいくすりをのみます。')).toBe('いちにちに三回薬を飲みます。');
    // 讀音不會用 ん 開頭：後＝あとで、電話＝んわ 不算
    expect(kanaSay('後で電話します。', 'あとででんわします。')).toBe('あとで電話します。');
    // 物＝も、名前＝のなまえ 和 物＝もの、名前＝なまえ 一樣自然：分不出來（兩個都不是容易念錯的詞，照寫）
    expect(kanaSayDetail('物の名前', 'もののなまえ')).toEqual({ say: '物の名前', unresolved: [] });
    // 上＝のうえ 不自然（一個字三個假名、物＝も 一個假名），上＝うえ
    expect(kanaSay('私の物の上', 'わたしのもののうえ')).toBe('わたしの物のうえ');
    // 讀音少寫了「、」也對得起來
    expect(kanaSay('明日、また来ます。', 'あしたまたきます。')).toBe('あした、また来ます。');
    // 讀音和句子對不起來：照原句念，列出容易念錯的詞
    expect(kanaSayDetail('明日は来ます。', 'きのうきます。')).toEqual({ say: '明日は来ます。', unresolved: ['明日'] });
  });
});

describe('句型卡、課文單字區塊的〜和開頭的助詞', () => {
  it('中間的〜念「まるまる」（日文的〇〇），不會念成「この電車はに止まりますか」', () => {
    expect(speechText(card('travel-0050'))).toBe('このでんしゃはまるまるにとまりますか');
    expect(speechText(card('travel-0055'))).toBe('よやくしたまるまるです');
    expect(speechText(card('travel-0132'))).toBe('このちかくにまるまるはありますか');
  });

  it('〜後面直接接 は、へ 的句型：助詞念 わ、え；〜杯、〜泊、〜発 這種漢字照讀音念', () => {
    expect(speechText(card('travel-0128'))).toBe('わどこですか');
    expect(speechText(card('travel-0130'))).toBe('えはどうやっていけばいいですか');
    expect(speechText(card('business-0073'))).toBe('わただいませきをはずしております');
    for (const [id, say] of [['n5-0082', 'はい'], ['n4-0062', 'はく'], ['n4-0068', 'はつ']]) expect(speechText(card(id)), id).toBe(say);
    // 課文的單字區塊（wordSay）一樣
    expect(wordSay('〜はただいま席《せき》を外《はず》しております')).toBe('わただいませきをはずしております');
    expect(wordSay('〜杯《はい》')).toBe('はい');
    expect(wordSay('この電車《でんしゃ》は〜に止《と》まりますか')).toBe('このでんしゃはまるまるにとまりますか');
    expect(wordSay('〜さん')).toBe('さん');
    // 句子開頭不是〜的照舊：八 念漢字（單獨的 はち 可能被念成 wa-chi）
    expect(wordSay('八《はち》')).toBe('八');
  });

  it('每一張卡念出來的字都沒有〜', () => {
    for (const it of ALL) expect(speechText(it), it.id).not.toMatch(/[〜～]/);
  });
});

describe('課文：要看前後文的念法', () => {
  it('日期後面括號裡單獨的星期念讀音（不會念成 き、みず）', () => {
    expect(jaSpeech('｜1月《いちがつ》｜13日《じゅうさんにち》（木《もく》）午後《ごご》｜2時《にじ》から')).toBe('1月じゅうさんにち（もく）午後2時から');
    expect(jaSpeech('｜3月《さんがつ》｜15日《じゅうごにち》（水《すい》）午前《ごぜん》')).toBe('3月じゅうごにち（すい）午前');
    // 括號外面的照舊
    expect(jaSpeech('木《き》の下《した》')).toBe('木のした');
    expect(jaSpeech('水《みず》を飲《の》みます')).toBe('水を飲みます');
  });

  it('課文、模擬考裡括號中單獨的一個漢字，全部念讀音', () => {
    const found: string[] = [];
    const strings = (o: unknown, out: string[] = []): string[] => {
      if (typeof o === 'string') out.push(o);
      else if (Array.isArray(o)) for (const v of o) strings(v, out);
      else if (o && typeof o === 'object') for (const v of Object.values(o)) strings(v, out);
      return out;
    };
    for (const s of [...strings(COURSE_LESSON_DATA), ...strings(mock)]) {
      // 說明文字裡 [[ ]] 的部分另外念；整句是 JaText 的才直接念
      const texts = s.includes('[[') ? [...s.matchAll(/\[\[([^\]|]+)/g)].map((m) => m[1]) : [s];
      for (const t of texts) {
        for (const m of t.matchAll(/[（(]([\p{Script=Han}])《([^》]+)》[）)]/gu)) {
          let said: string;
          try {
            said = s.includes('[[') ? inlineSay(t) : jaSpeech(t);
          } catch {
            continue; // 不是 JaText（例如說明文字）
          }
          found.push(m[1]);
          expect(said, t).toContain(`（${m[2]}）`);
        }
      }
    }
    // 第 13、40、52、56 課和模擬考的（水）（木）（金）（土）
    expect(found.length).toBeGreaterThanOrEqual(8);
  });

  it('入《はい》れる（進得去）念讀音；其他的 入 照寫，不會黏成「にはいります」', () => {
    expect(jaSpeech('今日《きょう》は入《はい》れないかもしれません。')).toBe('きょうははいれないかもしれません。');
    expect(inlineSay('入《はい》れないかもしれません')).toBe('はいれないかもしれません');
    expect(jaSpeech('部屋《へや》に入《はい》ります。')).toBe('部屋に入ります。');
    expect(jaSpeech('かばんに入《い》れます。')).toBe('かばんに入れます。');
  });

  it('〜中 念 じゅう 的念讀音；ちゅう 的照寫', () => {
    expect(jaSpeech('日本中《にほんじゅう》同《おな》じ日《ひ》なの？')).toBe('にほんじゅう同じ日なの？');
    expect(jaSpeech('一日中《いちにちじゅう》家《いえ》にいます。')).toBe('いちにちじゅういえにいます。');
    expect(jaSpeech('午前中《ごぜんちゅう》に来《き》てください。')).toBe('午前中に来てください。');
  });

  it('御社 念 おんしゃ、單獨的 表 念讀音', () => {
    expect(jaSpeech('御社《おんしゃ》へ伺《うかが》います。')).toBe('おんしゃへ伺います。');
    expect(jaSpeech('紙《かみ》の表《おもて》に書《か》きます。')).toBe('紙のおもてに書きます。');
    expect(jaSpeech('時刻表《じこくひょう》を見《み》ます。')).toBe('時刻表を見ます。');
  });

  it('漢字判斷和 isKanji 一致（RUNS 的範圍）', () => {
    expect([...'表一日々'].every(isKanji)).toBe(true);
  });
});
