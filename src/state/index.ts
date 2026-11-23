import { createStore, isObj, num, bool, str, oneOf, onStorageFull, plainKey, readJSON, removeKey, storageReadable, tryWriteJSON } from './store';
import { clockState, clockStore, noteClock } from './clock';
import { SEION_CELLS } from '../data/kana';
import { isCardId } from '../data/vocab/meta';
import { pullBack, type CardState } from '../lib/srs';
import { EARLIEST_TIME, studyDayKey } from '../lib/date';
import { LESSON_META } from '../data/lessons/meta';

/*
 * 每一類紀錄的 normalize 只修正「認得、但格式不對」的欄位，不認得的欄位原樣留著：
 * 比較新版的網站加了欄位（新的練習種類、新的設定、卡片多記的值）以後，舊版的網站（快取的離線版、
 * 還開著沒重新整理的分頁）記一次紀錄、把整份寫回去時，才不會把新版的欄位刪掉。
 * 修改紀錄的函式也一樣，用 { ...原本的, 改的欄位 } 改，不重新組一個只有認得欄位的物件。
 * 一筆一筆的紀錄（卡片、學習日、假名…）照舊檢查 key 和值的形狀，壞掉的那一筆不收。
 */

/* ---------------- 設定 ---------------- */
export type ThemePref = 'system' | 'light' | 'dark';
export type TutorLevel = 'kana' | 'n5' | 'n4';
export const MODEL_IDS = ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5'] as const;
export type ModelId = (typeof MODEL_IDS)[number];

export interface Settings {
  theme: ThemePref;
  /** 慢速發音 */
  slow: boolean;
  /** 指定的日文語音（空字串 = 自動挑選） */
  voiceURI: string;
  /** 單字卡顯示羅馬拼音 */
  showRomaji: boolean;
  /** 單字卡翻到下一張時自動念 */
  autoplay: boolean;
  /** 每天新單字上限 */
  newPerDay: number;
  /**
   * 每天最多複習幾張到期的複習卡（0 = 不限）。很久沒開、到期的卡片很多時，今天先複習這些，其餘的之後幾天陸續出現；
   * 學習中的卡片、新卡不算在內
   */
  reviewPerDay: number;
  model: ModelId;
  tutorLevel: TutorLevel | 'auto';
  showTranslation: boolean;
  showReading: boolean;
  /** 每天提醒的時間（HH:MM），產生行事曆提醒用 */
  remindAt: string;
}

const defaultSettings = (): Settings => ({
  theme: 'system',
  slow: false,
  voiceURI: '',
  showRomaji: true,
  // 以前「自動發音」另外存在 nk.autoplay（沒有放進備份）：還沒有新設定時沿用舊的
  autoplay: readJSON('nk.autoplay') !== false,
  newPerDay: 10,
  reviewPerDay: 100,
  model: 'claude-sonnet-5-5',
  tutorLevel: 'auto',
  showTranslation: true,
  showReading: true,
  remindAt: '20:30',
});

export const settingsStore = createStore<Settings>('nk.settings', defaultSettings, (raw) => {
  const d = defaultSettings();
  if (!isObj(raw)) return d;
  const review = num(raw.reviewPerDay, d.reviewPerDay);
  return {
    ...raw,
    theme: oneOf(raw.theme, ['system', 'light', 'dark'] as const, d.theme),
    slow: bool(raw.slow, d.slow),
    voiceURI: str(raw.voiceURI, d.voiceURI),
    showRomaji: bool(raw.showRomaji, d.showRomaji),
    autoplay: bool(raw.autoplay, d.autoplay),
    newPerDay: Math.min(50, Math.max(0, Math.round(num(raw.newPerDay, d.newPerDay)))),
    // 沒有這個設定（以前的紀錄、舊的備份）就用預設的 100 張
    reviewPerDay: review >= 0 ? Math.min(9999, Math.round(review)) : d.reviewPerDay,
    model: oneOf(raw.model, MODEL_IDS, d.model),
    tutorLevel: oneOf(raw.tutorLevel, ['auto', 'kana', 'n5', 'n4'] as const, d.tutorLevel),
    showTranslation: bool(raw.showTranslation, d.showTranslation),
    showReading: bool(raw.showReading, d.showReading),
    remindAt: typeof raw.remindAt === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(raw.remindAt) ? raw.remindAt : d.remindAt,
  };
});

/** 每天新卡的選項（單字頁和設定頁共用） */
export const NEW_PER_DAY_OPTIONS = [0, 5, 10, 15, 20, 30, 50];
/** 每天最多複習的選項（0 = 不限） */
export const REVIEW_PER_DAY_OPTIONS = [50, 100, 200, 0];

