/**
 * 課程第 9 課起的日文句子格式（JaText）：漢字後面用《》標讀音，顯示成振假名（ruby）。
 *
 *   私《わたし》は台湾人《たいわんじん》です。
 *   食《た》べます            → 讀音標在《前面連續的漢字上（含 々）
 *   ｜日本《にほん》語《ご》   → 要從一串漢字的中間開始標時，在開頭加｜（通常不需要）
 *   〔名詞〕は〔名詞〕です     → 〔〕是句型的空格（顯示成框，不念）
 *   ⟦荷物⟧を届けます          → ⟦⟧是考題要考的詞：加底線。裡面沒有《》時不標讀音（考漢字的念法、寫法），
 *   ⟦荷物《にもつ》⟧           → 有《》時照樣標讀音（考意思、用法）。只用在選擇題。
 *
 * 一般說明文字（Inline）裡也可以用同樣的寫法，見 components/Rich.tsx。
 */
import { toHiragana } from './romaji';

export type JaText = string;

export type JaSeg =
  /** 一般文字（假名、標點、沒標讀音的字）；u：考題要考的詞（⟦⟧，加底線） */
  | { t: string; u?: true }
  /** 標了讀音的漢字 */
  | { t: string; r: string; u?: true }
  /** 句型的空格，例如〔名詞〕 */
  | { slot: string };

const KANJI = /[㐀-䶿一-鿿豈-﫿々〆ヶ]/u;
const KANJI_RUN_END = /[㐀-䶿一-鿿豈-﫿々〆ヶ]+$/u;

export const isKanji = (ch: string) => KANJI.test(ch);

/**
 * 拆成一段一段。格式錯誤（《》沒成對、《前面沒有漢字、讀音裡有漢字）時丟出錯誤，測試會抓出來。
 */
export function parseJa(text: JaText): JaSeg[] {
  const out: JaSeg[] = [];
  let buf = '';
  /** ｜標的開頭在 buf 裡的位置 */
  let mark = -1;
  const flush = () => {
    if (buf) out.push({ t: buf });
    buf = '';
    mark = -1;
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '｜') {
      mark = buf.length;
      continue;
    }
    if (c === '《') {
      const end = text.indexOf('》', i + 1);
      if (end < 0) throw new Error(`《 沒有對應的 》：${text}`);
      const reading = text.slice(i + 1, end);
      if (!reading || /[《〔｜]/.test(reading) || [...reading].some(isKanji)) throw new Error(`讀音不對：《${reading}》（${text}）`);
      let base: string;
      if (mark >= 0) {
        base = buf.slice(mark);
        buf = buf.slice(0, mark);
      } else {
        base = KANJI_RUN_END.exec(buf)?.[0] ?? '';
        buf = buf.slice(0, buf.length - base.length);
      }
      if (!base) throw new Error(`《${reading}》前面沒有漢字：${text}`);
      if (buf) out.push({ t: buf });
      out.push({ t: base, r: reading });
      buf = '';
      mark = -1;
      i = end;
      continue;
    }
    if (c === '》') throw new Error(`多了 》：${text}`);
    if (c === '⟦') {
      const end = text.indexOf('⟧', i + 1);
      if (end < 0 || end === i + 1) throw new Error(`⟦ 沒有對應的 ⟧：${text}`);
      if (mark >= 0) throw new Error(`｜後面沒有《讀音》：${text}`);
      const inner = text.slice(i + 1, end);
      if (/[⟦〔]/.test(inner)) throw new Error(`⟦⟧ 裡面不能再有 ⟦ 或 〔：${text}`);
      flush();
      for (const seg of parseJa(inner)) if (!('slot' in seg)) out.push({ ...seg, u: true });
      i = end;
      continue;
    }
    if (c === '⟧') throw new Error(`多了 ⟧：${text}`);
    if (c === '〔') {
      const end = text.indexOf('〕', i + 1);
      if (end < 0) throw new Error(`〔 沒有對應的 〕：${text}`);
      flush();
      out.push({ slot: text.slice(i + 1, end) });
      i = end;
      continue;
    }
    buf += c;
  }
  if (mark >= 0) throw new Error(`｜後面沒有《讀音》：${text}`);
  flush();
  return out;
}

