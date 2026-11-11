import { describe, expect, it } from 'vitest';
import { speechChunks } from '../src/lib/speech';
import { verbSpeech, whyWrong, type Question } from '../src/lib/verbDrill';

describe('複審的修正', () => {
  it('慢速拆句時，數字中間的千位逗號不切（1,300円 不會念成 いち……さんびゃくえん）', () => {
    const line = 'ワイシャツ　1枚250円／ズボン　600円／スーツ（上下）　1,300円／コート　1,500円から';
    for (const rate of [0.6, 0.9]) {
      const parts = speechChunks(line, rate);
      expect(parts.join('')).toBe(line);
      for (const p of parts) expect(p, p).not.toMatch(/[0-9０-９][,，]$/);
    }
    // 一般的「、」照樣可以切
    const long = 'きのうは朝から雨が降っていて、駅まで歩くのが大変だったので、タクシーに乗りましたが、道がとても混んでいて、会社に遅れてしまいました。';
    expect(speechChunks(long, 0.6).length).toBeGreaterThan(1);
  });

  it('禁止形選了「辭書形＋ない」：說明是「禁止形是辭書形＋な」，不說「不能接在辭書形後面」', () => {
    const q = { form: 'prohibitive', verb: { kana: 'かく', written: '書く', group: 1 } } as unknown as Question;
    const msg = whyWrong(q, 'dictPlus') ?? '';
    expect(msg).toContain('禁止形是辭書形');
    expect(msg).not.toContain('不能直接接在辭書形後面');
  });

  it('念答案：は 開頭又有漢字的念漢字，只有假名的把開頭換成片假名', () => {
    expect(verbSpeech('走《はし》らない')).toBe('走らない');
    expect(verbSpeech('拝見《はいけん》します')).toBe('拝見します');
    expect(verbSpeech('はこう')).toBe('ハこう');
    expect(verbSpeech('書《か》いて')).toBe('かいて');
  });

  it('其他的形選了「辭書形直接接」：照舊說不能直接接在辭書形後面', () => {
    const q = { form: 'nai', verb: { kana: 'かく', written: '書く', group: 1 } } as unknown as Question;
    expect(whyWrong(q, 'dictPlus')).toBe('不能直接接在辭書形後面。');
  });
});
