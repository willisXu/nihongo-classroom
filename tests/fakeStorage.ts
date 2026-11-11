/**
 * 測試用的 localStorage：可以設定容量（字數，key 加上值，和 Chromium 的算法一樣），
 * 超過就像瀏覽器一樣丟出 QuotaExceededError，原本的值不變。
 */
export interface FakeStorage {
  data: Map<string, string>;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  clear(): void;
  key(i: number): string | null;
  readonly length: number;
  /** 現在用了幾個字 */
  used(): number;
  /** 容量（字數）；Infinity = 不限 */
  quota: number;
}

export function fakeStorage(initial: Record<string, string> = {}, quota = Infinity): FakeStorage {
  const data = new Map(Object.entries(initial));
  const used = () => [...data].reduce((n, [k, v]) => n + k.length + v.length, 0);
  return {
    data,
    quota,
    used,
    getItem: (k) => data.get(k) ?? null,
    setItem(k, v) {
      const next = used() - (data.has(k) ? k.length + data.get(k)!.length : 0) + k.length + String(v).length;
      if (next > this.quota) throw Object.assign(new Error('QuotaExceededError'), { name: 'QuotaExceededError' });
      data.set(k, String(v));
    },
    removeItem: (k) => void data.delete(k),
    clear: () => data.clear(),
    key: (i) => [...data.keys()][i] ?? null,
    get length() {
      return data.size;
    },
  };
}

/** 另一個分頁寫入後，這個分頁收到的 storage 事件（key 為 null 代表整個清空） */
export function storageEvent(key: string | null): Event {
  return Object.assign(new Event('storage'), { key });
}