export function updateSettings(patch: Partial<Settings>) {
  settingsStore.set((s) => ({ ...s, ...patch }));
  // 自動發音改存在設定裡了：舊的那一份用不到，拿掉才不會在匯入舊備份時又被沿用
  if ('autoplay' in patch) removeKey('nk.autoplay');
}

/* ---------------- API 金鑰（只存在這個瀏覽器，不會匯出） ---------------- */
export const apiKeyStore = createStore<string>('nk.apiKey', () => '', (raw) => (typeof raw === 'string' ? raw : ''));

/* ---------------- 假名測驗紀錄 ---------------- */
export interface KanaStat {
  /** 答對 */
  c: number;
  /** 答錯 */
  w: number;
  /** 目前連對 */
  s: number;
  /** 最後作答時間 */
  t: number;
}
export type KanaStats = Record<string, KanaStat>;

export const kanaStore = createStore<KanaStats>('nk.kana', () => ({}), (raw) => {
  const out: KanaStats = {};
  if (!isObj(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (!/^[hk]:./u.test(k) || !isObj(v)) continue;
    out[k] = { ...v, c: num(v.c), w: num(v.w), s: num(v.s), t: num(v.t) };
  }
  return out;
});

export function recordKana(key: string, ok: boolean) {
  kanaStore.set((all) => {
    const e = all[key] ?? { c: 0, w: 0, s: 0, t: 0 };
    const next: KanaStat = ok ? { ...e, c: e.c + 1, s: e.s + 1, t: Date.now() } : { ...e, w: e.w + 1, s: 0, t: Date.now() };
    return { ...all, [key]: next };
  });
  snapshotKana();
  logActivity('kana');
}

/* ---------------- 每天的假名熟悉度（學習紀錄頁的進步曲線用） ---------------- */
/** 學習日 → 那天結束時熟悉的平假名、片假名（清音 46 個）數量 */
export type KanaDays = Record<string, { h: number; k: number }>;

export const kanaDaysStore = createStore<KanaDays>('nk.kanaDays', () => ({}), (raw) => {
  const out: KanaDays = {};
  if (!isObj(raw)) return out;
  for (const [k, v] of Object.entries(raw)) if (/^\d{4}-\d{2}-\d{2}$/.test(k) && isObj(v)) out[k] = { ...v, h: num(v.h), k: num(v.k) };
  return out;
});

/**
 * 記下今天目前的熟悉數量（每次作答後更新，留下當天最後的數字）。
 * 學習紀錄頁打開時也會記一次：更新前就練過的人，曲線從今天的數字開始。
 */
export function snapshotKana() {
  // 手機時間在 2026 年以前（一定錯了）：不知道是哪一天，先不記（和學習日曆一樣，見 logActivity）
  if (Date.now() < EARLIEST_TIME) return;
  const stats = kanaStore.get();
  if (!Object.keys(stats).length) return;
  const count = (script: 'h' | 'k') => SEION_CELLS.filter((c) => kanaLevel(stats, `${script}:${c[script]}`) === 2).length;
  const day = studyDayKey(Date.now());
  const h = count('h');
  const k = count('k');
  const prev = kanaDaysStore.get()[day];
  if (prev && prev.h === h && prev.k === k) return;
  kanaDaysStore.set((d) => ({ ...d, [day]: { ...d[day], h, k } }));
}

/** 清除假名測驗紀錄：連同學習紀錄頁的假名曲線一起清掉，曲線才不會停在舊的數字 */
export function resetKanaProgress() {
  kanaStore.reset();
  kanaDaysStore.reset();
}

/** 0 = 還沒練，1 = 練習中，2 = 熟悉（連對 3 次） */
export function kanaLevel(stats: KanaStats, key: string): 0 | 1 | 2 {
  const e = stats[key];
  if (!e || e.c + e.w === 0) return 0;
  return e.s >= 3 ? 2 : 1;
}

/* ---------------- 課程進度 ---------------- */
export interface LessonProgress {
  /** 完成的課 → 完成時間 */
  done: Record<string, number>;
  /** 作業勾選，key = 課次:第幾項 */
  hw: Record<string, boolean>;
  /** 每一課第一次完成的時間：取消完成時留著，再勾回去沿用原本的日期，學習日曆也不會多記一課 */
  first?: Record<string, number>;
}

export const lessonStore = createStore<LessonProgress>('nk.lessons', () => ({ done: {}, hw: {} }), (raw) => {
  if (!isObj(raw)) return { done: {}, hw: {} };
  const out: LessonProgress = { ...raw, done: {}, hw: {} };
  // 課次一定是正整數（壞掉或手改過的備份裡的 abc、0 不收）；比現在的課多的課次留著，換到新版的網站還用得到
  if (isObj(raw.done)) for (const [k, v] of Object.entries(raw.done)) if (typeof v === 'number' && /^[1-9]\d*$/.test(k)) out.done[k] = v;
  if (isObj(raw.hw)) for (const [k, v] of Object.entries(raw.hw)) if (v === true && plainKey(k)) out.hw[k] = true;
  const first: Record<string, number> = {};
  if (isObj(raw.first)) for (const [k, v] of Object.entries(raw.first)) if (typeof v === 'number' && /^[1-9]\d*$/.test(k)) first[k] = v;
  if (Object.keys(first).length) out.first = first;
  else delete out.first;
  return out;
});

export function setLessonDone(id: number, done: boolean) {
  let firstTime = false;
  lessonStore.set((p) => {
    if (!!p.done[id] === done) return p;
    const first = { ...p.first };
    const already = first[id] ?? p.done[id];
    const next = { ...p.done };
    // 手機時間在 2026 年以前（一定錯了）：記成上次用這個網站的時間，課程進度才不會出現 2000 年完成的課
    const t = Date.now();
    if (done) next[id] = already ?? (t < EARLIEST_TIME ? Math.max(clockStore.get(), EARLIEST_TIME) : t);
    else {
      if (already) first[id] = already;
      delete next[id];
    }
    firstTime = done && !already;
    return { ...p, done: next, ...(Object.keys(first).length ? { first } : {}) };
  });
  // 第一次完成才算一次學習（取消再勾回去不重複記）
  if (firstTime) logActivity('lesson');
}

export function setHomework(key: string, value: boolean) {
  lessonStore.set((p) => {
    const hw = { ...p.hw };
    if (value) hw[key] = true;
    else delete hw[key];
    return { ...p, hw };
  });
}

/* ---------------- 手寫紀錄 ---------------- */
export interface WritingStat {
  /** 描字完成次數 */
  n: number;
  /** 默寫（不看字）完成次數 */
  recall: number;
  /** 最近一次的錯誤筆數 */
  lastMistakes: number;
  t: number;
}
export type WritingStats = Record<string, WritingStat>;

export const writingStore = createStore<WritingStats>('nk.writing', () => ({}), (raw) => {
  const out: WritingStats = {};
  if (!isObj(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (!isObj(v) || !plainKey(k)) continue;
    out[k] = { ...v, n: num(v.n), recall: num(v.recall), lastMistakes: num(v.lastMistakes), t: num(v.t) };
  }
  return out;
});

export function recordWriting(ch: string, mode: 'trace' | 'recall', mistakes: number) {
  writingStore.set((all) => {
    const e = all[ch] ?? { n: 0, recall: 0, lastMistakes: 0, t: 0 };
    return {
      ...all,
      [ch]: {
        ...e,
        n: e.n + (mode === 'trace' ? 1 : 0),
        recall: e.recall + (mode === 'recall' ? 1 : 0),
        lastMistakes: mistakes,
        t: Date.now(),
      },
    };
  });
  logActivity('writing');
}

/* ---------------- 單字卡 ---------------- */
export interface SrsDay {
  /** 作答次數（含新卡和學習中的卡片） */
  reviews: number;
  /** 學了幾張新卡 */
  fresh: number;
  /** 到期複習（已經學會、間隔一天以上的卡片）的次數；每天的複習上限照這個算 */
  rev: number;
  /** 其中按「忘記了」的次數（算「記得的比例」用） */
  forgot: number;
}

export interface SrsData {
  cards: Record<string, CardState>;
  /** 每個學習日的作答紀錄 */
  days: Record<string, SrsDay>;
}

export const srsStore = createStore<SrsData>('nk.srs', () => ({ cards: {}, days: {} }), (raw) => {
  if (!isObj(raw)) return { cards: {}, days: {} };
  const out: SrsData = { ...raw, cards: {}, days: {} };
  if (isObj(raw.cards)) {
    for (const [id, v] of Object.entries(raw.cards)) {
      // 沒有到期時間的卡片不收：補成 0 的話，下次按「記得」會被排到十年後
      if (!isObj(v) || typeof v.due !== 'number' || !Number.isFinite(v.due) || !plainKey(id)) continue;
      const reps = num(v.reps);
      out.cards[id] = {
        ...v,
        due: v.due,
        ivl: num(v.ivl),
        ease: num(v.ease, 2.5),
        reps,
        lapses: num(v.lapses),
        // 沒有記到學習階段：複習過的卡片當成已經畢業的複習卡
        step: num(v.step, reps > 0 ? -1 : 0),
        last: num(v.last),
      };
    }
  }
  if (isObj(raw.days)) {
    for (const [k, v] of Object.entries(raw.days)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(k) && isObj(v)) out.days[k] = { ...v, reviews: num(v.reviews), fresh: num(v.fresh), rev: num(v.rev), forgot: num(v.forgot) };
    }
  }
  return out;
});

/**
 * 存一次作答。review：這次是不是到期複習（作答前已經是學會的卡片），以及有沒有按「忘記了」，
 * 學習紀錄頁用來算「到期複習時記得的比例」。
 */
export function saveCard(id: string, card: CardState, wasNew: boolean, review?: { due: boolean; forgot: boolean }) {
  const key = studyDayKey(Date.now());
  srsStore.set((d) => {
    const day = d.days[key] ?? { reviews: 0, fresh: 0, rev: 0, forgot: 0 };
    const due = review?.due ? 1 : 0;
    return {
      ...d,
      cards: { ...d.cards, [id]: card },
      days: {
        ...d.days,
        [key]: {
          ...day,
          reviews: day.reviews + 1,
          fresh: day.fresh + (wasNew ? 1 : 0),
          rev: day.rev + due,
          forgot: day.forgot + (due && review?.forgot ? 1 : 0),
        },
      },
    };
  });
  logActivity('review');
}

/* ---------------- 錯題本：單字卡按「忘記了」的紀錄 ---------------- */
export interface VocabMiss {
  /** 按「忘記了」的次數 */
  n: number;
  /** 最後一次忘記的時間 */
  t: number;
  /** 在錯題本按「記住了」的時間；比 t 晚就不算錯題 */
  ok: number;
}
export type VocabMisses = Record<string, VocabMiss>;

export const missStore = createStore<VocabMisses>('nk.misses', () => ({}), (raw) => {
  const out: VocabMisses = {};
  if (!isObj(raw)) return out;
  for (const [id, v] of Object.entries(raw)) if (isObj(v) && plainKey(id)) out[id] = { ...v, n: num(v.n), t: num(v.t), ok: num(v.ok) };
  return out;
});

export function recordVocabMiss(id: string) {
  missStore.set((m) => {
    const e = m[id] ?? { n: 0, t: 0, ok: 0 };
    // 和 clearVocabMiss 對稱：手機時間快過的時候按的「記住了」記在未來，之後再忘記也要排在它後面，這次忘記才算數
    return { ...m, [id]: { ...e, n: e.n + 1, t: Math.max(Date.now(), e.ok + 1) } };
  });
}

/** 錯題本裡按「記住了」：之後再忘記才會回到錯題本 */
export function clearVocabMiss(id: string) {
  missStore.set((m) => {
    const e = m[id] ?? { n: 0, t: 0, ok: 0 };
    // 手機時間調快過的時候忘記的卡，t 記在未來：時間調回來以後按「記住了」也不能排在 t 之前（t 比 ok 晚才算錯題），
    // 不然畫面說已經從錯題本拿掉，單字卻還在（確認時間以後 confirmClock 會把兩個時間都拉回現在）
    return { ...m, [id]: { ...e, ok: Math.max(Date.now(), e.t) } };
  });
}

/* ---------------- 每日活動（連續天數） ---------------- */
/** drill：課文的練習題、單元小測驗、模擬考（每一題第一次作答記一次） */
export type ActivityKind = 'kana' | 'writing' | 'review' | 'lesson' | 'tutor' | 'drill';
export const ACTIVITY_KINDS: readonly ActivityKind[] = ['kana', 'writing', 'review', 'lesson', 'tutor', 'drill'];
export type Activity = Record<string, Partial<Record<ActivityKind, number>>>;

export const activityStore = createStore<Activity>('nk.activity', () => ({}), (raw) => {
  const out: Activity = {};
  if (!isObj(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !isObj(v)) continue;
    // 比較新版的網站加的練習種類原樣留著（合計只加認得的種類，見 lib/stats.ts 的 dayActivity）；認得的種類不是數字就拿掉
    const day: Record<string, unknown> = { ...v };
    for (const kind of ACTIVITY_KINDS) if (kind in day && !(typeof day[kind] === 'number' && Number.isFinite(day[kind]))) delete day[kind];
    out[k] = day as Partial<Record<ActivityKind, number>>;
  }
  return out;
});

export function logActivity(kind: ActivityKind) {
  const now = Date.now();
  // 手機時間是 2026 年以前（一定錯了）：不知道是哪一天，先不記在學習日曆上
  if (now < EARLIEST_TIME) return;
  const key = studyDayKey(now);
  activityStore.set((a) => {
    const day = a[key] ?? {};
    return { ...a, [key]: { ...day, [kind]: (day[kind] ?? 0) + 1 } };
  });
  noteClock(now);
}

/* ---------------- 手機時間錯亂（見 clock.ts） ---------------- */
export { CLOCK_SLACK_MS, clockState, clockStore, type ClockState } from './clock';

/** 現在的時間對不對（首頁提醒、複習頁先不評分） */
export function currentClockState(now = Date.now()) {
  return clockState(now, clockStore.get(), srsStore.get().cards);
}

/**
 * 使用者確認現在的時間是對的（之前手機的時間調快過）：記在未來的單字卡改成照現在的時間排（見 srs.ts 的 pullBack）；
 * 錯題本的時間也改成現在（「記住了」和忘記的先後不變），之後從現在的時間重新記。
 */
export function confirmClock(now = Date.now()) {
  srsStore.set((d) => {
    let changed = false;
    const cards = { ...d.cards };
    for (const [id, c] of Object.entries(d.cards)) {
      if (c.last <= now) continue;
      cards[id] = pullBack(c, now);
      changed = true;
    }
    return changed ? { ...d, cards } : d;
  });
  missStore.set((m) => {
    let changed = false;
    const out = { ...m };
    for (const [id, e] of Object.entries(m)) {
      if (e.t <= now && e.ok <= now) continue;
      const t = Math.min(e.t, now);
      // 按「記住了」之後又忘記的，仍然算錯題
      const ok = e.t > e.ok ? Math.min(e.ok, t - 1) : Math.min(e.ok, now);
      out[id] = { ...e, t, ok };
      changed = true;
    }
    return changed ? out : m;
  });
  clockStore.set(now);
}

/* ---------------- AI 家教用量 ---------------- */
/** 一個模型的用量。input 是全部的輸入（含快取），其中 cacheWrite 寫進快取、cacheRead 從快取讀（計價不同） */
export interface ModelUsage {
  input: number;
  output: number;
  cacheWrite: number;
  cacheRead: number;
}
export interface TutorUsage {
  calls: number;
  input: number;
  output: number;
  byModel: Record<string, ModelUsage>;
}
export const usageStore = createStore<TutorUsage>('nk.usage', () => ({ calls: 0, input: 0, output: 0, byModel: {} }), (raw) => {
  if (!isObj(raw)) return { calls: 0, input: 0, output: 0, byModel: {} };
  const d: TutorUsage = { ...raw, calls: num(raw.calls), input: num(raw.input), output: num(raw.output), byModel: {} };
  if (isObj(raw.byModel)) {
    for (const [k, v] of Object.entries(raw.byModel)) {
      if (isObj(v) && plainKey(k)) d.byModel[k] = { ...v, input: num(v.input), output: num(v.output), cacheWrite: num(v.cacheWrite), cacheRead: num(v.cacheRead) };
    }
  }
  return d;
});

/**
 * 記下 AI 家教的用量。input 是全部的輸入（含快取的部分）。
 * study：算不算一次學習（測試金鑰不算，不然連續學習天數會多一天）
 */
export function addUsage(model: string, input: number, output: number, study = true, cache = { write: 0, read: 0 }) {
  usageStore.set((u) => {
    const m = u.byModel[model] ?? { input: 0, output: 0, cacheWrite: 0, cacheRead: 0 };
    return {
      ...u,
      calls: u.calls + 1,
      input: u.input + input,
      output: u.output + output,
      byModel: {
        ...u.byModel,
        [model]: { ...m, input: m.input + input, output: m.output + output, cacheWrite: m.cacheWrite + cache.write, cacheRead: m.cacheRead + cache.read },
      },
    };
  });
  if (study) logActivity('tutor');
}

/* ---------------- 上次匯出備份的時間（提醒用，不放進備份檔） ---------------- */
export const lastExportStore = createStore<number>('nk.lastExport', () => 0, (raw) => num(raw));

export function markExported() {
  lastExportStore.set(Date.now());
}

/* ---------------- 備份：匯出／匯入（不含 API 金鑰） ---------------- */
const BACKUP_STORES = [settingsStore, kanaStore, kanaDaysStore, lessonStore, writingStore, srsStore, missStore, activityStore, usageStore];

/**
 * 這個版本的網站寫出的備份格式。加欄位不用改（舊版的網站會原樣留著不認得的欄位，見最上面的說明）；
 * 格式真的不相容（例如卡片改存成陣列）時才加一，舊版的網站就會拒絕匯入
 */
const BACKUP_VERSION = 1;

export function exportBackup(): string {
  const data: Record<string, unknown> = {};
  for (const s of BACKUP_STORES) data[s.key] = s.get();
  // 不縮排：全部卡片都學過、用了半年的紀錄，檔案（和匯入前留在瀏覽器的那一份）小一半（約 520 → 270 KB）。
  // 以前縮排的備份檔照樣讀得懂
  return JSON.stringify({ app: 'nihongo-classroom', version: BACKUP_VERSION, exportedAt: new Date().toISOString(), data });
}

/** 檢查整個備份檔，回傳裡面的資料和匯出時間；有問題就丟出錯誤訊息（什麼都不改） */
function checkBackup(text: string): { data: Record<string, unknown>; exportedAt: number | null } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('這不是有效的備份檔（JSON 格式錯誤）。');
  }
  if (!isObj(parsed) || parsed.app !== 'nihongo-classroom' || !isObj(parsed.data)) {
    throw new Error('這個檔案不是日文自學教室的備份。');
  }
  if (num(parsed.version, 1) > BACKUP_VERSION) {
    throw new Error('這個備份是比較新版的網站匯出的。請先重新整理，讓網站更新到最新版，再匯入一次。');
  }
  const data = parsed.data;
  if (BACKUP_STORES.some((s) => s.key in data && !isObj(data[s.key]))) {
    throw new Error('備份檔的內容有問題（有些資料格式不對），這次沒有匯入任何東西。請用「匯出備份」產生的原始檔案。');
  }
  // 一類紀錄都沒有：匯入只會把現有的紀錄清光
  if (!BACKUP_STORES.some((s) => s.key in data)) {
    throw new Error('這個備份檔裡沒有任何學習紀錄，這次沒有匯入。請用「匯出備份」產生的原始檔案。');
  }
  const at = typeof parsed.exportedAt === 'string' ? Date.parse(parsed.exportedAt) : NaN;
  return { data, exportedAt: Number.isFinite(at) ? at : null };
}

