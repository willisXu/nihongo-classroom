/**
 * 測 service worker 用的假瀏覽器環境：在 node 的 vm 裡執行建置出來的 sw.js，
 * 快取（caches）和網路（fetch）都是假的，可以讓某個網址離線、變慢、回錯的內容。
 * tests/pwa.test.ts、tests/sw-update.test.ts 共用。
 */
import { runInNewContext } from 'node:vm';
import { buildServiceWorker } from '../scripts/nk-pwa.mjs';

type Listener = (event: unknown) => void;
export type Route = { status?: number; body?: string; delay?: number; redirected?: boolean; type?: string } | 'offline';

export const LIVE = 'https://example.github.io/nihongo-classroom/';
export const LOCAL = 'http://localhost:5288/';
export const INDEX_HTML = '<script type="module" src="./assets/index-A1.js"></script><link rel="stylesheet" href="./assets/index-B2.css">';
export const SITE = [
  { path: 'index.html', content: INDEX_HTML },
  { path: 'assets/index-A1.js', content: 'main' },
  { path: 'assets/index-B2.css', content: 'css' },
  { path: 'assets/Lesson-C3.js', content: 'lesson' },
  { path: 'assets/kana-0-D4.woff2', content: 'font' },
  { path: 'favicon.svg', content: '<svg/>' },
];

export class FakeCache {
  entries = new Map<string, { body: string; status: number; redirected?: boolean; type?: string }>();
  async match(url: string) {
    const e = this.entries.get(url);
    return e ? new Response(e.body, { status: e.status, headers: e.type ? { 'content-type': e.type } : {} }) : undefined;
  }
  async put(url: string, res: Response) {
    this.entries.set(url, { body: await res.text(), status: res.status, redirected: res.redirected, type: res.headers.get('content-type') ?? undefined });
  }
  async delete(url: string) {
    return this.entries.delete(url);
  }
}

/**
 * 執行一份 sw.js。routes：每個網址的假回應（之後改 routes 也算數）；
 * stores：瀏覽器裡的快取，要模擬同一台裝置先後裝好幾版時傳同一個進來
 */
export function setup(scope: string, routes: Record<string, Route>, site = SITE, stores = new Map<string, FakeCache>()) {
  const { code } = buildServiceWorker(site);
  const listeners = new Map<string, Listener>();
  const fetched: string[] = [];
  let skipped = false;
  let claimed = false;

  const caches = {
    async open(name: string) {
      if (!stores.has(name)) stores.set(name, new FakeCache());
      return stores.get(name)!;
    },
    async match(url: string) {
      for (const c of stores.values()) {
        const hit = await c.match(url);
        if (hit) return hit;
      }
      return undefined;
    },
    async keys() {
      return [...stores.keys()];
    },
    async delete(name: string) {
      return stores.delete(name);
    },
  };

  const cacheModes = new Map<string, string | undefined>();
  const fakeFetch = (input: string | { url: string }, init?: { cache?: string }) => {
    const url = typeof input === 'string' ? input : input.url;
    fetched.push(url);
    cacheModes.set(url, init?.cache);
    const r = routes[url] ?? { status: 404, body: 'not found' };
    if (r === 'offline') return Promise.reject(new TypeError('Failed to fetch'));
    const res = () => {
      const out = new Response(r.body ?? '', { status: r.status ?? 200, headers: r.type ? { 'content-type': r.type } : {} });
      // 經過轉址的回應（Response 建構子做不出來，直接改掉）
      if (r.redirected) Object.defineProperty(out, 'redirected', { value: true });
      return out;
    };
    return r.delay ? new Promise<Response>((resolve) => setTimeout(() => resolve(res()), r.delay)) : Promise.resolve(res());
  };

  const self = {
    registration: { scope },
    location: new URL('sw.js', scope),
    addEventListener: (type: string, fn: Listener) => listeners.set(type, fn),
    skipWaiting: async () => {
      skipped = true;
    },
    clients: {
      claim: async () => {
        claimed = true;
      },
    },
  };
  // 計時一律縮短，測「等太久就用快取」不用真的等 3 秒
  const fastTimeout = (fn: () => void, ms: number) => setTimeout(fn, Math.min(ms, 5));
  runInNewContext(code, { self, caches, fetch: fakeFetch, URL, Response, setTimeout: fastTimeout, console });

  async function lifecycle(type: 'install' | 'activate') {
    let done: Promise<unknown> = Promise.resolve();
    listeners.get(type)!({ waitUntil: (p: Promise<unknown>) => (done = p) });
    await done;
  }
  /** 回傳 service worker 的回應；沒有接手（交給瀏覽器照常處理）時回傳 null */
  async function request(url: string, init: { mode?: string; method?: string } = {}) {
    let answer = null as Promise<Response> | null;
    listeners.get('fetch')!({
      request: { url, mode: init.mode ?? 'cors', method: init.method ?? 'GET' },
      respondWith: (p: Promise<Response>) => (answer = p),
    });
    return answer;
  }
  return { lifecycle, request, stores, fetched, cacheModes, state: () => ({ skipped, claimed }) };
}

/** 整個網站都連得到 */
export function online(scope: string, site = SITE): Record<string, Route> {
  return Object.fromEntries(site.map((f) => [new URL(f.path, scope).href, { body: f.content }]));
}
