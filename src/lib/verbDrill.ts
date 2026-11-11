/**
 * 動詞變化練習（#/verbs）：看辭書形（練辭書形時看ます形），選出或打出變化以後的寫法。
 *
 * - 每一種形從教它的那一課開始練（FORM_LESSON：到課程摘要的文法清單找那個句型）；還沒上到的形也可以選。
 * - 動詞從單字卡來（有 verbGroup 的），出上到的課教過的（lib/progress.ts 的 courseWords）；
 *   上到的課還沒有能練這種形的動詞時，用 N5 課程教的、N5 牌組的動詞。
 * - 錯的選項照學習者真的會犯的錯組出來（ます形去掉ます直接加て、第一類和第二類搞混、假二類、行く、
 *   う → あ、する・来る…）。一輪裡的動詞照規則分組輪流出（て形的 う・つ・る、む・ぶ・ぬ、く、ぐ、す…），
 *   不會整輪都是同一種變法。
 *   錯的選項不會和正確答案一樣，也不會剛好是同一個寫法的另一個動詞的答案（降《お》ります 的辭書形不放 降る）。
 * 變化本身都用 lib/verbs.ts 的 conjugate()。
 */
import type { Inline, VocabItem } from '../data/types';
import { COURSE_LESSONS } from '../data/lessons/meta';
import type { LessonProgress } from '../state';
import { courseWords, kanaCourseDone, nextCourseLesson } from './progress';
import { isKanji, wordSay, type JaText } from './ja';
import { toHiragana } from './romaji';
import { A_ROW, E_ROW, I_ROW, O_ROW, TE_END, conjugate, isFakeIchidan, isHonorificVerb, type VerbForm, type VerbGroup } from './verbs';

/** 練習的形：conjugate 的形，加上「看ます形寫辭書形」（dict） */
export type DrillForm = VerbForm | 'dict';

/** 照課程教的順序（選擇鈕照這個順序排；網址參數 form 的值也是這些） */
export const DRILL_FORMS: DrillForm[] = ['masu', 'te', 'nai', 'dict', 'ta', 'potential', 'volitional', 'passive', 'ba', 'imperative', 'prohibitive', 'causative'];

export const FORM_LABEL: Record<DrillForm, string> = {
  masu: 'ます形',
  te: 'て形',
  nai: 'ない形',
  dict: '辭書形',
  ta: 'た形',
  potential: '可能形',
  volitional: '意向形',
  passive: '受身形',
  ba: 'ば形',
  imperative: '命令形',
  prohibitive: '禁止形',
  causative: '使役形',
};

/**
 * 每一種形是哪一課教的：課程摘要（data/lessons/meta.ts）的文法清單裡的句型。
 * ます形（看辭書形寫ます形）是第 25 課和「動詞的三類」一起教的：第 13–24 課只用ます形，還沒教辭書形。
 */
const FORM_GRAMMAR: Record<DrillForm, string> = {
  masu: '動詞のグループ',
  te: 'て形',
  nai: 'ない形',
  dict: '辞書形',
  ta: 'た形',
  potential: '可能形',
  volitional: '意向形',
  passive: '受身',
  ba: '〜ば',
  imperative: '命令形・禁止形',
  prohibitive: '命令形・禁止形',
  causative: '使役',
};

/** 每一種形從第幾課開始可以練（找不到那個句型時是 0，測試會抓出來） */
export const FORM_LESSON = Object.fromEntries(
  DRILL_FORMS.map((f) => [f, COURSE_LESSONS.find((l) => l.grammar.includes(FORM_GRAMMAR[f]))?.id ?? 0]),
) as Record<DrillForm, number>;

/** N5 的形和 N4 的形中間（選擇鈕中間的分隔線） */
export function formLevel(form: DrillForm): 'n5' | 'n4' {
  return COURSE_LESSONS.find((l) => l.id === FORM_LESSON[form])?.level ?? 'n5';
}

/** 網址參數 form（例如 te、te,ta）：不認得的值忽略，照課程的順序排、不重複 */
export function parseForms(param: string | null | undefined): DrillForm[] {
  if (!param) return [];
  const want = new Set(param.split(',').map((s) => s.trim().toLowerCase()));
  return DRILL_FORMS.filter((f) => want.has(f));
}

export function formsParam(forms: DrillForm[]): string {
  return DRILL_FORMS.filter((f) => forms.includes(f)).join(',');
}

export function sameForms(a: DrillForm[], b: DrillForm[]): boolean {
  return formsParam(a) === formsParam(b);
}

/* ---------------- 進度 ---------------- */

/** 上到第幾課：完成的初級課程，和正在上的那一課裡最後面的一課（還沒開始上初級課程是 0） */
export function courseReach(progress: LessonProgress): number {
  // 和 progress.ts 的「學過的文法、單字」一樣：五十音還沒學完時，N5 的第一課還不算正在上
  let reach = kanaCourseDone(progress) ? (nextCourseLesson(progress)?.id ?? 0) : 0;
  for (const l of COURSE_LESSONS) if (progress.done[l.id] && l.id > reach) reach = l.id;
  return reach;
}

/** 上到的課教過的形 */
export function learnedForms(progress: LessonProgress): DrillForm[] {
  const reach = courseReach(progress);
  return DRILL_FORMS.filter((f) => FORM_LESSON[f] <= reach);
}

/** 沒有指定要練的形時預選的：上到的課教過的形全部；一種都還沒教時，先練最早教的（第 25 課的ます形、て形） */
export function defaultForms(progress: LessonProgress): DrillForm[] {
  const learned = learnedForms(progress);
  if (learned.length) return learned;
  const first = Math.min(...DRILL_FORMS.map((f) => FORM_LESSON[f]));
  return DRILL_FORMS.filter((f) => FORM_LESSON[f] === first);
}

/* ---------------- 動詞 ---------------- */

/** 出題用的動詞（一張單字卡） */
export interface DrillVerb {
  id: string;
  /** 寫法（有漢字的用漢字） */
  written: string;
  kana: string;
  group: VerbGroup;
  zh: string;
  /**
   * 寫法、念法共同的結尾（送假名）前面的部分：書く → 書／か，乗り換える → 乗り換／のりか。
   * 變化只動結尾，所以錯的寫法也是「漢字的部分＋變過的結尾」。
   */
  stemW: string;
  stemK: string;
}

export function drillVerb(it: Pick<VocabItem, 'id' | 'kana' | 'kanji' | 'zh' | 'verbGroup'>): DrillVerb | null {
  if (!it.verbGroup) return null;
  const written = it.kanji ?? it.kana;
  let n = 0;
  while (n < written.length && n < it.kana.length && written[written.length - 1 - n] === it.kana[it.kana.length - 1 - n]) n++;
  return {
    id: it.id,
    written,
    kana: it.kana,
    group: it.verbGroup,
    zh: it.zh,
    stemW: written.slice(0, written.length - n),
    stemK: it.kana.slice(0, it.kana.length - n),
  };
}

/** 同一個動詞（寫法、念法、分類都一樣）在好幾個牌組都有卡片時只算一個 */
export const verbKey = (v: DrillVerb) => `${v.written}|${v.kana}|${v.group}`;

const isKuru = (v: DrillVerb) => v.group === 3 && v.kana === 'くる';
const isIku = (v: DrillVerb) => v.group === 1 && (v.written === 'いく' || v.written.endsWith('行く'));