/** 備份或目前紀錄的摘要：匯入前讓使用者比一比，避免拿舊的備份蓋掉新的紀錄 */
export interface BackupSummary {
  /** 完成的課 */
  lessons: number;
  /** 熟悉的假名（清音，平假名、片假名各 46 個，和學習紀錄頁一樣） */
  kana: number;
  /** 學過的單字卡（這個版本認得的卡片，和學習紀錄頁一致） */
  words: number;
  /** 有學習紀錄的天數 */
  days: number;
}

function summarize(lessons: LessonProgress, kana: KanaStats, srs: SrsData, activity: Activity): BackupSummary {
  return {
    // 只算課程裡有的課（和首頁、課程列表的「完成幾課」一樣）
    lessons: LESSON_META.filter((l) => lessons.done[l.id]).length,
    // 只算清音（和學習紀錄頁的「／92」、首頁的「／46」一樣；濁音、拗音不算）
    kana: SEION_CELLS.filter((c) => kanaLevel(kana, `h:${c.h}`) === 2).length + SEION_CELLS.filter((c) => kanaLevel(kana, `k:${c.k}`) === 2).length,
    words: Object.entries(srs.cards).filter(([id, c]) => c.reps > 0 && isCardId(id)).length,
    // 和連續天數、學習紀錄頁的學習天數一樣（lib/progress.ts 的 hasActivity）
    days: Object.values(activity).filter((d) => Object.values(d).some((v) => typeof v === 'number' && v > 0)).length,
  };
}

