import { describe, expect, it } from 'vitest';
import { buildServiceWorker } from '../scripts/nk-pwa.mjs';
import { FakeCache, INDEX_HTML, LIVE, LOCAL, SITE, online, setup, type Route } from './sw-harness';

/* 部署新版時、更新失敗時的 service worker（假的瀏覽器環境見 sw-harness.ts） */

/** 剛部署的新版：首頁換了主程式（樣式沒變） */
const NEW_HTML = '<script type="module" src="./assets/index-NEW.js"></script><link rel="stylesheet" href="./assets/index-B2.css">';
const NEW_MAIN = `${LIVE}assets/index-NEW.js`;

/** 裝好這一版（SITE）以後，伺服器換成新版：route 是新版主程式的回應 */
async function deployed(scope: string, route: Route) {
  const routes = online(scope);
  const sw = setup(scope, routes);
  await sw.lifecycle('install');
  await sw.lifecycle('activate');
  routes[scope] = { body: NEW_HTML };
  routes[new URL('assets/index-NEW.js', scope).href] = route;
  const open = async () => (await (await sw.request(scope, { mode: 'navigate' }))!).text();
  return { sw, routes, open };
}

describe('剛部署新版時開網站', () => {
  it('新版的主程式也拿到了才用新版', async () => {
    const { sw, open } = await deployed(LIVE, { body: 'new main', type: 'text/javascript' });
    expect(await open()).toBe(NEW_HTML);
    expect(sw.fetched).toContain(NEW_MAIN);
    // 已經在快取裡的樣式不再下載（只有安裝時那一次）
    expect(sw.fetched.filter((u) => u === `${LIVE}assets/index-B2.css`)).toHaveLength(1);
  });

  it('新版的主程式斷線、太慢、或伺服器回了網頁：用快取的上一版，不會白畫面', async () => {
    for (const route of ['offline', { body: 'slow', delay: 50 }, { status: 404, body: 'not found' }, { body: '<!doctype html>', type: 'text/html' }] as Route[]) {
      const { open } = await deployed(LIVE, route);
      expect(await open(), JSON.stringify(route)).toBe(INDEX_HTML);
    }
  });

  it('伺服器上還是同一版：不多下載任何檔', async () => {
    const routes = online(LIVE);
    const sw = setup(LIVE, routes);
    await sw.lifecycle('install');
    const before = sw.fetched.length;
    expect(await (await sw.request(LIVE, { mode: 'navigate' }))!.text()).toBe(INDEX_HTML);
    expect(sw.fetched.slice(before)).toEqual([LIVE]);
  });

  it('快取裡沒有可以退回的版本：照常用伺服器上的新版', async () => {
    const routes = online(LIVE);
    const sw = setup(LIVE, routes); // 沒有安裝過
    routes[LIVE] = { body: NEW_HTML };
    routes[NEW_MAIN] = 'offline';
    expect(await (await sw.request(LIVE, { mode: 'navigate' }))!.text()).toBe(NEW_HTML);
  });

  it('本機版不設等待上限，但新版的主程式拿不到時一樣用快取的上一版', async () => {
    const { open } = await deployed(LOCAL, 'offline');
    expect(await open()).toBe(INDEX_HTML);
    const ok = await deployed(LOCAL, { body: 'new main', type: 'text/javascript', delay: 50 });
    expect(await ok.open()).toBe(NEW_HTML);
  });
});

const INSTALLING = `${LIVE}__nk-installing__`;
/** 另一版的網站（主程式不同） */
const siteV = (tag: string) =>
  SITE.map((f) =>
    f.path === 'index.html'
      ? { ...f, content: f.content.replace('index-A1', `index-${tag}`) }
      : f.path === 'assets/index-A1.js'
        ? { path: `assets/index-${tag}.js`, content: `main ${tag}` }
        : f,
  );
const cacheOf = (site: typeof SITE) => `nk-precache-${buildServiceWorker(site).version}`;