/** 顯示的文字（漢字照寫，讀音拿掉；空格寫成〔名詞〕） */
export function jaPlain(text: JaText): string {
  return parseJa(text)
    .map((s) => ('slot' in s ? `〔${s.slot}〕` : s.t))
    .join('');
}

/** 全部用假名寫的讀音（標了讀音的漢字換成讀音；空格拿掉） */
export function jaReading(text: JaText): string {
  return parseJa(text)
    .map((s) => ('slot' in s ? '' : 'r' in s ? s.r : s.t))
    .join('');
}

/** 文字裡沒有標讀音的漢字（課文的漢字都要標讀音，測試用） */
export function bareKanji(text: JaText): string[] {
  const out: string[] = [];
  // ⟦⟧ 裡沒標讀音的字是故意的（考漢字的念法、寫法）
  for (const s of parseJa(text)) if (!('slot' in s) && !('r' in s) && !s.u) for (const ch of s.t) if (isKanji(ch)) out.push(ch);
  return out;
}

/** 標了讀音的詞：[漢字, 讀音] */
export function rubyPairs(text: JaText): [string, string][] {
  return parseJa(text).flatMap((s) => ('r' in s ? [[s.t, s.r] as [string, string]] : []));
}

/**
 * 念的時候改念《》裡讀音的詞：語音引擎常選錯念法的（同一個寫法有好幾種念法）。
 * 其他漢字詞照寫給語音引擎：它看得到詞，助詞 は、へ 和重音比較準；也不會和前後的假名黏成別的詞
 * （「母は」念讀音會變成「ははは」、「午後8時」變成「午後はちじ」都可能念錯）。
 */
const SAY_READING = new Set([
  ...['今日', '明日', '昨日', '今朝', '一日', '二十日', '二十歳', '十分', '一昨日', '明後日'],
  // 紅葉 こうよう／もみじ、梅雨 つゆ／ばいう、上手 じょうず／うわて、下手 へた／しもて
  ...['紅葉', '梅雨', '上手', '下手'],
  // 人気 にんき／ひとけ、市場 いちば／しじょう、一時 いちじ／いっとき、大家 おおや／たいか
  ...['人気', '市場', '一時', '大家'],
  // 今日中 きょうじゅう（語音可能念成 こんにちちゅう）、鶏肉 とりにく／けいにく
  ...['今日中', '鶏肉'],
  // 御社 おんしゃ（語音可能念成 ごしゃ）
  '御社',
]);
/**
 * 單一個漢字、念法很多的（私 可能念成 わたくし、何 有 なに／なん、方 有 ほう／かた、
 * 家 有 いえ／うち；降ります 有 ふります（下雨）／おります（下車）；開く 有 あく／ひらく、止める 有 とめる／やめる、
 * 他 有 ほか／た、床 有 ゆか／とこ、訳 有 わけ／やく、表 有 おもて／ひょう（紙的正面／表格）…）。
 * 袋 有 ふくろ／ぶくろ（非常持《ひじょうも》ち出《だ》し袋《ぶくろ》）。
 * 日 不放：「日《ひ》の出《で》」念成「ひの出」反而奇怪，照寫「日の出」語音念得對。
 * 入 不放：「部屋《へや》に入《はい》ります」念讀音會變成「にはいります」（には＋いります），
 * 只有和 入れる 同形的 入《はい》れる 改念讀音（見 sayReading）。
 */
const SAY_READING_SINGLE = new Set([...'私何方間後前上下中外空生金角辛今家降開止他床訳袋表']);

/**
 * 只看寫法就知道要改念讀音的詞（不看讀音、前後文）。
 * 測試用它找單字卡例句裡對不出讀音、又容易念錯的詞（見 kanaSayDetail）。
 */
export function riskyWord(base: string): boolean {
  return (
    SAY_READING.has(base) ||
    // 何 開頭的詞（何時、何人、何分 なんぷん／なにぶん…）
    base.startsWith('何') ||
    // 數字＋日（｜1日《いちにち》、｜1日《ついたち》）：同一個寫法有兩種念法
    /^[0-9０-９,，]+日$/.test(base) ||
    ([...base].length === 1 && SAY_READING_SINGLE.has(base))
  );
}