export interface BackupPreview {
  /** 備份匯出的時間（很舊的備份可能沒有） */
  exportedAt: number | null;
  backup: BackupSummary;
  current: BackupSummary;
}

/** 匯入前先看備份的內容（不改任何東西）；格式不對時丟出錯誤訊息 */
export function peekBackup(text: string): BackupPreview {
  const { data, exportedAt } = checkBackup(text);
  return {
    exportedAt,
    backup: summarize(lessonStore.parse(data[lessonStore.key]), kanaStore.parse(data[kanaStore.key]), srsStore.parse(data[srsStore.key]), activityStore.parse(data[activityStore.key])),
    current: summarize(lessonStore.get(), kanaStore.get(), srsStore.get(), activityStore.get()),
  };
}

/* ---------- 匯入前的紀錄：匯入錯了可以復原（存不進去時，這次開網頁之內還能復原） ---------- */
const PRE_IMPORT_KEY = 'nk.preImport';
/** 匯入前的紀錄留多久 */
const PRE_IMPORT_DAYS = 30;

export interface PreImport {
  /** 匯入的時間 */
  at: number;
  lastExport: number;
  /** 匯入前的紀錄（和匯出的備份檔同樣格式） */
  backup: string;
}

function readPreImport(): PreImport | null {
  const raw = readJSON(PRE_IMPORT_KEY);
  if (!isObj(raw) || typeof raw.backup !== 'string' || typeof raw.at !== 'number') return null;
  if (Date.now() - raw.at > PRE_IMPORT_DAYS * 86_400_000) {
    removeKey(PRE_IMPORT_KEY);
    return null;
  }
  return { at: raw.at, lastExport: num(raw.lastExport), backup: raw.backup };
}

