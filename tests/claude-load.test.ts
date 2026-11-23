// AI 家教的程式（含 Claude SDK）第一次用到才載入（lib/claude.ts 的 loadApi）。
// 網站更新後舊分頁載不到新版的檔案時，main.tsx 會攔下 vite:preloadError（準備重新整理），那次 import() 不丟錯、拿不到模組：
// 要當成載入失敗（給使用者看得懂的說明），不能把空的模組拿去用
import { afterEach, describe, expect, it, vi } from 'vitest';

type Claude = typeof import('../src/lib/claude');

afterEach(() => {
  vi.doUnmock('../src/lib/claude-api');
  vi.resetModules();
});

describe('載入 AI 家教的程式', () => {
  it('import() 沒有丟錯、卻沒拿到可以用的模組：說「載入 AI 家教的程式失敗」，不是丟出看不懂的錯誤', async () => {
    vi.resetModules();
    vi.doMock('../src/lib/claude-api', () => ({}));
    const claude: Claude = await import('../src/lib/claude');
    const req = { apiKey: 'sk-ant-api03-Ab_cd-EF12', model: 'claude-sonnet-5-5', system: 'sys', messages: [{ role: 'user' as const, content: 'こんにちは' }], schema: {} };
    for (const call of [() => claude.callJSON(req), () => claude.testConnection(req.apiKey, req.model)]) {
      const err: unknown = await call().then(
        () => null,
        (e: unknown) => e,
      );
      expect(err).toBeInstanceOf(claude.TutorError);
      expect((err as InstanceType<Claude['TutorError']>).kind).toBe('network');
      expect((err as Error).message).toContain('載入 AI 家教的程式失敗');
    }
  });
});
