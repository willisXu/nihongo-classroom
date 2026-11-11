/**
 * 日文發音：使用瀏覽器內建的語音合成（Web Speech API）。
 * Windows 的 Edge／Chrome、macOS 與 iOS 的 Safari 通常都有日文語音；
 * 沒有時頁面會顯示提示，請使用者在系統設定加入日文語音。
 *
 * Chrome 的「Google 日本語」、Edge 的「Online (Natural)」語音是在網路上合成的：
 * 離線或連不到（例如在中國大陸連不到 Google）時念不出來。這時改用電腦內建的日文語音再念一次，
 * 這次開網頁之後都先用內建的（重新連上網路時再試線上語音）。
 */
import { useSyncExternalStore } from 'react';
import { settingsStore } from '../state';

export interface SpeechState {
  supported: boolean;
  /** 已經拿到語音清單 */
  ready: boolean;
  voices: SpeechSynthesisVoice[];
  /** 找到日文語音 */
  hasJapanese: boolean;
  /** 線上語音這次念不出來（離線、連不到），之後先用內建語音 */
  remoteFailed: boolean;
}

const supported = typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
let state: SpeechState = { supported, ready: !supported, voices: [], hasJapanese: false, remoteFailed: false };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/**
 * 自動挑語音的優先順序：自然的線上語音（Edge 的 Nanami、Chrome 的 Google 日本語、蘋果的 Kyoko）優先，
 * Windows 內建的舊語音（Haruka 等）放後面。瀏覽器列出語音的順序不一定，所以要排序，不能只取第一個符合的。
 */
const VOICE_RANK = [/nanami/i, /keita/i, /google/i, /kyoko/i, /o-ren/i, /otoya/i, /natural|online|neural|premium|enhanced/i, /haruka|ayumi|sayaka|ichiro/i];

export function voiceRank(name: string): number {
  const i = VOICE_RANK.findIndex((re) => re.test(name));
  return i === -1 ? VOICE_RANK.length : i;
}

/** 在網路上合成的語音（localService 是 false）：離線、連不到時念不出來 */
export function isRemoteVoice(v: Pick<SpeechSynthesisVoice, 'localService'>): boolean {
  return v.localService === false;
}

/** 重新讀一次語音清單（有些瀏覽器清單晚到，又不觸發 voiceschanged） */
export function refreshVoices() {
  if (!supported) return;
  let all: SpeechSynthesisVoice[] = [];
  try {
    all = window.speechSynthesis.getVoices() || [];
  } catch {
    all = [];
  }
  const ja = all.filter((v) => /^ja([-_]|$)/i.test(v.lang || ''));
  // ready（可以判斷有沒有日文語音了）：找到日文語音，或等夠久了（見 initSpeech 的 VOICE_WAIT_MS）。
  // 清單裡只有別的語言時還不算：有的瀏覽器先給內建語音，線上語音過幾秒才出來
  state = { ...state, ready: ja.length > 0 || state.ready, voices: ja, hasJapanese: ja.length > 0 };
  emit();
}

/**
 * 等語音清單最多等多久，才當成「這台裝置沒有日文語音」（頁首的提醒看 ready）。
 * 清單要好幾秒才出來的裝置（實測有 4 秒的），等太短會先閃一下「沒有找到日文語音」，剛好按了「知道了」就再也不提醒。
 */
export const VOICE_WAIT_MS = 8000;

/** 線上語音念不出來之後，多久再試一次（網路只是一時太慢的話，不會整次都只能用內建語音） */
export const REMOTE_RETRY_MS = 10 * 60_000;
let remoteFailedAt = 0;

function setRemoteFailed(failed: boolean) {
  if (failed) remoteFailedAt = Date.now();
  if (state.remoteFailed === failed) return;
  state = { ...state, remoteFailed: failed };
  emit();
}

/** 現在要不要避開線上語音：剛剛念不出來（過一陣子再試），或沒有網路 */
function avoidRemote(): boolean {
  if (state.remoteFailed && Date.now() - remoteFailedAt > REMOTE_RETRY_MS) setRemoteFailed(false);
  return state.remoteFailed || offline();
}