let preImport: PreImport | null = typeof window === 'undefined' ? null : readPreImport();
/** 匯入前的紀錄有沒有存進瀏覽器（儲存空間不夠時只在記憶體裡：關掉、重新整理這一頁就不能復原了） */
let preImportKept = true;
const preImportListeners = new Set<() => void>();
const emitPreImport = () => preImportListeners.forEach((l) => l());

function setPreImport(next: PreImport | null) {
  preImport = next;
  if (next) {
    // 空間不夠存不進去：不算存檔失敗（學習紀錄本身存進去了），這次開網頁之內仍然可以復原，設定頁會說明
    preImportKept = tryWriteJSON(PRE_IMPORT_KEY, next);
  } else {
    removeKey(PRE_IMPORT_KEY);
    preImportKept = true;
  }
  emitPreImport();
}

// 這一份可以犧牲：留著它會佔住空間（最多 30 天），匯入後剛好放得下的話，之後的學習紀錄就存不進去。
// 一般的寫入存不進去時（見 store.ts 的 writeRaw）先放掉存在瀏覽器裡的這一份，再存一次；
// 記憶體裡的留著，這次開著網頁時照樣能復原（和匯入時就存不進去一樣，設定頁會說明）
onStorageFull(() => {
  if (!preImport || !preImportKept) return false;
  removeKey(PRE_IMPORT_KEY);
  // 換成新的物件：訂閱的畫面（設定頁）才會重畫，「復原」旁邊的說明跟著換
  preImport = { ...preImport };
  preImportKept = false;
  emitPreImport();
  return true;
});