/** 要載入哪幾副牌組：上到的課教過的字所在的牌組，加上 N5（備用的常用動詞）。不用的牌組不下載 */
export function verbDeckIds(progress: LessonProgress): string[] {
  const ids = new Set(['n5']);
  for (const id of courseWords(progress)) ids.add(id.slice(0, id.lastIndexOf('-')));
  return [...ids].sort();
}

export interface VerbPool {
  /** 上到的課教過的動詞（照課的順序） */
  learned: DrillVerb[];
  /** 備用：N5 課程教的、N5 牌組的動詞（常用動詞） */
  common: DrillVerb[];
  /** 載入的全部動詞：找同一個寫法的別的動詞（它的答案不能當錯的選項） */
  all: DrillVerb[];
}

export function verbPool(items: VocabItem[], progress: LessonProgress): VerbPool {
  const byId = new Map(items.map((it) => [it.id, it]));
  const pick = (ids: string[]) => {
    const seen = new Set<string>();
    const out: DrillVerb[] = [];
    for (const id of ids) {
      const it = byId.get(id);
      const v = it ? drillVerb(it) : null;
      if (!v || seen.has(verbKey(v))) continue;
      seen.add(verbKey(v));
      out.push(v);
    }
    return out;
  };
  const n5Words = COURSE_LESSONS.filter((l) => l.level === 'n5')
    .flatMap((l) => l.words)
    .filter((id) => id.startsWith('n5-'));
  return { learned: pick(courseWords(progress)), common: pick(n5Words), all: pick(items.map((it) => it.id)) };
}

/** 某一種形出題的動詞：上到的課教過的；一個都沒有時（還沒上到教動詞的課）用常用動詞（common: true） */
export function formVerbs(pool: VerbPool, form: DrillForm): { verbs: DrillVerb[]; common: boolean } {
  const learned = pool.learned.filter((v) => canDrill(v, form));
  if (learned.length) return { verbs: learned, common: false };
  return { verbs: pool.common.filter((v) => canDrill(v, form)), common: true };
}

/* ---------------- 哪些動詞不練哪些形 ---------------- */

const BASIC: DrillForm[] = ['masu', 'te', 'nai', 'dict', 'ta'];
const only = (...extra: DrillForm[]): DrillForm[] => [...BASIC, ...extra];
const except = (...no: DrillForm[]): DrillForm[] => DRILL_FORMS.filter((f) => !no.includes(f));

/**
 * 有些動詞只練幾種形（沒列的動詞每一種形都練）。照寫法查；同一個寫法有兩種念法的寫「寫法:念法」。
 * - 自己不能控制的動作、狀態（ある、分かる、降る、壊れる…）：不說「能〜」「〜吧」「給我〜」「被〜」，N4 的形只練 ば形
 *   （和自然的使役、受身：困らせる、喜ばれる、雨に降られる）。
 * - 受身形很少這樣用的（もらわれる、住まれる…）不練受身形。
 * - 敬語動詞（第 55、56 課）：只練ます形、て形這些常用的；謙讓語幾乎只用ます形。
 */
const FORMS_OF: Record<string, DrillForm[]> = {
  ある: only('ba'),
  できる: only('ba'),
  分かる: only('causative', 'ba'),
  要る: only('ba'),
  かかる: only('ba'),
  見える: only('ba'),
  聞こえる: only('ba'),
  合う: only('ba'),
  似合う: only('ba'),
  違う: only('ba'),
  混む: only('ba'),
  着く: only('ba'),
  始まる: only('ba'),
  光る: only('ba'),
  切れる: only('ba'),
  亡くなる: only(),
  '開く:あく': only('ba'),
  閉まる: only('ba'),
  つく: only('ba'),
  消える: only('ba'),
  落ちる: only('ba'),
  壊れる: only('ba'),
  見つかる: only('ba'),
  気がつく: only('ba'),
  役に立つ: only('ba'),
  沸く: only('ba'),
  冷める: only('ba'),
  届く: only('ba'),
  乾く: only('ba'),
  汚れる: only('ba'),
  揺れる: only('ba'),
  変わる: only('ba'),
  増える: only('ba'),
  ぬれる: only('ba'),
  間に合う: only('ba'),
  曇る: only('ba'),
  晴れる: only('ba'),
  咲く: only('ba'),
  生まれる: only('ba'),
  降る: only('passive', 'ba'),
  疲れる: only('causative', 'ba'),
  困る: only('causative', 'ba'),
  終わる: only('causative', 'ba'),
  太る: only('causative', 'ba'),
  びっくりする: only('causative', 'ba'),
  喜ぶ: only('passive', 'causative', 'ba'),
  知る: only('passive', 'causative', 'ba'),
  思う: only('passive', 'causative', 'ba', 'prohibitive'),
  怒る: only('passive', 'causative', 'ba', 'prohibitive'),
  間違える: only('passive', 'ba', 'prohibitive'),
  遅れる: only('ba', 'prohibitive'),
  下がる: only('imperative', 'ba'),
  気をつける: only('volitional', 'imperative', 'ba'),
  くれる: only('imperative', 'ba'),
  もらう: except('passive', 'causative'),
  なる: except('passive', 'causative'),
  集まる: except('passive', 'causative'),
  動く: except('passive', 'causative'),
  近づく: except('potential', 'causative'),
  知らせる: except('passive', 'causative'),
  ...Object.fromEntries(
    ['いる', 'あげる', '住む', '習う', '曲がる', '渡る', '泳ぐ', '登る', '戻る', '泊まる', '止まる', '急ぐ', '踊る', '別れる', '慣れる', '出かける', '進む', 'やめる', '通う', 'はく', 'かぶる', '乗り換える', '頑張る']
      .concat(['散歩する', '旅行する', '結婚する', '練習する', '洗濯する', '卒業する', '避難する'])
      .map((w) => [w, except('passive')]),
  ),
  いらっしゃる: only(),
  おっしゃる: only(),
  召し上がる: only(),
  ご覧になる: only(),
  なさる: only(),
  くださる: only(),
  頂く: ['masu', 'te', 'ta', 'dict'],
  伺う: ['masu', 'te', 'ta', 'dict'],
  拝見する: ['masu', 'te', 'ta', 'dict'],
  参る: ['masu', 'dict'],
  おる: ['masu', 'dict'],
  申す: ['masu', 'dict'],
  いたす: ['masu', 'dict'],
  存じる: ['masu', 'dict'],
};

/** 這個動詞練哪幾種形 */
export function formsFor(v: DrillVerb): DrillForm[] {
  return FORMS_OF[`${v.written}:${v.kana}`] ?? FORMS_OF[v.written] ?? DRILL_FORMS;
}

/* ---------------- 正確答案 ---------------- */

/** 這個動詞的某一種形（辭書形就是自己）：寫法和念法 */
export function formOf(v: DrillVerb, form: DrillForm): { written: string; kana: string } {
  if (form === 'dict') return { written: v.written, kana: v.kana };
  // 照寫法變：同樣念 くれる 的 くれる（給我）和 暮れる（天黑），命令形不一樣
  const written = conjugate(v.written, v.group, form);
  // 来る 的漢字念法會變（来ます きます、来ない こない）：念法另外從假名變
  if (isKuru(v)) return { written, kana: conjugate('くる', 3, form) };
  return { written, kana: v.stemK + written.slice(v.stemW.length) };
}