let started = false;
export function initSpeech() {
  if (started || !supported) return;
  started = true;
  refreshVoices();
  try {
    window.speechSynthesis.addEventListener('voiceschanged', refreshVoices);
  } catch {
    /* 舊瀏覽器 */
  }
  // 重新連上網路、在設定頁換了語音：線上語音再給一次機會
  window.addEventListener('online', () => setRemoteFailed(false));
  let voiceURI = settingsStore.get().voiceURI;
  settingsStore.subscribe(() => {
    const next = settingsStore.get().voiceURI;
    if (next === voiceURI) return;
    voiceURI = next;
    setRemoteFailed(false);
  });
  // 有些瀏覽器不會觸發 voiceschanged，稍後再查（清單有時要好幾秒才出來）
  window.setTimeout(refreshVoices, 2500);
  window.setTimeout(() => {
    if (!state.voices.length) refreshVoices();
    if (!state.ready) {
      state = { ...state, ready: true };
      emit();
    }
  }, VOICE_WAIT_MS);
}

/** 目前的語音狀態（測試用；元件請用 useSpeech） */
export function speechState(): SpeechState {
  return state;
}

export function useSpeech(): SpeechState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state,
  );
}

/**
 * 挑語音：使用者在設定頁指定的優先，其次照 VOICE_RANK。
 * 離線、線上語音剛剛念不出來（avoidRemote）時，有內建的日文語音就只從內建的挑。
 */
export function pickVoice(
  voices: SpeechSynthesisVoice[],
  voiceURI: string,
  avoidRemote: boolean,
): SpeechSynthesisVoice | undefined {
  const local = voices.filter((v) => !isRemoteVoice(v));
  const pool = avoidRemote && local.length ? local : voices;
  if (voiceURI) {
    const chosen = pool.find((v) => v.voiceURI === voiceURI);
    if (chosen) return chosen;
  }
  return [...pool].sort((a, b) => voiceRank(a.name) - voiceRank(b.name))[0];
}

/**
 * 實際念的字：單獨一個 は、へ 有些語音會當成助詞念成 wa、e，改念片假名 ハ、ヘ（一定念 ha、he）。
 * 單獨一個 を（五十音表、課文說明裡的 [[を]]）有些語音念 wo，網站教的是和 お 一樣念 o：改念 お。
 * 片假名 ヲ 也一樣改念 オ（換成 ヲ 不行：有些語音念 wo）。
 */
export function speechFor(text: string): string {
  if (text === 'は') return 'ハ';
  if (text === 'へ') return 'ヘ';
  if (text === 'を') return 'お';
  if (text === 'ヲ') return 'オ';
  return text;
}

/** 線上語音多久沒開始念，就當成念不出來 */
const REMOTE_START_MS = 3000;
/** 這些錯誤是連不到合成服務；取消、被打斷、還沒互動過不能出聲，都不算 */
const REMOTE_ERRORS = new Set(['network', 'synthesis-unavailable', 'synthesis-failed', 'language-unavailable', 'voice-unavailable']);

let current: SpeechSynthesisUtterance | null = null;

function offline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

/** 使用者還沒和網頁互動過時，瀏覽器不讓網頁出聲：這時沒有開始念不是語音的問題 */
function canAutoplay(): boolean {
  const ua = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
  return ua ? ua.hasBeenActive : true;
}

/**
 * onEnd：這一句念完（或念不出來、放棄）時呼叫，用來一句接一句念整段會話。
 * 被下一句、stopSpeaking() 取消的不呼叫（整段播放就停在那裡）。
 */