if (typeof window !== 'undefined') {
  // 另一個分頁匯入了備份、按了復原或「全部清除」：這個分頁的「復原」跟著換（全部清除之後就不能再復原）
  const reread = () => {
    preImport = readPreImport();
    preImportKept = true;
    emitPreImport();
  };
  window.addEventListener('storage', (e) => {
    if (e.key === PRE_IMPORT_KEY || e.key === null) reread();
  });
  // 從瀏覽器的快取（bfcache）回來：在快取裡的這段時間收不到 storage 事件。這次開網頁之內只在記憶體裡的那一份（存不進去的）留著
  window.addEventListener('pageshow', (e) => {
    if (e.persisted && preImportKept) reread();
  });
}

export const preImportStore = {
  get: (): PreImport | null => preImport,
  /** 匯入前的紀錄有沒有存進瀏覽器（false：只能在這次開著網頁時復原） */
  kept: (): boolean => preImportKept,
  subscribe(listener: () => void): () => void {
    preImportListeners.add(listener);
    return () => preImportListeners.delete(listener);
  },
};

/** 每一類紀錄現在的內容（換到一半失敗時換回去用） */
function currentData(): Record<string, unknown> {
  return Object.fromEntries(BACKUP_STORES.map((s) => [s.key, s.get()]));
}