describe('更新失敗留下的快取', () => {
  it('裝好時拿掉「還在安裝」的記號，快取裡只有網站的檔', async () => {
    const sw = setup(LIVE, online(LIVE));
    await sw.lifecycle('install');
    const cache = sw.stores.get(cacheOf(SITE))!;
    expect([...cache.entries.keys()].sort()).toEqual(SITE.map((f) => new URL(f.path, LIVE).href).sort());
  });

  it('安裝失敗時留著記號；同一版下次接著裝，已經下載的不重新下載', async () => {
    const routes = online(LIVE);
    routes[`${LIVE}assets/Lesson-C3.js`] = { status: 500 };
    const stores = new Map<string, FakeCache>();
    await expect(setup(LIVE, routes, SITE, stores).lifecycle('install')).rejects.toThrow('500');
    const cache = stores.get(cacheOf(SITE))!;
    expect(cache.entries.has(INSTALLING)).toBe(true);
    // 一個檔失敗時，其他的照樣下載完（下次要下載的比較少）
    expect(cache.entries.has(`${LIVE}assets/index-A1.js`)).toBe(true);

    routes[`${LIVE}assets/Lesson-C3.js`] = { body: 'lesson' };
    const again = setup(LIVE, routes, SITE, stores);
    await again.lifecycle('install');
    expect(stores.get(cacheOf(SITE))).toBe(cache);
    expect(again.fetched).not.toContain(`${LIVE}assets/index-A1.js`);
    expect(cache.entries.has(INSTALLING)).toBe(false);
  });

  it('連續幾次更新都沒裝完：只留現在用的那一版和正在裝的這一版', async () => {
    const stores = new Map<string, FakeCache>();
    const v1 = SITE;
    await setup(LIVE, online(LIVE, v1), v1, stores).lifecycle('install');
    for (const tag of ['V2', 'V3', 'V4']) {
      const site = siteV(tag);
      const routes = online(LIVE, site);
      routes[`${LIVE}assets/index-${tag}.js`] = 'offline'; // 下載到一半斷網（其他的檔上一版就有，直接沿用）
      await expect(setup(LIVE, routes, site, stores).lifecycle('install')).rejects.toThrow();
      expect([...stores.keys()].sort(), tag).toEqual([cacheOf(v1), cacheOf(site)].sort());
    }
    // 現在用的那一版完整留著（離線照樣能用）
    expect(stores.get(cacheOf(v1))!.entries.size).toBe(SITE.length);
    // 網路好了：新版裝好、啟用後只剩新版
    const v5 = siteV('V5');
    const last = setup(LIVE, online(LIVE, v5), v5, stores);
    await last.lifecycle('install');
    await last.lifecycle('activate');
    expect([...stores.keys()]).toEqual([cacheOf(v5)]);
  });

  it('上一次沒裝完的別版快取裡、這一版也有的檔：先拿來用（不重新下載），裝完才刪掉', async () => {
    const stores = new Map<string, FakeCache>();
    await setup(LIVE, online(LIVE), SITE, stores).lifecycle('install'); // 現在用的版本
    const v2 = [...siteV('V2'), { path: 'assets/extra-E1.js', content: 'extra' }];
    const r2 = online(LIVE, v2);
    r2[`${LIVE}assets/extra-E1.js`] = 'offline';
    await expect(setup(LIVE, r2, v2, stores).lifecycle('install')).rejects.toThrow();
    expect(stores.get(cacheOf(v2))!.entries.has(`${LIVE}assets/index-V2.js`)).toBe(true);
    // 下一版和 v2 用同一個主程式，只是首頁多了一點東西
    const v3 = v2.map((f) => (f.path === 'index.html' ? { ...f, content: `${f.content}<!-- v3 -->` } : f));
    const sw3 = setup(LIVE, online(LIVE, v3), v3, stores);
    await sw3.lifecycle('install');
    expect(sw3.fetched).not.toContain(`${LIVE}assets/index-V2.js`);
    expect([...stores.keys()].sort()).toEqual([cacheOf(SITE), cacheOf(v3)].sort());
    expect(stores.get(cacheOf(v3))!.entries.get(`${LIVE}assets/index-V2.js`)?.body).toBe('main V2');
  });

  it('還沒有記號的舊版網站裝好的快取：安裝時不刪（可能是正在用的那一版），啟用時才清', async () => {
    const stores = new Map<string, FakeCache>();
    const old = new FakeCache();
    old.entries.set(`${LIVE}index.html`, { body: INDEX_HTML, status: 200 });
    stores.set('nk-precache-0123456789ab', old);
    const routes = online(LIVE);
    routes[`${LIVE}assets/Lesson-C3.js`] = 'offline';
    await expect(setup(LIVE, routes, SITE, stores).lifecycle('install')).rejects.toThrow();
    expect(stores.has('nk-precache-0123456789ab')).toBe(true);
  });
});
