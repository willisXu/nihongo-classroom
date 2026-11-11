/**
 * 語音：拆句照語速算、太長的句子照「、」拆、太久沒收到 end 就念下一句，
 * 和語音清單晚到時不先顯示「沒有日文語音」。沒有真的語音引擎，檢查的是送進 speechSynthesis 的字串和時間。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_LESSON_DATA } from './lessonData';
import { mock } from '../src/data/mock/n4';
import { jaSpeech } from '../src/lib/ja';
import { SPLIT_OVER, endTimeout, estimateSpeechMs, speechChunks, splitLimit } from '../src/lib/speech';

/** 課文、模擬考的會話和短文（整段播放念的） */
const LINES: string[] = [
  ...COURSE_LESSON_DATA.flatMap((l) =>
    l.sections.flatMap((s) => s.blocks.flatMap((b) => (b.type === 'dialog' || b.type === 'reading' ? b.lines.map((ln) => ln.say ?? jaSpeech(ln.ja)) : []))),
  ),
  ...mock.sections.flatMap((s) => s.parts.flatMap((p) => (p.reading?.lines ?? []).map((ln) => ln.say ?? jaSpeech(ln.ja)))),
];

describe('拆句照語速算', () => {
  it('一般語速 50 字、慢速（0.6）約 33 字就拆；比一般快也不放寬', () => {
    expect(splitLimit(0.9)).toBe(SPLIT_OVER);
    expect(splitLimit(0.6)).toBe(33);
    expect(splitLimit(1.2)).toBe(SPLIT_OVER);
  });

  it('46 字的兩句話：一般語速不拆，慢速拆成兩句', () => {
    const t = '10時半発の特急は、11時ごろ出発する予定です。札幌に着く時間も、30分ぐらい遅くなります。';
    expect(t.length).toBe(46);
    expect(speechChunks(t)).toEqual([t]);
    expect(speechChunks(t, 0.6)).toEqual(['10時半発の特急は、11時ごろ出発する予定です。', '札幌に着く時間も、30分ぐらい遅くなります。']);
  });

  it('一句本身太長（中間沒有句號）：照「、」拆成不超過門檻的幾段，「」裡的「、」不拆', () => {
    const t = 'あしたの打ち合わせは、午前10時からの予定でしたが、森さんが午前中、ほかの会議に出ることになったので、午後1時からに変わりました。';
    expect(t.length).toBe(65);
    const normal = speechChunks(t);
    const slow = speechChunks(t, 0.6);
    expect(normal).toEqual(['あしたの打ち合わせは、午前10時からの予定でしたが、森さんが午前中、', 'ほかの会議に出ることになったので、午後1時からに変わりました。']);
    expect(slow).toEqual(['あしたの打ち合わせは、午前10時からの予定でしたが、', '森さんが午前中、ほかの会議に出ることになったので、', '午後1時からに変わりました。']);
    for (const parts of [normal, slow]) expect(parts.join('')).toBe(t);
    for (const p of slow) expect(p.length).toBeLessThanOrEqual(splitLimit(0.6));
    const quoted = `「${'あ'.repeat(20)}、${'い'.repeat(20)}」と言いました。`;
    expect(speechChunks(quoted, 0.6)).toEqual([quoted]);
  });

  it('課文、模擬考整段播放的每一段：慢速也估計在 12 秒以內念完（Chrome 的線上語音約 15 秒會停）', () => {
    expect(LINES.length).toBeGreaterThan(800);
    const slow = LINES.flatMap((t) => speechChunks(t, 0.6)).filter((c) => estimateSpeechMs(c, 0.6) > 12_000);
    expect(slow).toEqual([]);
    const normal = LINES.flatMap((t) => speechChunks(t, 0.9)).filter((c) => estimateSpeechMs(c, 0.9) > 12_000);
    expect(normal).toEqual([]);
  });
});

/* ---------- 假的瀏覽器語音 API ---------- */
class FakeUtterance {
  text: string;
  lang = '';
  rate = 1;
  pitch = 1;
  voice: unknown = null;
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onerror: ((e: { error: string }) => void) | null = null;
  constructor(text: string) {
    this.text = text;
  }
}

type V = { name: string; lang: string; voiceURI: string; localService: boolean; default: boolean };
const voice = (name: string, lang: string, localService = true): V => ({ name, lang, voiceURI: name, localService, default: false });

