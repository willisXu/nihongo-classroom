/**
 * 把檔案交給使用者：下載，或在 iPhone、iPad 上用分享選單（選「儲存到檔案」存下來，或用 AirDrop、郵件傳到另一台裝置）。
 *
 * - iPhone、iPad 從主畫面打開的 App 用下載連結常常存不下來，甚至停在預覽畫面回不去，所以這兩種裝置先用分享選單
 *   （Safari 也一樣，兩邊用起來相同）。
 * - 電腦和 Android 維持下載：電腦的分享選單不能存成檔案；Android 的 Chrome 不能分享 .json 檔。
 * - 不支援分享檔案、或分享選單打不開（例如瀏覽器不允許）：改用下載。使用者自己關掉分享選單：不存。
 */
import { isAppleMobile } from './pwa';

/** shared：交給分享選單了；downloaded：下載了；cancelled：使用者關掉分享選單，沒有存 */
export type SaveOutcome = 'shared' | 'downloaded' | 'cancelled';

export interface SaveEnv {
  /** 這台裝置先用分享選單（iPhone、iPad） */
  preferShare: boolean;
  share?: (data: ShareData) => Promise<void>;
  canShare?: (data: ShareData) => boolean;
  /** 沒有分享選單、或分享選單打不開時的下載 */
  download: (file: Blob, name: string) => void;
}

/** 讓瀏覽器下載一個檔案 */
export function downloadFile(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * 先試分享選單（這台裝置先用分享、而且能分享這個檔），不行就下載。
 * 要在按鈕的點擊裡直接呼叫（中間不要先 await 別的事）：瀏覽器只在使用者剛按過按鈕時才讓網頁打開分享選單。
 */
export async function saveOrShare(file: File, env: SaveEnv): Promise<SaveOutcome> {
  let data: ShareData | null = null;
  try {
    const candidate: ShareData = { files: [file] };
    if (env.preferShare && env.share && env.canShare?.(candidate)) data = candidate;
  } catch {
    data = null;
  }
  if (data && env.share) {
    try {
      await env.share(data);
      return 'shared';
    } catch (e) {
      if ((e as { name?: unknown } | null)?.name === 'AbortError') return 'cancelled';
      // 分享選單打不開（不允許、檔案不能分享…）：改用下載
    }
  }
  env.download(file, file.name);
  return 'downloaded';
}

/** 這個瀏覽器實際的分享選單和下載 */
export function browserSaveEnv(): SaveEnv {
  return {
    preferShare: isAppleMobile(),
    share: typeof navigator.share === 'function' ? (data) => navigator.share(data) : undefined,
    canShare: typeof navigator.canShare === 'function' ? (data) => navigator.canShare(data) : undefined,
    download: downloadFile,
  };
}