function utter(text: string, rate: number, onEnd?: () => void, pitch?: number): boolean {
  const ss = window.speechSynthesis;
  // 先放掉上一句：被取消的那一句之後觸發的 end、error 都不算念不出來
  current = null;
  if (ss.speaking || ss.pending) ss.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'ja-JP';
  const v = pickVoice(state.voices, settingsStore.get().voiceURI, avoidRemote());
  if (v) u.voice = v;
  u.rate = rate;
  if (pitch) u.pitch = pitch;
  current = u;
  let ended = false;
  let endTimer = 0;
  const finish = () => {
    window.clearTimeout(endTimer);
    if (ended || current !== u) return;
    ended = true;
    current = null;
    onEnd?.();
  };
  // 開始念以後，超過預估時間太久還沒收到 end（Chrome 的線上語音念太久會自己停掉、也不觸發 end）：
  // 當成念完了，整段播放才會接著念下一句，不會一直卡在這一句
  const watchEnd = () => {
    window.clearTimeout(endTimer);
    endTimer = window.setTimeout(finish, endTimeout(text, rate));
  };
  if (v && isRemoteVoice(v)) {
    let begun = false;
    const fallback = () => {
      window.clearTimeout(watchdog);
      if (begun || current !== u) return;
      if (!canAutoplay()) return finish();
      setRemoteFailed(true);
      // 有內建的日文語音才重念；沒有的話頁面會提示加裝
      if (state.voices.some((x) => !isRemoteVoice(x))) {
        ended = true;
        utter(text, rate, onEnd, pitch);
      } else finish();
    };
    const watchdog = window.setTimeout(fallback, REMOTE_START_MS);
    u.onstart = () => {
      begun = true;
      window.clearTimeout(watchdog);
      watchEnd();
    };
    // 沒開始念就結束了（有些瀏覽器連不到時是這樣）：也算念不出來
    u.onend = () => {
      if (!begun) return fallback();
      window.clearTimeout(watchdog);
      finish();
    };
    u.onerror = (e) => {
      if (REMOTE_ERRORS.has(e.error)) return fallback();
      window.clearTimeout(watchdog);
      finish();
    };
  } else {
    u.onstart = watchEnd;
    u.onend = finish;
    u.onerror = finish;
  }
  ss.speak(u);
  return true;
}

/**
 * 估計念完要多久（毫秒）：一個字平均約 1.4 拍（漢字常是兩拍），語速 1 時一秒約 7.5 拍。
 * 只用來決定拆句和「太久沒念完」的保險，不用很準。
 */
export function estimateSpeechMs(text: string, rate: number): number {
  const chars = [...text].filter((c) => /[\p{L}\p{N}]/u.test(c)).length;
  return (chars * 1.4 * 1000) / (7.5 * Math.max(rate, 0.1));
}

/** 開始念以後最多等多久沒收到 end，就當成念完：預估時間的兩倍再多 2 秒（念得比較慢的語音不會被切掉） */
export function endTimeout(text: string, rate: number): number {
  return 2 * estimateSpeechMs(text, rate) + 2000;
}

/**
 * 長句一次念完，Chrome 的線上語音念到約 15 秒會自己停掉、也不觸發 end：超過這個長度（一般語速 0.9 時的字數）就分開念。
 * 慢速念得久，門檻照語速縮短（見 splitLimit）。
 */
export const SPLIT_OVER = 50;

/** 這個語速下超過幾個字就拆開念：一般語速（0.9）是 SPLIT_OVER，慢速（0.6）約 33 個字；比一般快也不放寬 */
export function splitLimit(rate: number): number {
  return Math.max(12, Math.round((SPLIT_OVER * Math.min(rate, 0.9)) / 0.9));
}

/**
 * 一句還是太長：照「、」分成不超過 limit 個字的幾段（「」『』（）裡面的「、」不切；一段本身就太長的照樣念）。
 * 數字中間的逗號是千位符號（1,300円），不切：切開會念成「いち……さんびゃくえん」。
 */
function splitClauses(sentence: string, limit: number): string[] {
  const clauses: string[] = [];
  let buf = '';
  let depth = 0;
  const chars = Array.from(sentence);
  chars.forEach((c, i) => {
    buf += c;
    if (c === '「' || c === '『' || c === '（' || c === '(') depth++;
    else if (/[」』）)]/.test(c) && depth > 0) depth--;
    else if (depth === 0 && (c === '、' || (/[，,]/.test(c) && !(/[0-9０-９]/.test(chars[i - 1] ?? '') && /[0-9０-９]/.test(chars[i + 1] ?? ''))))) {
      clauses.push(buf);
      buf = '';
    }
  });
  if (buf) clauses.push(buf);
  const out: string[] = [];
  for (const cl of clauses) {
    const last = out.length - 1;
    // 只剩標點、或接上去不會太長：接在前一段後面
    if (last >= 0 && (!/[\p{L}\p{N}]/u.test(cl) || out[last].length + cl.length <= limit)) out[last] += cl;
    else out.push(cl);
  }
  return out;
}

