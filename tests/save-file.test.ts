import { describe, expect, it } from 'vitest';
import { saveOrShare, type SaveEnv } from '../src/lib/saveFile';

/*
 * 匯出備份：iPhone、iPad 先用分享選單，其他裝置下載；分享選單打不開或不能分享檔案時改用下載，自己關掉分享選單就不存。
 * 實機上分享選單和下載的樣子要在 iPhone、iPad 上看，這裡檢查走哪一條路。
 */

type ShareAnswer = 'ok' | 'AbortError' | 'NotAllowedError' | 'DataError';

/** 假的分享選單和下載：記下分享了什麼、下載了什麼 */
function fakeEnv(opts: { preferShare: boolean; share?: ShareAnswer; canShare?: boolean | 'throws' }) {
  const shared: string[] = [];
  const downloaded: string[] = [];
  const env: SaveEnv = {
    preferShare: opts.preferShare,
    share:
      opts.share === undefined
        ? undefined
        : async (data) => {
            shared.push((data.files ?? []).map((f) => `${f.name}|${f.type}`).join(','));
            if (opts.share !== 'ok') throw new DOMException('stand-in', opts.share);
          },
    canShare:
      opts.canShare === undefined
        ? undefined
        : () => {
            if (opts.canShare === 'throws') throw new TypeError('stand-in');
            return opts.canShare === true;
          },
    download: (file, name) => {
      downloaded.push(`${name}|${file.type}`);
    },
  };
  return { env, shared, downloaded };
}

const backup = () => new File(['{"app":"nihongo-classroom"}'], 'nihongo-classroom-20261125.json', { type: 'application/json' });
const NAME = 'nihongo-classroom-20261125.json|application/json';

describe('匯出備份：分享選單或下載', () => {
  it('iPhone、iPad：交給分享選單（.json 檔），不下載', async () => {
    const f = fakeEnv({ preferShare: true, share: 'ok', canShare: true });
    expect(await saveOrShare(backup(), f.env)).toBe('shared');
    expect(f.shared).toEqual([NAME]);
    expect(f.downloaded).toEqual([]);
  });

  it('自己關掉分享選單：不存、也不改用下載', async () => {
    const f = fakeEnv({ preferShare: true, share: 'AbortError', canShare: true });
    expect(await saveOrShare(backup(), f.env)).toBe('cancelled');
    expect(f.shared).toHaveLength(1);
    expect(f.downloaded).toEqual([]);
  });

  it('分享選單打不開（瀏覽器不允許、檔案不能分享）：改用下載', async () => {
    for (const answer of ['NotAllowedError', 'DataError'] as const) {
      const f = fakeEnv({ preferShare: true, share: answer, canShare: true });
      expect(await saveOrShare(backup(), f.env)).toBe('downloaded');
      expect(f.shared).toHaveLength(1);
      expect(f.downloaded).toEqual([NAME]);
    }
  });

  it('不能分享檔案、沒有分享選單、或檢查時出錯：直接下載', async () => {
    for (const opts of [
      { preferShare: true, share: 'ok', canShare: false },
      { preferShare: true, share: 'ok' },
      { preferShare: true, canShare: true },
      { preferShare: true, share: 'ok', canShare: 'throws' },
    ] as const) {
      const f = fakeEnv(opts);
      expect(await saveOrShare(backup(), f.env)).toBe('downloaded');
      expect(f.shared).toEqual([]);
      expect(f.downloaded).toEqual([NAME]);
    }
  });

  it('電腦、Android：就算瀏覽器能分享檔案也下載（電腦的分享選單不能存成檔案）', async () => {
    const f = fakeEnv({ preferShare: false, share: 'ok', canShare: true });
    expect(await saveOrShare(backup(), f.env)).toBe('downloaded');
    expect(f.shared).toEqual([]);
    expect(f.downloaded).toEqual([NAME]);
  });

  it('分享選單在按下的當下就叫出來（前面沒有 await），瀏覽器才認得是使用者按的', async () => {
    let asked = false;
    const f = fakeEnv({ preferShare: true, share: 'ok', canShare: true });
    const done = saveOrShare(backup(), {
      ...f.env,
      share: async () => {
        asked = true;
      },
    });
    expect(asked).toBe(true);
    expect(await done).toBe('shared');
  });
});