/**
 * 每一類紀錄整份換成 data 的（data 裡沒有的清空），回傳換了幾類。
 * 有一類存不進去（儲存空間不夠）：已經換掉的全部換回 before（記憶體和瀏覽器裡的都是），丟出 failMsg，不會只換一部分。
 * 瀏覽器封鎖了網站資料（讀都讀不到）時照舊只換記憶體裡的：瀏覽器裡的紀錄本來就改不到，這次開著網頁時照樣能用、能再匯出
 */
function replaceAll(data: Record<string, unknown>, before: Record<string, unknown>, failMsg: string): number {
  const strict = storageReadable();
  // 換之前瀏覽器裡有沒有存這一類（沒有的話換回去時也不存，瀏覽器裡的才會和換之前完全一樣）
  const had = new Map(BACKUP_STORES.map((s) => [s.key, s.size() > 0]));
  const touched: (typeof BACKUP_STORES)[number][] = [];
  let n = 0;
  for (const s of BACKUP_STORES) {
    touched.push(s);
    if (!(s.key in data)) {
      s.reset();
      continue;
    }
    n++;
    // 空的紀錄（例如沒有錯題、沒改過設定）和沒有存一樣：不存，少佔一點空間
    if (JSON.stringify(s.parse(data[s.key])) === JSON.stringify(s.parse(undefined))) {
      s.reset();
      continue;
    }
    if (s.load(data[s.key], true) || !strict) continue;
    // 換回去：先放回會變小的、再放回會變大的，每一步用的空間都不超過換之前（不會因為空間不夠又存不回去）。
    // 真的存不回去（很少見）時會跳出「存不了學習紀錄」的提醒，記憶體裡仍是換之前的紀錄
    const restore = touched.map((t) => {
      const text = JSON.stringify(before[t.key]);
      // 本來就沒存、內容也是空的：清掉就好
      const empty = !had.get(t.key) && text === JSON.stringify(t.parse(undefined));
      return { t, empty, grow: (empty ? 0 : text.length) - t.size() };
    });
    restore.sort((a, b) => a.grow - b.grow);
    for (const { t, empty } of restore) {
      if (empty) t.reset();
      else t.load(before[t.key]);
    }
    throw new Error(failMsg);
  }
  return n;
}