/** before、after：這個詞前面、後面畫面上的字（有的規則要看前後文） */
function sayReading(base: string, reading: string, before = '', after = ''): boolean {
  return (
    riskyWord(base) ||
    // 讀音標片假名的（台北《タイペイ》、台中《タイチュウ》）：照外語念，語音引擎會用日文的音讀念成 たいほく
    /^[ァ-ヺー]+$/.test(reading) ||
    // 〜中 念 じゅう 的（日本中 にほんじゅう、世界中、一日中）：語音可能念成 ちゅう
    (/.中$/u.test(base) && reading.endsWith('じゅう')) ||
    // 括號裡只有一個漢字（日期後面的（木）（水））：沒有前後文，語音會照單獨一個字念成 き、みず
    ([...base].length === 1 && /[（(]$/.test(before) && /^[）)]/.test(after)) ||
    // 入《はい》れる（進得去，入る 的可能形）：寫法和 入れる（いれる，放進去）一樣，語音會念成 いれる
    (base === '入' && reading === 'はい' && after.startsWith('れ')) ||
    // 〜行《ゆ》き（往〜的車）：語音常念成 いき
    (base.endsWith('行') && reading.endsWith('ゆ') && after.startsWith('き'))
  );
}

/**
 * 範圍的〜（午前9時〜12時、12月8日〜10日、3〜4人）：前面是數字（可以接時、日、月這類單位）、後面是數字，念「から」。
 * 其他的〜是句型的空位（〜さん、〔名詞〕〜です），不念。
 */
const RANGE_BEFORE = /[0-9０-９〇一二三四五六七八九十百千万](?:時間?|時半|日間?|か月|ヶ月|月|年|分|秒|円|歳|階|回|人|本|枚|個|度|週間)?$/u;
const RANGE_AFTER = /^[0-9０-９〇一二三四五六七八九十百千万]/u;

/**
 * 語音要念的文字：漢字照寫，容易念錯的詞（見 SAY_READING）改念讀音；空格、句型的〜 不念，範圍的〜念「から」。
 */
export function jaSpeech(text: JaText): string {
  const segs = parseJa(text);
  // 每一段畫面上的字：判斷〜的前後是不是數字（標了讀音的詞看寫法，例如 ｜8日《ようか》 是「8日」）
  const shown = segs.map((s) => ('slot' in s ? '〔〕' : s.t));
  const out = segs
    .map((s, k) => {
      if ('slot' in s) return '';
      if ('r' in s) return sayReading(s.t, s.r, shown.slice(0, k).join(''), shown.slice(k + 1).join('')) ? s.r : s.t;
      return s.t.replace(/[〜～]/g, (_m, at: number) => {
        const before = shown.slice(0, k).join('') + s.t.slice(0, at);
        const after = s.t.slice(at + 1) + shown.slice(k + 1).join('');
        return RANGE_BEFORE.test(before) && RANGE_AFTER.test(after) ? 'から' : '';
      });
    })
    .join('')
    .replace(/[〜～]/g, '')
    .trim();
  // 句型「〜は〜です」「〔名詞〕へ行きます」拿掉空格後是助詞開頭：照助詞的念法（單獨的 は 會被念成 ha）
  return /^[〜～〔]/.test(text.trim()) ? out.replace(/^は/, 'わ').replace(/^へ/, 'え') : out;
}

/**
 * 單字、句型卡的〜怎麼念：開頭、結尾的〜不念（〜さん、〜杯）；中間的〜是要填進去的詞
 * （この電車は〜に止まりますか），念日文的佔位詞「〇〇（まるまる）」，不然會念成「この電車はに止まりますか」。
 * written 是畫面上的寫法：〜後面直接接假名 は、へ 的（〜はどこですか）是句型開頭的助詞，
 * 和 jaSpeech 的句型一樣念 わ、え（單獨的 は 會被念成 ha）；〜杯《はい》這種接在後面的漢字詞照讀音念。
 */