function setup(initial: V[]) {
  const spoken: FakeUtterance[] = [];
  let voices = initial;
  const listeners: (() => void)[] = [];
  const synth = {
    speaking: false,
    pending: false,
    getVoices: () => voices,
    addEventListener: (type: string, fn: () => void) => {
      if (type === 'voiceschanged') listeners.push(fn);
    },
    cancel: vi.fn(),
    speak: (u: FakeUtterance) => spoken.push(u),
  };
  vi.stubGlobal('window', { speechSynthesis: synth, SpeechSynthesisUtterance: FakeUtterance, addEventListener: () => {}, setTimeout, clearTimeout });
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
  vi.stubGlobal('navigator', { onLine: true, userActivation: { hasBeenActive: true } });
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });
  /** 語音清單出來了（觸發 voiceschanged） */
  const arrive = (list: V[]) => {
    voices = list;
    for (const fn of listeners) fn();
  };
  return { spoken, synth, arrive };
}

describe('整段播放的保險', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('開始念以後太久沒收到 end（Chrome 念太久會自己停）：接著念下一句，整段念完才呼叫一次 onEnd', async () => {
    const { spoken } = setup([voice('Haruka', 'ja-JP')]);
    const sp = await import('../src/lib/speech');
    sp.initSpeech();
    const ends: number[] = [];
    const a = 'あ'.repeat(30) + '。';
    const b = 'い'.repeat(30) + '。';
    sp.speak(a + b, { rate: 0.6, onEnd: () => ends.push(1) });
    expect(spoken.map((u) => u.text)).toEqual([a, b].slice(0, 1));
    // 第一句開始念、一直沒有 end
    spoken[0].onstart?.();
    vi.advanceTimersByTime(endTimeout(a, 0.6) - 100);
    expect(spoken).toHaveLength(1);
    vi.advanceTimersByTime(200);
    expect(spoken.map((u) => u.text)).toEqual([a, b]);
    expect(ends).toEqual([]);
    // 第一句晚到的 end 不會讓後面的句子多念一次
    spoken[0].onend?.();
    expect(spoken).toHaveLength(2);
    // 第二句正常念完：onEnd 只呼叫一次；之後保險的計時器不會再呼叫
    spoken[1].onstart?.();
    spoken[1].onend?.();
    expect(ends).toEqual([1]);
    vi.advanceTimersByTime(60_000);
    expect(ends).toEqual([1]);
  });

  it('保險的時間：預估時間的兩倍再多 2 秒，慢速比較久；還沒開始念（排隊、連線）不算', async () => {
    expect(endTimeout('あ'.repeat(30), 0.6)).toBeGreaterThan(endTimeout('あ'.repeat(30), 0.9));
    expect(endTimeout('あ'.repeat(30), 0.9)).toBeCloseTo(2 * estimateSpeechMs('あ'.repeat(30), 0.9) + 2000);
    const { spoken } = setup([voice('Haruka', 'ja-JP')]);
    const sp = await import('../src/lib/speech');
    sp.initSpeech();
    const ends: number[] = [];
    sp.speak('こんにちは', { onEnd: () => ends.push(1) });
    vi.advanceTimersByTime(60_000);
    expect(ends).toEqual([]);
    expect(spoken).toHaveLength(1);
  });
});

describe('語音清單晚到', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('清單 4 秒才出來：中間不會先說「沒有日文語音」（ready 一直是 false），出來以後找到日文語音', async () => {
    const { arrive } = setup([]);
    const sp = await import('../src/lib/speech');
    sp.initSpeech();
    let now = 0;
    for (const t of [500, 2500, 3000, 3500]) {
      vi.advanceTimersByTime(t - now);
      now = t;
      expect(sp.speechState().ready, `${t} ms`).toBe(false);
    }
    arrive([voice('Kyoko', 'ja-JP')]);
    expect(sp.speechState()).toMatchObject({ ready: true, hasJapanese: true });
  });

  it('先只有別的語言的語音（線上語音晚一點才出來）：也先不提醒', async () => {
    const { arrive } = setup([voice('Microsoft David', 'en-US')]);
    const sp = await import('../src/lib/speech');
    sp.initSpeech();
    vi.advanceTimersByTime(3000);
    expect(sp.speechState()).toMatchObject({ ready: false, hasJapanese: false });
    arrive([voice('Microsoft David', 'en-US'), voice('Google 日本語', 'ja-JP', false)]);
    expect(sp.speechState()).toMatchObject({ ready: true, hasJapanese: true });
  });

  it('等了 8 秒還是沒有日文語音：才顯示提醒', async () => {
    setup([voice('Microsoft David', 'en-US')]);
    const sp = await import('../src/lib/speech');
    sp.initSpeech();
    vi.advanceTimersByTime(sp.VOICE_WAIT_MS - 100);
    expect(sp.speechState().ready).toBe(false);
    vi.advanceTimersByTime(200);
    expect(sp.speechState()).toMatchObject({ ready: true, hasJapanese: false });
  });

  it('一開始就有日文語音：馬上就好', async () => {
    setup([voice('Kyoko', 'ja-JP')]);
    const sp = await import('../src/lib/speech');
    sp.initSpeech();
    expect(sp.speechState()).toMatchObject({ ready: true, hasJapanese: true });
  });
});