/**
 * 匯入備份（覆蓋這個瀏覽器的學習紀錄）；回傳匯入了幾類，格式不對、存不進去時丟出錯誤訊息。
 * 先檢查整個檔案，有問題就什麼都不改；存到一半空間不夠，就全部換回匯入前，不會只還原一半。
 * 備份裡沒有的項目（比較舊的備份還沒有錯題本、假名曲線）清空，不和原本的紀錄混在一起。
 * 匯入前先把目前的紀錄留一份，可以用 undoImport 復原（存不進去時只在這次開著網頁時能復原，見 preImportStore.kept）。
 */
export function importBackup(text: string): number {
  const { data } = checkBackup(text);
  const before = currentData();
  const snap: PreImport = { at: Date.now(), lastExport: lastExportStore.get(), backup: exportBackup() };
  const prev = preImport && preImportKept ? preImport : null;
  // 上一次匯入留的那一份會換成這一次的：先拿掉，騰出空間給要匯入的紀錄
  removeKey(PRE_IMPORT_KEY);
  let n: number;
  try {
    n = replaceAll(data, before, '儲存空間不夠，這次沒有匯入。這個瀏覽器的紀錄還是匯入前的樣子。');
  } catch (e) {
    // 沒有匯入：上一次匯入留的那一份放回去，仍然可以復原上一次的匯入
    if (prev) preImportKept = tryWriteJSON(PRE_IMPORT_KEY, prev);
    throw e;
  }
  // 匯入的紀錄存進去之後才留匯入前的那一份：空間只夠放其中一份時，先保住使用者要匯入的紀錄
  setPreImport(snap);
  // 現在這個瀏覽器的紀錄和備份檔一樣：從現在起算「多久沒備份」，不會一匯入就提醒備份
  markExported();
  return n;
}

/** 換回匯入前的紀錄；回傳還原了幾類。存不進去時什麼都不改，丟出錯誤訊息 */
export function undoImport(): number {
  const snap = preImport;
  if (!snap) throw new Error('沒有匯入前的紀錄可以復原。');
  const { data } = checkBackup(snap.backup);
  const kept = preImportKept;
  // 先拿掉留著的那一份騰出空間（它就是要換回來的紀錄）；沒有復原成功再放回去
  removeKey(PRE_IMPORT_KEY);
  let n: number;
  try {
    n = replaceAll(data, currentData(), '儲存空間不夠，這次沒有復原。這個瀏覽器的紀錄還是匯入後的樣子。');
  } catch (e) {
    if (kept) preImportKept = tryWriteJSON(PRE_IMPORT_KEY, snap);
    throw e;
  }
  lastExportStore.set(snap.lastExport);
  setPreImport(null);
  return n;
}

/** 模擬考還沒做完的作答（離開頁面再回來時接著做；不放進備份檔，見 lib/mockSave.ts） */
export const MOCK_KEY = 'nk.mock';

export function resetAllProgress() {
  for (const s of [kanaStore, kanaDaysStore, lessonStore, writingStore, srsStore, missStore, activityStore, usageStore, clockStore]) s.reset();
  // 全部清除就是全部：匯入前留的那一份、模擬考做到一半的作答也不留
  setPreImport(null);
  removeKey(MOCK_KEY);
  // 上次匯出的是清掉之前的紀錄：時間也清掉，新的紀錄從頭算「多久沒備份」（留著的話最多 14 天不會提醒備份）
  lastExportStore.reset();
}