export function tildeSay(text: string, written: string): string {
  const body = text
    .trim()
    .replace(/^[〜～]+|[〜～]+$/g, '')
    .replace(/[〜～]+/g, 'まるまる')
    .trim();
  return /^[〜～][はへ]/.test(written.trim()) ? body.replace(/^は/, 'わ').replace(/^へ/, 'え') : body;
}

/**
 * 單字要念的文字：念讀音（和單字卡一樣；同一個漢字常有好幾種念法），〜的念法見 tildeSay。
 * 讀音是 は、へ 開頭的漢字詞（八、母、話、花…）念漢字：單獨念「はち」「はは」，有的語音會把 は 當成助詞念成 wa。
 */
export function wordSay(ja: JaText): string {
  const r = tildeSay(jaReading(ja), ja);
  // 〜杯、〜本 這種接在數字後面的詞：單獨一個漢字沒有前後文（杯 可能念成 さかずき），念讀音
  if (/^[〜～]/.test(ja.trim())) return r;
  return /^[はへ]/.test(r) && /\p{Script=Han}/u.test(ja) ? tildeSay(jaPlain(ja), ja) : r;
}

/**
 * 說明文字裡 [[ ]] 的念法。只有一個標了讀音的詞（[[十《とお》]]、[[〜人《にん》]]、[[魚屋《さかなや》]]）
 * 和單字一樣念讀音：沒有前後文，語音不知道單一個漢字要用哪一個念法；句子、句型用 jaSpeech。
 */
export function inlineSay(text: JaText): string {
  const segs = parseJa(text.trim().replace(/^[〜～]+|[〜～]+$/g, ''));
  return segs.length === 1 && 'r' in segs[0] ? wordSay(text) : jaSpeech(text);
}

/** 文字裡出現的漢字（不重複，照出現順序） */
export function kanjiOf(text: string): string[] {
  return [...new Set([...text].filter(isKanji))];
}

/* ---------------- 有全假名讀音的句子（單字卡例句） ---------------- */
// 單字卡的例句是一般的文字（沒有《》），另外有全假名的讀音（ex.kana）。把兩邊對齊，找出每一段漢字（數字、英文）
// 的讀音，組成 JaText 交給 jaSpeech：和課文用同一套規則（SAY_READING…），容易念錯的詞才改念讀音。

/** 兩邊都照寫的字：假名、長音、重複記號 */
const KANA_CHAR = /[ぁ-ゖァ-ヺーゝゞヽヾ]/u;
/** 讀音裡也照寫的標點 */
const SHARED_PUNCT = /[、。，．！？!?「」『』（）()…―・\s]/u;

type Piece = { t: string; kind: 'kana' | 'punct' | 'var' };

/** 切成假名、標點、要對讀音的一段（連在一起的漢字、數字、英文） */
function piecesOf(ja: string): Piece[] {
  const out: Piece[] = [];
  for (const ch of ja) {
    const kind = KANA_CHAR.test(ch) ? 'kana' : SHARED_PUNCT.test(ch) ? 'punct' : 'var';
    const last = out[out.length - 1];
    if (last && last.kind === kind) last.t += ch;
    else out.push({ t: ch, kind });
  }
  return out;
}

/** 一段的讀音有幾個假名：一個漢字至少一個、最多六個；有數字、英文的不限 */
function readingLength(t: string): [number, number] {
  const chars = [...t];
  return chars.every(isKanji) ? [chars.length, chars.length * 6] : [1, 60];
}

/** 找到這麼多種對法就不找了：一般的句子只有一兩種 */
const MAX_ALIGN = 6;
/** 試的次數上限：漢字一長串、中間沒有假名的句子不要卡住 */
const MAX_STEPS = 20_000;
/** 詞的讀音不會用這些字開頭（ん、促音、長音、小字） */
const NOT_FIRST = /^[んっーゃゅょぁぃぅぇぉゎ]/u;

/** 一種對法有多不自然：漢字的讀音離「一個字兩個假名」多遠（只算全是漢字的段） */
function alignCost(ps: Piece[], readings: string[]): number {
  let cost = 0;
  let k = 0;
  for (const p of ps) {
    if (p.kind !== 'var') continue;
    const r = readings[k++];
    const chars = [...p.t];
    if (chars.every(isKanji)) cost += Math.abs(r.length - 2 * chars.length);
  }
  return cost;
}
/** 有好幾種對法時，最自然的要比第二名少這麼多才採用（差不多的話不猜） */
const ALIGN_MARGIN = 2;