/**
 * 拆成一句一句念：句尾的「。！？」（連在一起的「！？」「。）」「？」」算同一個句尾）後面切開；
 * 「」『』（）裡面的不切。只剩標點、沒有字的一段併到前一句（單獨念「？」有些語音會念出符號的名字）。
 * 一句本身還是超過門檻的，再照「、」分開（見 splitClauses）。rate：語速（慢速時門檻比較短）。
 */
export function speechChunks(text: string, rate = 0.9): string[] {
  const limit = splitLimit(rate);
  if (text.length <= limit) return [text];
  const END = /[。！？!?]/;
  const CLOSE = /[」』）)]/;
  const out: string[] = [];
  let buf = '';
  let depth = 0;
  const chars = [...text];
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    buf += c;
    if (c === '「' || c === '『' || c === '（' || c === '(') depth++;
    else if (CLOSE.test(c) && depth > 0) depth--;
    else if (depth === 0 && END.test(c)) {
      // 句尾後面緊接著的句尾符號、括號一起帶走
      while (i + 1 < chars.length && (END.test(chars[i + 1]) || CLOSE.test(chars[i + 1]))) buf += chars[++i];
      out.push(buf);
      buf = '';
    }
  }
  if (buf) out.push(buf);
  // 沒有字（只有標點、空白）的一段併到前一句
  const merged: string[] = [];
  for (const part of out) {
    if (merged.length && !/[\p{L}\p{N}]/u.test(part)) merged[merged.length - 1] += part;
    else merged.push(part);
  }
  if (!merged.length) return [text];
  return merged.flatMap((s) => (s.length > limit ? splitClauses(s, limit) : [s]));
}

/** 正在念的那一句的 onStop（念完就清掉） */
let onStopped: (() => void) | undefined;

/** 正在念的那一句被別的 speak()、stopSpeaking() 取代：通知它（整段播放的按鈕才不會一直停在「停止」） */
function stopped() {
  const f = onStopped;
  onStopped = undefined;
  f?.();
}

/** 念出日文。回傳 false 表示這台裝置不能發音（這時 onEnd 不會被呼叫）。 */
/** pitch：音高（1 是正常；對話聽力用來分出兩個人，見 components/Drill.tsx） */
/** onStop：還沒念完就被別的 speak()、stopSpeaking() 取代時呼叫（和 onEnd 只會呼叫其中一個） */
/** 長的文字照句號分開、一句接一句念（見 speechChunks）；被取代時後面的句子就不念了 */
export function speak(text: string, opts: { rate?: number; pitch?: number; onEnd?: () => void; onStop?: () => void } = {}): boolean {
  if (!text || !supported) return false;
  // 語音清單晚到、又沒觸發 voiceschanged：念之前再讀一次
  if (!state.voices.length) refreshVoices();
  stopped();
  const { onEnd, onStop } = opts;
  onStopped = onStop;
  const ended = () => {
    if (onStopped === onStop) onStopped = undefined;
    onEnd?.();
  };
  const rate = opts.rate ?? (settingsStore.get().slow ? 0.6 : 0.9);
  const chunks = speechChunks(speechFor(text), rate);
  // 前一句念完才念下一句；被取消的那一句不會呼叫 onEnd（見 utter），後面的就停在那裡
  const sayFrom = (i: number): boolean => utter(chunks[i], rate, i < chunks.length - 1 ? () => void sayFrom(i + 1) : ended, opts.pitch);
  try {
    return sayFrom(0);
  } catch {
    onStopped = undefined;
    return false;
  }
}

export function stopSpeaking() {
  if (!supported) return;
  current = null;
  try {
    window.speechSynthesis.cancel();
  } catch {
    /* ignore */
  }
  stopped();
}