/** 題目：辭書形；練辭書形時是ます形 */
function promptOf(v: DrillVerb, form: DrillForm): { written: string; kana: string } {
  return form === 'dict' ? formOf(v, 'masu') : formOf(v, 'dict');
}

/**
 * 寫法＋念法 → 課文的日文格式（書いて＋かいて → 書《か》いて、乗り換える → 乗《の》り換《か》える）。
 * 漢字一段一段對上念法；對不上時整個詞標一個讀音。
 */
export function withRuby(written: string, kana: string): JaText {
  const parts: string[] = [];
  for (const ch of written) {
    const last = parts[parts.length - 1];
    if (last !== undefined && isKanji(last[0]) === isKanji(ch)) parts[parts.length - 1] = last + ch;
    else parts.push(ch);
  }
  if (!parts.some((p) => isKanji(p[0]))) return written;
  const pattern = parts.map((p) => (isKanji(p[0]) ? '(.+?)' : p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('');
  const m = new RegExp(`^${pattern}$`, 'u').exec(kana);
  if (!m) return `｜${written}《${kana}》`;
  let k = 1;
  return parts.map((p) => (isKanji(p[0]) ? `${p}《${m[k++]}》` : p)).join('');
}

/* ---------------- 錯的選項：學習者真的會犯的錯 ---------------- */

/** 錯的寫法是哪一種錯（答錯時說明用；other 是只看規則就懂的） */
export type Mistake =
  | 'asG1' // 第二類當成第一類（食べって、見らない）
  | 'asG2' // 第一類當成第二類（帰て、帰ない）：假二類最常錯
  | 'masuStem' // ます形去掉ます直接接（書きて、飲みない）
  | 'dictPlus' // 辭書形直接接（書くない、食べるられる）
  | 'dropEnd' // 第一類也去掉最後一個音（書ない）
  | 'iku' // 行く 照一般規則（行いて）
  | 'uToA' // う 結尾的變成 あ（買あない）
  | 'aru' // ある 的ない形（あらない）
  | 'honor' // 敬語動詞照一般規則（いらっしゃります）
  | 'kureru' // くれる 的命令形照一般規則（くれろ）
  | 'double' // 接了兩次（書けられる、書ければ）
  | 'saIre' // 多了 さ（書かさせる）
  | 'rareru' // 第一類的受身形接 られる（書かられる）
  | 'mixSuru' // 第二類接 される（食べされる）
  | 'yoo' // 第一類的意向形接 よう（書こよう）
  | 'spell' // 長音寫成 お（書こお）
  | 'shou' // しよう 寫成 しょう
  | 'naiNa' // 禁止形：ない形＋な（書かないな）
  | 'impNa' // 禁止形：命令形＋な（書けな）
  | 'stemOnly' // 辭書形：只拿掉ます（書き）
  | 'dropSa' // 第二類的使役形少了 さ（食べせる）
  | 'raNuki' // 可能形少了 ら（食べれる）：自己打字時才會出現
  | 'other';

type Wrong = [kana: string, kind: Mistake, rank: number];

/** する（含名詞＋する）的錯：前面接名詞的部分 */
const SURU_WRONG: Record<DrillForm, Wrong[]> = {
  masu: [['すます', 'other', 1], ['すります', 'other', 1], ['するます', 'dictPlus', 2], ['さます', 'other', 3]],
  te: [['すて', 'other', 1], ['すって', 'other', 1], ['しって', 'other', 2], ['するて', 'dictPlus', 3]],
  ta: [['すた', 'other', 1], ['すった', 'other', 1], ['しった', 'other', 2], ['するた', 'dictPlus', 3]],
  nai: [['すない', 'other', 1], ['さない', 'other', 1], ['するない', 'dictPlus', 2], ['すらない', 'other', 3]],
  dict: [['しる', 'other', 1], ['し', 'stemOnly', 2], ['す', 'other', 2]],
  potential: [['しられる', 'other', 1], ['すれる', 'other', 1], ['される', 'other', 3], ['しれる', 'other', 3]],
  passive: [['しられる', 'other', 1], ['さられる', 'other', 2], ['すれる', 'other', 3]],
  causative: [['しさせる', 'other', 1], ['すさせる', 'other', 2], ['すらせる', 'other', 3]],
  volitional: [['すよう', 'other', 1], ['しょう', 'shou', 1], ['しろう', 'other', 2], ['しよお', 'spell', 3]],
  imperative: [['すれ', 'other', 1], ['すろ', 'other', 1], ['しれ', 'other', 2], ['せろ', 'other', 3]],
  ba: [['しれば', 'other', 1], ['するば', 'dictPlus', 1], ['せば', 'other', 2]],
  prohibitive: [['しないな', 'naiNa', 1], ['しろな', 'impNa', 1], ['しるな', 'other', 2]],
};

/** 来る 的錯（念法：きます、こない、くれば 很容易搞混） */
const KURU_WRONG: Record<DrillForm, Wrong[]> = {
  masu: [['くます', 'other', 1], ['くります', 'other', 1], ['こます', 'other', 2], ['くるます', 'dictPlus', 3]],
  te: [['くて', 'other', 1], ['くって', 'other', 1], ['こて', 'other', 2], ['きって', 'other', 3]],
  ta: [['くた', 'other', 1], ['くった', 'other', 1], ['こた', 'other', 2], ['きった', 'other', 3]],
  nai: [['きない', 'other', 1], ['くない', 'other', 1], ['こらない', 'other', 2], ['くらない', 'other', 3]],
  dict: [['きる', 'other', 1], ['こる', 'other', 2], ['き', 'stemOnly', 2]],
  potential: [['きられる', 'other', 1], ['くられる', 'other', 1], ['くれる', 'other', 3]],
  passive: [['きられる', 'other', 1], ['くられる', 'other', 1], ['こされる', 'other', 2]],
  causative: [['きさせる', 'other', 1], ['くさせる', 'other', 1], ['こらせる', 'other', 2]],
  volitional: [['きよう', 'other', 1], ['くよう', 'other', 1], ['こよお', 'spell', 2], ['くろう', 'other', 3]],
  imperative: [['ころ', 'other', 1], ['きろ', 'other', 1], ['くろ', 'other', 2]],
  ba: [['これば', 'other', 1], ['きれば', 'other', 1], ['くるば', 'dictPlus', 2]],
  prohibitive: [['こないな', 'naiNa', 1], ['こいな', 'impNa', 1], ['こるな', 'other', 2]],
};

/** て形的口訣記混了：每一種語尾最常被換成哪幾個（く、ぐ 只差兩點，最容易錯） */
const TE_MIX: Record<string, [string, number][]> = {
  う: [['んで', 2], ['いて', 3]],
  つ: [['んで', 2], ['いて', 3]],
  る: [['んで', 2], ['いて', 3]],
  む: [['って', 2], ['んて', 3]],
  ぶ: [['って', 2], ['んて', 3]],
  ぬ: [['って', 2], ['んて', 3]],
  く: [['いで', 1], ['って', 2], ['んで', 3]],
  ぐ: [['いて', 1], ['って', 2], ['んで', 3]],
  す: [['って', 2], ['しって', 2], ['いて', 3]],
};

/** 辭書形的語尾記混了：て形同一組的（う・つ・る、む・ぶ・ぬ）、只差兩點的（く・ぐ） */
const SAME_ROW: Record<string, [string, number][]> = {
  う: [['る', 3], ['つ', 3]],
  つ: [['る', 3], ['う', 3]],
  る: [['う', 3], ['つ', 3]],
  む: [['ぶ', 3], ['ぬ', 3]],
  ぶ: [['む', 3], ['ぬ', 3]],
  ぬ: [['む', 3], ['ぶ', 3]],
  く: [['ぐ', 2]],
  ぐ: [['く', 2]],
  す: [['ず', 3]],
};

/** い段、え段 → う段：把第二類當成第一類時，ます前面的音換成う段（起きます → 起く、食べます → 食ぶ） */
const TO_U: Record<string, string> = Object.fromEntries(
  [...'いきしちにひみりぎじぢびぴ'].map((c, i) => [c, 'うくすつぬふむるぐずづぶぷ'[i]]).concat(
    [...'えけせてねへめれげぜでべぺ'].map((c, i) => [c, 'うくすつぬふむるぐずづぶぷ'[i]]),
  ),
);

/** て → た、で → だ */
const toTa = (s: string) => s.replace(/て$/, 'た').replace(/で$/, 'だ');

/** 第二類的ます形是い段的（起きます、借ります）和第一類長得一樣：當成第一類時想成的辭書形（起く、借る） */
function godanGuess(v: DrillVerb): string | null {
  const base = v.kana.slice(0, -1);
  const last = base.slice(-1);
  // 只有一個音的（見る、いる）想不出來；改到漢字念法的（寫不出來）之後會拿掉
  if (v.group !== 2 || base.length < 2 || !'いきしちにひみりぎじぢびぴ'.includes(last)) return null;
  return base.slice(0, -1) + TO_U[last];
}

/** 本身就是一個動詞的「〜せる」：見せる、着せる、浴びせる 不當「少了 さ」的錯（意思就是讓別人看、穿、淋） */
const SERU_VERBS = new Set(['みせる', 'きせる', 'あびせる', 'にせる']);

/** 錯的寫法（念法）：rank 越小越常見 */
function wrongs(v: DrillVerb, form: DrillForm): Wrong[] {
  const K = v.kana;
  if (isKuru(v)) return KURU_WRONG[form];
  if (v.group === 3) return SURU_WRONG[form].map(([k, kind, r]) => [K.slice(0, -2) + k, kind, r]);
  const out: Wrong[] = [];
  const add = (kana: string, kind: Mistake, rank: number) => out.push([kana, kind, rank]);
  const e = K.slice(-1);
  const base = K.slice(0, -1);
  const g2 = v.group === 2;
  const fake = isFakeIchidan(K, v.group);
  const honor = isHonorificVerb(K);
  // ます形去掉ます（書き、いらっしゃい）
  const stem = conjugate(K, v.group, 'masu').slice(0, -2);
  const T = (s: string) => (form === 'ta' ? toTa(s) : s);
  // 起きる 當成第一類的 起く 去變：起いて、起かない、起こう…
  const guess = godanGuess(v);
  const asGodan = (f: VerbForm) => guess && add(conjugate(guess, 1, f), 'asG1', 2);
  switch (form) {
    case 'masu':
      if (g2) {
        add(base + 'ります', 'asG1', 1);
        add(K + 'ます', 'dictPlus', 2);
        add(base + 'らます', 'asG1', 3);
      } else if (honor) {
        add(base + 'ります', 'honor', 0);
        add(base + 'ます', 'asG2', 2);
        add(K + 'ます', 'dictPlus', 3);
      } else {
        add(base + 'ます', e === 'る' ? 'asG2' : 'dropEnd', fake ? 1 : e === 'る' ? 2 : 3);
        add(base + A_ROW[e] + 'ます', 'other', 2);
        add(K + 'ます', 'dictPlus', 3);
      }
      break;
    case 'te':
    case 'ta':
      if (g2) {
        add(T(base + 'って'), 'asG1', 1);
        asGodan(form);
        add(T(base + 'りて'), 'asG1', 2);
        add(T(base + 'んで'), 'other', 3);
        add(T(K + 'て'), 'dictPlus', 3);
      } else if (isIku(v)) {
        add(T(base + 'いて'), 'iku', 0);
        add(T(stem + 'て'), 'masuStem', 1);
        add(T(base + 'いで'), 'other', 2);
        add(T(base + 'んで'), 'other', 3);
      } else {
        add(T(stem + 'て'), 'masuStem', 1);
        if (e === 'る') add(T(base + 'て'), 'asG2', fake ? 1 : 2);
        for (const [end, r] of TE_MIX[e]) add(T(base + end), 'other', r);
        add(T(K + 'て'), 'dictPlus', 3);
      }
      break;
    case 'nai':
      if (g2) {
        add(base + 'らない', 'asG1', 1);
        asGodan('nai');
        add(K + 'ない', 'dictPlus', 2);
        add(base + 'りない', 'asG1', 3);
      } else if (K === 'ある') {
        add('あらない', 'aru', 0);
        add('ありない', 'masuStem', 1);
        add('あるない', 'dictPlus', 2);
      } else {
        if (e === 'う') add(base + 'あない', 'uToA', 0);
        add(stem + 'ない', 'masuStem', 1);
        if (e === 'る') add(base + 'ない', 'asG2', fake ? 1 : 2);
        add(K + 'ない', 'dictPlus', 2);
        if (e !== 'る') add(base + 'ない', 'dropEnd', 3);
      }
      break;
    case 'dict':
      if (g2) {
        // 把第二類當成第一類：ます前面的音換成う段（起きます → 起く）。改到漢字的念法時寫不出來，下面會拿掉
        const u = TO_U[base.slice(-1)];
        if (u) add(base.slice(0, -1) + u, 'asG1', 1);
        add(base, 'stemOnly', 2);
        add(base + 'う', 'other', 3);
      } else if (honor) {
        add(base + 'う', 'honor', 1);
        add(stem + 'る', 'asG2', 1);
        add(stem, 'stemOnly', 2);
      } else {
        add(stem + 'る', 'asG2', 1);
        add(stem, 'stemOnly', 2);
        for (const [end, r] of SAME_ROW[e]) add(base + end, 'other', r);
      }
      break;
    case 'potential':
      if (g2) {
        // 不放少了 ら 的 食べれる：口語很常這樣說，當成錯的選項會變成「兩個都對」
        add(K + 'られる', 'dictPlus', 1);
        add(base + 'れられる', 'double', 2);
        add(K + 'れる', 'dictPlus', 3);
      } else {
        add(base + E_ROW[e] + 'られる', 'double', 1);
        if (e === 'る') add(base + 'られる', 'asG2', fake ? 1 : 2);
        add(stem + 'られる', 'masuStem', 2);
        add(K + 'られる', 'dictPlus', 3);
      }
      break;
    case 'passive':
      if (g2) {
        add(base + 'される', 'mixSuru', 1);
        add(K + 'られる', 'dictPlus', 2);
        add(K + 'れる', 'dictPlus', 3);
      } else {
        if (e === 'う') add(base + 'あれる', 'uToA', 0);
        add(base + A_ROW[e] + 'られる', 'rareru', 1);
        add(stem + 'れる', 'masuStem', 2);
        add(K + 'れる', 'dictPlus', 3);
      }
      break;
    case 'causative':
      if (g2) {
        add(base + 'らせる', 'asG1', 1);
        if (!SERU_VERBS.has(base + 'せる')) add(base + 'せる', 'dropSa', 1);
        asGodan('causative');
        add(K + 'させる', 'dictPlus', 2);
      } else {
        if (e === 'う') add(base + 'あせる', 'uToA', 0);
        add(base + A_ROW[e] + 'させる', 'saIre', 1);
        if (e === 'る') add(base + 'させる', 'asG2', fake ? 1 : 2);
        add(stem + 'させる', 'masuStem', 2);
        add(K + 'させる', 'dictPlus', 3);
      }
      break;
    case 'volitional':
      if (g2) {
        add(base + 'ろう', 'asG1', 1);
        asGodan('volitional');
        add(base + 'よお', 'spell', 2);
        add(base + 'おう', 'other', 3);
      } else {
        add(stem + 'よう', 'masuStem', 1);
        add(base + O_ROW[e] + 'よう', 'yoo', 1);
        if (e === 'る') add(base + 'よう', 'asG2', fake ? 1 : 2);
        add(base + O_ROW[e] + 'お', 'spell', 2);
      }
      break;
    case 'imperative':
      if (g2 && formOf(v, 'imperative').kana === base) {
        // くれる → くれ（不是 くれろ）
        add(base + 'ろ', 'kureru', 0);
        add(base + 'れ', 'asG1', 1);
        add(K + 'ろ', 'dictPlus', 3);
      } else if (g2) {
        add(base + 'れ', 'asG1', 1);
        asGodan('imperative');
        add(base + 'れろ', 'double', 2);
        add(K + 'ろ', 'dictPlus', 3);
      } else {
        add(base + E_ROW[e] + 'ろ', 'double', 1);
        add(stem + 'ろ', 'masuStem', 1);
        add(base + 'ろ', e === 'る' ? 'asG2' : 'dropEnd', fake ? 1 : 2);
        add(K + 'ろ', 'dictPlus', 3);
      }
      break;
    case 'ba':
      if (g2) {
        add(K + 'ば', 'dictPlus', 1);
        add(base + 'ば', 'other', 1);
        asGodan('ba');
        add(base + 'れれば', 'double', 2);
      } else {
        add(base + E_ROW[e] + 'れば', 'double', 1);
        add(K + 'ば', 'dictPlus', 1);
        add(stem + 'れば', 'masuStem', 2);
      }
      break;
    case 'prohibitive':
      add(formOf(v, 'nai').kana + 'な', 'naiNa', 1);
      add(formOf(v, 'imperative').kana + 'な', 'impNa', 1);
      add(K + 'ない', 'dictPlus', 2);
      if (!g2) add(stem + 'るな', 'asG2', 3);
      break;
  }
  return out;
}

/** 錯的選項的寫法：漢字的部分照辭書形，接上變錯的結尾（改到漢字念法的寫不出來，不用）；来る 一律寫假名 */
function shownAs(v: DrillVerb, kana: string): string | null {
  if (isKuru(v)) return kana;
  return kana.startsWith(v.stemK) ? v.stemW + kana.slice(v.stemK.length) : null;
}

export interface MistakeForm {
  written: string;
  kana: string;
  kind: Mistake;
  rank: number;
}

const mistakeCache = new Map<string, MistakeForm[]>();

/** 這個動詞這種形常見的錯（不重複、不含正確答案，照常見的程度排） */
export function mistakesFor(v: DrillVerb, form: DrillForm): MistakeForm[] {
  const key = `${verbKey(v)}|${form}`;
  const hit = mistakeCache.get(key);
  if (hit) return hit;
  const right = formOf(v, form).kana;
  const seen = new Set([right]);
  const out: MistakeForm[] = [];
  for (const [kana, kind, rank] of [...wrongs(v, form)].sort((a, b) => a[2] - b[2])) {
    if (seen.has(kana)) continue;
    seen.add(kana);
    // 只剩一個假名的不像一個詞（います → う、します → す）；来る 的 き（ます形去掉ます）例外
    if (kana.length < 2 && !isKuru(v)) continue;
    const written = shownAs(v, kana);
    if (written === null) continue;
    out.push({ written, kana, kind, rank });
  }
  mistakeCache.set(key, out);
  return out;
}

/** 這個動詞可以練這種形：這種形自然、變得出來，也湊得出三個錯的選項 */
export function canDrill(v: DrillVerb, form: DrillForm): boolean {
  if (!formsFor(v).includes(form)) return false;
  try {
    return mistakesFor(v, form).length >= 3;
  } catch {
    // 變不出來（例如 ある 沒有可能形）
    return false;
  }
}

/* ---------------- 題目 ---------------- */

export interface Choice {
  /** 選項上顯示的寫法（来る 寫假名） */
  written: string;
  kana: string;
  ok: boolean;
  kind?: Mistake;
}

export interface Question {
  verb: DrillVerb;
  form: DrillForm;
  /** 題目（辭書形；練辭書形時是ます形），標了讀音 */
  prompt: JaText;
  promptPlain: string;
  promptKana: string;
  answer: { written: string; kana: string; ja: JaText };
  choices: Choice[];
}

function shuffle<T>(list: T[], rand: () => number): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * 出一題：4 個選項（1 個對、3 個常見的錯，打亂順序）。others：載入的全部動詞，
 * 題目寫法一樣的別的動詞（降《お》ります 和 降《ふ》ります）的答案不當錯的選項，免得兩個都對。
 * 湊不出 3 個錯的選項時回傳 null。
 */
export function makeQuestion(v: DrillVerb, form: DrillForm, rand: () => number = Math.random, others: DrillVerb[] = []): Question | null {
  if (!canDrill(v, form)) return null;
  const answer = formOf(v, form);
  const src = promptOf(v, form);
  // 只寫假名的題目（いる）和寫漢字的（要る）不算同一題：題目下面有中文意思，いらない 正是 いる 最常錯的寫法
  const taken = new Set<string>();
  for (const o of others) {
    if (verbKey(o) === verbKey(v)) continue;
    try {
      const p = promptOf(o, form);
      if (p.written !== src.written) continue;
      const a = formOf(o, form);
      taken.add(a.kana);
      taken.add(a.written);
    } catch {
      // 那個動詞沒有這種形
    }
  }
  const pool = mistakesFor(v, form).filter((m) => !taken.has(m.kana) && !taken.has(m.written));
  if (pool.length < 3) return null;
  // 同樣常見的錯先打亂再照常見的程度排（排序不改變同一級的順序），取前三個
  const picked = shuffle(pool, rand)
    .sort((a, b) => a.rank - b.rank)
    .slice(0, 3);
  const right: Choice = { written: isKuru(v) ? answer.kana : answer.written, kana: answer.kana, ok: true };
  const choices = shuffle([right, ...picked.map((m): Choice => ({ written: m.written, kana: m.kana, ok: false, kind: m.kind }))], rand);
  return {
    verb: v,
    form,
    prompt: withRuby(src.written, src.kana),
    promptPlain: src.written,
    promptKana: src.kana,
    answer: { ...answer, ja: withRuby(answer.written, answer.kana) },
    choices,
  };
}

/** 一輪幾題 */
export const ROUND_SIZE = 10;

const TE_GROUP: Record<string, string> = { う: 'う・つ・る', つ: 'う・つ・る', る: 'う・つ・る', む: 'む・ぶ・ぬ', ぶ: 'む・ぶ・ぬ', ぬ: 'む・ぶ・ぬ', く: 'く', ぐ: 'ぐ', す: 'す' };

/** 規則一樣的動詞算一組（て形：う・つ・る、む・ぶ・ぬ、く、ぐ、す；其他的形：う 結尾、假二類、第二類…） */
function ruleGroup(v: DrillVerb, form: DrillForm): string {
  if (v.group !== 1) return `g${v.group}`;
  if (isFakeIchidan(v.kana, 1)) return 'fake';
  const e = v.kana.slice(-1);
  if (form === 'te' || form === 'ta') return TE_GROUP[e];
  return e === 'う' ? 'u' : 'g1';
}

/** 出題順序：每一組各拿一個輪流排（一輪裡各種規則都出到，不會整輪都是第一類的 〜る） */
function verbOrder(verbs: DrillVerb[], form: DrillForm, rand: () => number): DrillVerb[] {
  const groups = new Map<string, DrillVerb[]>();
  for (const v of shuffle(verbs, rand)) {
    const k = ruleGroup(v, form);
    const g = groups.get(k);
    if (g) g.push(v);
    else groups.set(k, [v]);
  }
  const lists = shuffle([...groups.values()], rand);
  const out: DrillVerb[] = [];
  for (let i = 0; out.length < verbs.length; i++) for (const l of lists) if (l[i]) out.push(l[i]);
  return out;
}

/**
 * 出一輪：選的形輪流出（一輪 n 題），每一種形的動詞照規則分組輪流出、一輪裡不重複（動詞不夠時才重複，也不會連續兩題一樣）。
 */
export function buildRound(forms: DrillForm[], pool: VerbPool, rand: () => number = Math.random, n = ROUND_SIZE): Question[] {
  const queues = new Map<DrillForm, DrillVerb[]>();
  for (const f of forms) {
    const { verbs } = formVerbs(pool, f);
    if (verbs.length) queues.set(f, verbOrder(verbs, f, rand));
  }
  const usable = shuffle([...queues.keys()], rand);
  if (!usable.length) return [];
  const slots = shuffle(Array.from({ length: n }, (_, i) => usable[i % usable.length]), rand);
  const used = new Set<string>();
  const out: Question[] = [];
  for (const f of slots) {
    const q = queues.get(f)!;
    const prev = out[out.length - 1]?.verb;
    let made: Question | null = null;
    // 先找這一輪還沒出過的動詞；都出過了，找和上一題不一樣的
    for (const fresh of [true, false]) {
      for (let t = 0; t < q.length && !made; t++) {
        const v = q.shift()!;
        q.push(v);
        if (fresh ? used.has(verbKey(v)) : prev && verbKey(v) === verbKey(prev) && q.length > 1) continue;
        made = makeQuestion(v, f, rand, pool.all);
      }
      if (made) break;
    }
    if (!made) continue;
    used.add(verbKey(made.verb));
    out.push(made);
  }
  return out;
}

/** 只練答錯的：同樣的動詞和形，選項重新打亂（順序也打亂） */
export function retryRound(wrong: Question[], pool: VerbPool, rand: () => number = Math.random): Question[] {
  return shuffle(wrong, rand).map((q) => makeQuestion(q.verb, q.form, rand, pool.all) ?? q);
}

/* ---------------- 規則說明 ---------------- */

const SURU_RULE: Record<DrillForm, Inline> = {
  masu: '{{する}} → {{します}}',
  te: '{{する}} → {{して}}',
  ta: '{{する}} → {{した}}',
  nai: '{{する}} → {{しない}}',
  dict: '{{します}} → {{する}}',
  potential: '{{する}} → {{できる}}',
  passive: '{{する}} → {{される}}',
  causative: '{{する}} → {{させる}}',
  volitional: '{{する}} → {{しよう}}',
  imperative: '{{する}} → {{しろ}}',
  ba: '{{する}} → {{すれば}}',
  prohibitive: '{{する}} → {{するな}}',
};

const KURU_RULE: Record<DrillForm, Inline> = {
  masu: '{{来《く》る}} → {{来《き》ます}}',
  te: '{{来《く》る}} → {{来《き》て}}',
  ta: '{{来《く》る}} → {{来《き》た}}',
  nai: '{{来《く》る}} → {{来《こ》ない}}',
  dict: '{{来《き》ます}} → {{来《く》る}}',
  potential: '{{来《く》る}} → {{来《こ》られる}}',
  passive: '{{来《く》る}} → {{来《こ》られる}}',
  causative: '{{来《く》る}} → {{来《こ》させる}}',
  volitional: '{{来《く》る}} → {{来《こ》よう}}',
  imperative: '{{来《く》る}} → {{来《こ》い}}',
  ba: '{{来《く》る}} → {{来《く》れば}}',
  prohibitive: '{{来《く》る}} → {{来《く》るな}}',
};

const G2_RULE: Record<DrillForm, Inline> = {
  masu: '第二類：去掉 {{る}}，加 {{ます}}。',
  te: '第二類：去掉 {{る}}，加 {{て}}。',
  ta: '第二類：去掉 {{る}}，加 {{た}}。',
  nai: '第二類：去掉 {{る}}，加 {{ない}}。',
  dict: '第二類：拿掉 {{ます}}，加 {{る}}。',
  potential: '第二類：去掉 {{る}}，加 {{られる}}。',
  passive: '第二類：去掉 {{る}}，加 {{られる}}（和可能形一樣）。',
  causative: '第二類：去掉 {{る}}，加 {{させる}}。',
  volitional: '第二類：去掉 {{る}}，加 {{よう}}。',
  imperative: '第二類：{{る}} 換成 {{ろ}}。',
  ba: '第二類：去掉 {{る}}，加 {{れば}}。',
  prohibitive: '辭書形直接加 {{な}}。',
};

/** 第一類：最後一個音換到哪一段、加什麼 */
function g1Rule(v: DrillVerb, form: DrillForm): Inline {
  const e = v.kana.slice(-1);
  const swap = (row: Record<string, string>, add: string) =>
    `第一類：最後的 {{${e}}} 換成 {{${row[e]}}}${e === 'う' && row === A_ROW ? '（不是 {{あ}}）' : ''}${add ? `，加 {{${add}}}` : ''}。`;
  switch (form) {
    case 'masu':
      return isHonorificVerb(v.kana) ? `敬語動詞的ます形是〜{{います}}，不是〜{{ります}}。` : swap(I_ROW, 'ます');
    case 'te':
    case 'ta': {
      const end = form === 'te' ? TE_END[e] : toTa(TE_END[e]);
      if (isIku(v)) return form === 'te' ? '例外：{{行《い》く}} → {{行《い》って}}（不是 {{行《い》いて}}）。' : '例外：{{行《い》く}} → {{行《い》った}}（不是 {{行《い》いた}}）。';
      const iku = e === 'く' ? `（例外：{{行《い》く}} → {{行《い》${form === 'te' ? 'って' : 'った'}}}）` : '';
      return `第一類：{{${TE_GROUP[e]}}} → {{${end}}}${iku}。`;
    }
    case 'nai':
      return v.kana === 'ある' ? '例外：{{ある}} → {{ない}}（不是 {{あらない}}）。' : swap(A_ROW, 'ない');
    case 'dict':
      return isHonorificVerb(v.kana)
        ? '敬語動詞的ます形是〜{{います}}，辭書形是〜{{る}}。'
        : `第一類：{{ます}} 前面的 {{${I_ROW[e]}}} 換成 {{${e}}}。`;
    case 'potential':
      return swap(E_ROW, 'る');
    case 'passive':
      return swap(A_ROW, 'れる');
    case 'causative':
      return swap(A_ROW, 'せる');
    case 'volitional':
      return swap(O_ROW, 'う');
    case 'imperative':
      return swap(E_ROW, '');
    case 'ba':
      return swap(E_ROW, 'ば');
    case 'prohibitive':
      return '辭書形直接加 {{な}}。';
  }
}

/** 假二類要不要提醒：ば形、禁止形照第一類和第二類變都一樣，不用 */
const FAKE_MATTERS = new Set<DrillForm>(['masu', 'te', 'ta', 'nai', 'dict', 'potential', 'causative', 'volitional', 'imperative']);

/** 答完顯示的規則（例如「第一類：く → いて（例外：行く → 行って）」） */
export function ruleOf(v: DrillVerb, form: DrillForm): Inline {
  if (isKuru(v)) return `第三類，念法要背：${KURU_RULE[form]}。`;
  if (v.group === 3) return `第三類，直接背：${SURU_RULE[form]}${v.kana === 'する' ? '' : '（名詞＋{{する}} 也一樣）'}。`;
  if (v.group === 2) {
    if (form === 'imperative' && formOf(v, 'imperative').kana === v.kana.slice(0, -1)) return '例外：{{くれる}} → {{くれ}}（不是 {{くれろ}}）。';
    return G2_RULE[form];
  }
  const fake = isFakeIchidan(v.kana, 1) && FAKE_MATTERS.has(form) ? `{{${withRuby(v.written, v.kana)}}} 看起來像第二類，其實是第一類（假二類）。` : '';
  return fake + g1Rule(v, form);
}

/** 規則速查（頁面旁邊的「規則」）：[類別, 怎麼變]，例子都是 conjugate 變得出來的（測試會核對） */
/**
 * 念題目、答案的字串：照課文單字的念法（wordSay：讀音是 は、へ 開頭又有漢字的念漢字，例如 走らない、拝見します，
 * 免得語音把開頭的 は 當成助詞念成 wa）；只有假名、又是 は、へ 開頭的（はこう）把開頭換成片假名。
 */
export function verbSpeech(ja: JaText): string {
  const s = wordSay(ja);
  return /^[はへ]/.test(s) ? (s[0] === 'は' ? 'ハ' : 'ヘ') + s.slice(1) : s;
}

export const RULE_SHEET: Record<DrillForm, [string, Inline][]> = {
  masu: [
    ['第一類', '最後的う段音換成い段，加 {{ます}}：{{書《か》く}} → {{書《か》きます}}'],
    ['第二類', '去掉 {{る}}，加 {{ます}}：{{食《た》べる}} → {{食《た》べます}}'],
    ['第三類', '{{する}} → {{します}}、{{来《く》る}} → {{来《き》ます}}'],
  ],
  te: [
    ['第一類', '{{う・つ・る}} → {{って}}　{{む・ぶ・ぬ}} → {{んで}}'],
    ['', '{{く}} → {{いて}}　{{ぐ}} → {{いで}}　{{す}} → {{して}}'],
    ['例外', '{{行《い》く}} → {{行《い》って}}'],
    ['第二類', '去掉 {{る}}，加 {{て}}：{{食《た》べる}} → {{食《た》べて}}'],
    ['第三類', '{{する}} → {{して}}、{{来《く》る}} → {{来《き》て}}'],
  ],
  nai: [
    ['第一類', '最後的う段音換成あ段，加 {{ない}}：{{書《か》く}} → {{書《か》かない}}'],
    ['', '{{う}} 結尾的變成 {{わ}}：{{買《か》う}} → {{買《か》わない}}'],
    ['例外', '{{ある}} → {{ない}}'],
    ['第二類', '去掉 {{る}}，加 {{ない}}：{{食《た》べる}} → {{食《た》べない}}'],
    ['第三類', '{{する}} → {{しない}}、{{来《く》る}} → {{来《こ》ない}}'],
  ],
  dict: [
    ['第一類', '{{ます}} 前面的い段音換成う段：{{書《か》きます}} → {{書《か》く}}'],
    ['第二類', '拿掉 {{ます}}，加 {{る}}：{{食《た》べます}} → {{食《た》べる}}'],
    ['第三類', '{{します}} → {{する}}、{{来《き》ます}} → {{来《く》る}}'],
  ],
  ta: [
    ['第一類', '{{う・つ・る}} → {{った}}　{{む・ぶ・ぬ}} → {{んだ}}'],
    ['', '{{く}} → {{いた}}　{{ぐ}} → {{いだ}}　{{す}} → {{した}}'],
    ['例外', '{{行《い》く}} → {{行《い》った}}'],
    ['第二類', '去掉 {{る}}，加 {{た}}：{{食《た》べる}} → {{食《た》べた}}'],
    ['第三類', '{{する}} → {{した}}、{{来《く》る}} → {{来《き》た}}'],
  ],
  potential: [
    ['第一類', '最後的う段音換成え段，加 {{る}}：{{書《か》く}} → {{書《か》ける}}'],
    ['第二類', '去掉 {{る}}，加 {{られる}}：{{食《た》べる}} → {{食《た》べられる}}'],
    ['第三類', '{{する}} → {{できる}}、{{来《く》る}} → {{来《こ》られる}}'],
  ],
  volitional: [
    ['第一類', '最後的う段音換成お段，加 {{う}}：{{書《か》く}} → {{書《か》こう}}'],
    ['第二類', '去掉 {{る}}，加 {{よう}}：{{食《た》べる}} → {{食《た》べよう}}'],
    ['第三類', '{{する}} → {{しよう}}、{{来《く》る}} → {{来《こ》よう}}'],
  ],
  passive: [
    ['第一類', '最後的う段音換成あ段，加 {{れる}}：{{書《か》く}} → {{書《か》かれる}}'],
    ['', '{{う}} 結尾的變成 {{わ}}：{{言《い》う}} → {{言《い》われる}}'],
    ['第二類', '去掉 {{る}}，加 {{られる}}：{{食《た》べる}} → {{食《た》べられる}}'],
    ['第三類', '{{する}} → {{される}}、{{来《く》る}} → {{来《こ》られる}}'],
  ],
  ba: [
    ['第一類', '最後的う段音換成え段，加 {{ば}}：{{書《か》く}} → {{書《か》けば}}'],
    ['第二類', '去掉 {{る}}，加 {{れば}}：{{食《た》べる}} → {{食《た》べれば}}'],
    ['第三類', '{{する}} → {{すれば}}、{{来《く》る}} → {{来《く》れば}}'],
  ],
  imperative: [
    ['第一類', '最後的う段音換成え段：{{書《か》く}} → {{書《か》け}}'],
    ['第二類', '{{る}} 換成 {{ろ}}：{{食《た》べる}} → {{食《た》べろ}}（例外：{{くれる}} → {{くれ}}）'],
    ['第三類', '{{する}} → {{しろ}}、{{来《く》る}} → {{来《こ》い}}'],
  ],
  prohibitive: [['全部', '辭書形加 {{な}}：{{書《か》く}} → {{書《か》くな}}、{{する}} → {{するな}}、{{来《く》る}} → {{来《く》るな}}']],
  causative: [
    ['第一類', '最後的う段音換成あ段，加 {{せる}}：{{書《か》く}} → {{書《か》かせる}}'],
    ['', '{{う}} 結尾的變成 {{わ}}：{{買《か》う}} → {{買《か》わせる}}'],
    ['第二類', '去掉 {{る}}，加 {{させる}}：{{食《た》べる}} → {{食《た》べさせる}}'],
    ['第三類', '{{する}} → {{させる}}、{{来《く》る}} → {{来《こ》させる}}'],
  ],
};

/** 假二類：看起來像第二類的第一類（規則速查最後提醒） */
export const FAKE_ICHIDAN_NOTE: Inline =
  '**假二類**：{{帰《かえ》る}}、{{入《はい》る}}、{{知《し》る}}、{{走《はし》る}}、{{切《き》る}}、{{要《い》る}} 看起來像第二類，其實是第一類。';

/** 提示：第幾類 */
export function hintOf(v: DrillVerb): string {
  if (v.group === 3) return '第三類（する・来る）';
  if (v.group === 2) return '第二類';
  if (isFakeIchidan(v.kana, 1)) return '第一類（看起來像第二類的「假二類」）';
  if (isHonorificVerb(v.kana)) return '第一類（敬語動詞）';
  return '第一類';
}

/** 選錯（或打錯）的時候，為什麼錯（只看規則就懂的回傳 null） */
export function whyWrong(q: Question, kind: Mistake | undefined): Inline | null {
  const v = q.verb;
  const dict = withRuby(v.written, v.kana);
  switch (kind) {
    case 'asG1':
      return `{{${dict}}} 是第二類，不能照第一類變。`;
    case 'asG2':
      // 假二類：下面的規則已經寫了「看起來像第二類，其實是第一類」
      return isFakeIchidan(v.kana, v.group) ? null : `{{${dict}}} 是第一類，不能照第二類變。`;
    case 'masuStem': {
      const masu = formOf(v, 'masu');
      return q.form === 'dict' ? null : `第一類不能把ます形（{{${withRuby(masu.written, masu.kana)}}}）的 {{ます}} 直接換掉。`;
    }
    case 'dictPlus':
      // 禁止形本來就是辭書形＋な：錯的是接了 ない（否定）
      return q.form === 'prohibitive' ? '禁止形是辭書形＋{{な}}，不是＋{{ない}}（{{ない}} 是否定）。' : '不能直接接在辭書形後面。';
    case 'dropEnd':
      return '只有第二類是去掉最後的 {{る}}；第一類要換最後一個音。';
    case 'iku':
      return null;
    case 'uToA':
      return '{{う}} 結尾的要變成 {{わ}}，不是 {{あ}}。';
    case 'aru':
      return null;
    case 'honor':
      return q.form === 'dict' ? '敬語動詞的辭書形是〜{{る}}，不是〜{{う}}。' : `{{${dict}}} 是敬語動詞：ます形是〜{{います}}。`;
    case 'kureru':
      return null;
    case 'double':
      return q.form === 'potential'
        ? '第一類的可能形是え段＋{{る}}，不用再加 {{られる}}。'
        : q.form === 'ba'
          ? '{{ば}} 前面只要一個え段的音，不用再加 {{れ}}。'
          : q.form === 'imperative'
            ? (v.group === 1 ? '第一類的命令形就是え段的音，不用再加 {{ろ}}。' : '第二類只要把 {{る}} 換成 {{ろ}}。')
            : '接了兩次。';
    case 'saIre':
      return '第一類是あ段＋{{せる}}，中間不加 {{さ}}。';
    case 'rareru':
      return '第一類是あ段＋{{れる}}，不是 {{られる}}。';
    case 'mixSuru':
      return '{{される}} 是 {{する}} 的受身形；第二類是去掉 {{る}} 加 {{られる}}。';
    case 'yoo':
      return '第一類是お段＋{{う}}，不接 {{よう}}。';
    case 'spell':
      return '拉長的音寫成 {{う}}，不寫 {{お}}。';
    case 'shou':
      return '{{しよう}} 是 {{し}}・{{よ}}・{{う}} 三拍，不是 {{しょう}}。';
    case 'naiNa':
      return '禁止形是辭書形＋{{な}}，不是ない形＋{{な}}。';
    case 'impNa':
      return '禁止形是辭書形＋{{な}}，不是命令形＋{{な}}。';
    case 'stemOnly':
      return '這只是把 {{ます}} 拿掉，還要變回辭書形。';
    case 'dropSa':
      return '第二類要加 {{させる}}，不是 {{せる}}。';
    case 'raNuki':
      return `口語常說少了 {{ら}} 的說法，課文和考試用 {{${q.answer.ja}}}。`;
    default:
      return null;
  }
}

/* ---------------- 自己打字 ---------------- */

/** 打的答案整理一下再比對：全形半形、空白、句號；片假名當平假名 */
export function normalizeTyped(s: string): string {
  return toHiragana(
    s
      .normalize('NFKC')
      .replace(/\s+/g, '')
      .replace(/[。．.、，,！!？?]+$/u, ''),
  );
}

export type Typed =
  | { status: 'right' }
  | { status: 'wrong'; kind?: Mistake; other?: DrillForm[] }
  /** 沒有打字、打了英文字母：不算答錯，請他用平假名打 */
  | { status: 'invalid'; reason: 'empty' | 'latin' };

/** 對答案：平假名、漢字寫法都算對 */
export function checkTyped(q: Question, input: string): Typed {
  const t = normalizeTyped(input);
  if (!t) return { status: 'invalid', reason: 'empty' };
  if (/[a-z]/i.test(t)) return { status: 'invalid', reason: 'latin' };
  const is = (f: { kana: string; written: string }) => normalizeTyped(f.kana) === t || normalizeTyped(f.written) === t;
  if (is(q.answer)) return { status: 'right' };
  const v = q.verb;
  // 可能形少了 ら（食べれる、来れる）：口語常聽到，課文用 られる
  if (q.form === 'potential' && (v.group === 2 || isKuru(v))) {
    const ra = { kana: q.answer.kana.replace(/られる$/, 'れる'), written: q.answer.written.replace(/られる$/, 'れる') };
    if (is(ra)) return { status: 'wrong', kind: 'raNuki' };
  }
  const m = mistakesFor(v, q.form).find(is);
  if (m) return { status: 'wrong', kind: m.kind };
  // 寫成了別的形（て形題寫了た形、辭書形題寫了ます形、沒有變）
  const other = DRILL_FORMS.filter((f) => {
    if (f === q.form) return false;
    try {
      return is(formOf(v, f));
    } catch {
      return false;
    }
  });
  return other.length ? { status: 'wrong', other } : { status: 'wrong' };
}