/**
 * 每一段 var 的讀音；有好幾種對法、這一段的讀音不一樣、又分不出哪一種比較自然時是 undefined。
 * 整句對不起來（或對法太多）時回傳 null。
 * 例：「一日に三回…」＋「いちにちにさんかい…」可以對成 一日＝いち、三回薬＝ちにさんかいくすり，
 * 也可以對成 一日＝いちにち、三回薬＝さんかいくすり；後者每個漢字都是兩三個假名，比較自然。
 * punctOptional：讀音裡少寫了標點時，標點不拿來對。
 */
function alignPieces(ps: Piece[], kana: string, punctOptional: boolean): (string | undefined)[] | null {
  const src = punctOptional ? [...kana].filter((c) => !SHARED_PUNCT.test(c)).join('') : kana;
  // 片假名、平假名都當成一樣（toHiragana 一個字換一個字，位置不變）
  const h = toHiragana(src);
  const use = punctOptional ? ps.filter((p) => p.kind !== 'punct') : ps;
  const sols: string[][] = [];
  const cur: string[] = [];
  let steps = 0;
  const go = (j: number, pos: number) => {
    if (sols.length >= MAX_ALIGN || ++steps > MAX_STEPS) return;
    if (j === use.length) {
      if (pos === h.length) sols.push([...cur]);
      return;
    }
    const p = use[j];
    if (p.kind !== 'var') {
      const lit = toHiragana(p.t);
      if (h.startsWith(lit, pos)) go(j + 1, pos + lit.length);
      return;
    }
    if (NOT_FIRST.test(h.slice(pos, pos + 1))) return;
    const [min, max] = readingLength(p.t);
    for (let len = min; len <= max && pos + len <= h.length; len++) {
      cur.push(src.slice(pos, pos + len));
      go(j + 1, pos + len);
      cur.pop();
    }
  };
  go(0, 0);
  if (!sols.length || sols.length >= MAX_ALIGN || steps > MAX_STEPS) return null;
  const ranked = sols.map((s) => ({ s, cost: alignCost(use, s) })).sort((a, b) => a.cost - b.cost);
  const best = ranked.length === 1 || ranked[1].cost - ranked[0].cost >= ALIGN_MARGIN ? ranked[0].s : undefined;
  return sols[0].map((r, k) => (sols.every((s) => s[k] === r) ? r : best?.[k]));
}

export interface KanaSay {
  /** 要念的文字 */
  say: string;
  /** 對不出讀音、又容易念錯的詞（照寫交給語音引擎；測試會列出來，要在資料裡指定念法） */
  unresolved: string[];
}

/**
 * 有全假名讀音（kana）的句子要念的文字：容易念錯的詞（見 sayReading）換成讀音裡對應的那一段，其他照原句。
 * 例：「この紙の表に、名前を書いてください。」＋「このかみのおもてに、…」→「この紙のおもてに、名前を書いてください。」
 */
export function kanaSayDetail(ja: string, kana: string): KanaSay {
  const ps = piecesOf(ja);
  const vars = ps.filter((p) => p.kind === 'var');
  if (!vars.length) return { say: ja, unresolved: [] };
  const readings = alignPieces(ps, kana, false) ?? alignPieces(ps, kana, true);
  const unresolved: string[] = [];
  let k = 0;
  const text = ps
    .map((p) => {
      if (p.kind !== 'var') return p.t;
      const r = readings?.[k++];
      if (r === undefined) {
        if (riskyWord(p.t)) unresolved.push(p.t);
        return p.t;
      }
      return `｜${p.t}《${r}》`;
    })
    .join('');
  try {
    return { say: jaSpeech(text), unresolved };
  } catch {
    // 句子裡有《》〔〕這類標記用的符號，或讀音裡有漢字：照原句念
    return { say: ja, unresolved: vars.filter((p) => riskyWord(p.t)).map((p) => p.t) };
  }
}

export function kanaSay(ja: string, kana: string): string {
  return kanaSayDetail(ja, kana).say;
}
