import { useSyncExternalStore } from 'react';

/** localStorage 讀寫：封鎖網站資料或空間已滿時會丟例外；讀取失敗當作沒有資料，寫入失敗會記下來提醒使用者。 */
function readRaw(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function parseRaw(raw: string | null): unknown {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

export function readJSON(key: string): unknown {
  return parseRaw(readRaw(key));
}

/* ---------- 存檔失敗偵測：封鎖網站資料、空間已滿等情況要讓使用者知道 ---------- */
let saveFailed = false;
const healthListeners = new Set<() => void>();
function markSaveFailed() {
  if (saveFailed) return;
  saveFailed = true;
  healthListeners.forEach((l) => l());
}

export const storageHealth = {
  /** 這次開啟網站後，有沒有存檔失敗過 */
  failed: (): boolean => saveFailed,
  subscribe(listener: () => void): () => void {
    healthListeners.add(listener);
    return () => healthListeners.delete(listener);
  },
  /** 開站時先試寫一次，及早發現存不進去的瀏覽器 */
  probe(): void {
    try {
      localStorage.setItem('nk.probe', '1');
      localStorage.removeItem('nk.probe');
    } catch {
      markSaveFailed();
    }
  },
};

/* ---------- 空間不夠時可以先放掉的資料（匯入前留的那一份，見 state/index.ts 的 preImportStore） ---------- */
// 用註冊的：state/index.ts 依賴這個檔，這個檔不能反過來 import 它
let freeSpace: (() => boolean) | undefined;

/** 註冊「一般的寫入存不進去時先放掉什麼」：放掉了就回傳 true，剛才那一筆會再存一次 */
export function onStorageFull(free: () => boolean): void {
  freeSpace = free;
}

/** quiet：存不進去時先不跳出提醒，由呼叫的人自己處理（例如匯入備份失敗時整份換回去，見 state/index.ts） */
function writeRaw(key: string, text: string, quiet: boolean): boolean {
  try {
    localStorage.setItem(key, text);
    return true;
  } catch {
    // quiet 的寫入（匯入、復原）自己管匯入前留的那一份，這裡不動它
    if (quiet) return false;
    // 一般的寫入存不進去（多半是空間滿了）：先放掉可以犧牲的那一份，放掉了就再存一次
    if (freeSpace?.()) {
      try {
        localStorage.setItem(key, text);
        return true;
      } catch {
        /* 還是存不進去：照下面提醒 */
      }
    }
    // 頁面照常運作（資料仍在記憶體裡），但要提醒使用者重新整理後會不見
    markSaveFailed();
    return false;
  }
}

export function writeJSON(key: string, value: unknown): void {
  writeRaw(key, JSON.stringify(value), false);
}

/** 寫入，回傳有沒有存進去；存不進去時不跳出提醒，由呼叫的人自己處理（例如匯入前的紀錄存不進去時，設定頁另外說明） */
export function tryWriteJSON(key: string, value: unknown): boolean {
  return writeRaw(key, JSON.stringify(value), true);
}

/**
 * 讀得到 localStorage 嗎：封鎖網站資料時連讀都不行（空間已滿時讀得到、寫不進去）。
 * 讀不到的話紀錄本來就只在記憶體裡，瀏覽器裡的不會被改到
 */
export function storageReadable(): boolean {
  try {
    localStorage.getItem('nk.probe');
    return true;
  } catch {
    return false;
  }
}

export function removeKey(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

export interface Store<T> {
  key: string;
  get(): T;
  set(next: T | ((prev: T) => T)): void;
  subscribe(listener: () => void): () => void;
  /**
   * 從外部資料（匯入備份）重新載入；回傳有沒有存進 localStorage（存不進去時記憶體裡仍是新的資料）。
   * quiet：存不進去時先不跳出提醒（匯入時整份換回去，見 state/index.ts 的 importBackup）
   */
  load(raw: unknown, quiet?: boolean): boolean;
  /** 把外部資料整理成正確形狀，但不載入（匯入前先看備份的內容） */
  parse(raw: unknown): T;
  reset(): void;
  /** 現在存在 localStorage 裡的字數（匯入失敗、換回去的時候排順序用） */
  size(): number;
}

/**
 * 會自動存進 localStorage 的小型狀態。
 * normalize 負責把舊版或壞掉的資料修成正確形狀（不認得的欄位要原樣留著，見 state/index.ts 開頭的說明）。
 */
export function createStore<T>(key: string, initial: () => T, normalize: (raw: unknown) => T): Store<T> {
  // 上次從 localStorage 讀到、或寫進去的字串（寫入失敗時不變：仍是 localStorage 裡的那一份）
  let saved = readRaw(key);
  let state: T = normalize(parseRaw(saved));
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((l) => l());
  const reload = () => {
    saved = readRaw(key);
    state = normalize(parseRaw(saved));
  };
  const save = (quiet: boolean): boolean => {
    const text = JSON.stringify(state);
    const ok = writeRaw(key, text, quiet);
    if (ok) saved = text;
    return ok;
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('storage', (e) => {
      // key 為 null 代表另一個分頁清空了整個 localStorage
      if (e.key !== key && e.key !== null) return;
      reload();
      emit();
    });
    // 按「上一頁」從瀏覽器的快取（bfcache）回來：在快取裡的這段時間收不到 storage 事件，另一個分頁改過的話重新讀
    window.addEventListener('pageshow', (e) => {
      if (!e.persisted || readRaw(key) === saved) return;
      reload();
      emit();
    });
  }

  return {
    key,
    get: () => state,
    set(next) {
      if (typeof next === 'function') {
        // 兩個分頁幾乎同時寫入：另一個分頁剛寫的，這個分頁可能還沒收到 storage 事件，記憶體裡還是舊的那一份。
        // 先比對 localStorage 裡的是不是自己上次讀到、寫進去的那一份；不是就先讀進來再改，才不會蓋掉另一個分頁剛記的
        let reloaded = false;
        if (readRaw(key) !== saved) {
          reload();
          reloaded = true;
        }
        const changed = (next as (p: T) => T)(state);
        if (changed === state) {
          // 沒有改：不用再寫一次（剛讀進另一個分頁的資料時，畫面還是要更新）
          if (reloaded) emit();
          return;
        }
        state = changed;
      } else {
        state = next;
      }
      save(false);
      emit();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    load(raw, quiet = false) {
      state = normalize(raw);
      const ok = save(quiet);
      emit();
      return ok;
    },
    parse: normalize,
    reset() {
      state = initial();
      removeKey(key);
      saved = null;
      emit();
    },
    size: () => saved?.length ?? 0,
  };
}

export function useStore<T>(store: Store<T>): T {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}

/* ---------- 形狀檢查小工具 ---------- */
export const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
export const num = (v: unknown, d = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
export const bool = (v: unknown, d = false): boolean => (typeof v === 'boolean' ? v : d);
export const str = (v: unknown, d = ''): string => (typeof v === 'string' ? v : d);
export function oneOf<T extends string>(v: unknown, list: readonly T[], d: T): T {
  return typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : d;
}
/**
 * 資料裡的 key（卡片 id、漢字…）可以當成一般欄位用：手改過的備份裡的 __proto__ 不收，
 * 不然 out[key] = … 會改到物件的原型
 */
export const plainKey = (k: string): boolean => k !== '__proto__';
