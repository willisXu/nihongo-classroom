/**
 * 網址帶的段落（#/lessons/9#practice 的 practice，location.hash 是「#practice」）。
 * % 編碼壞掉的（例如分享時網址被截斷成 %E0%A4）照原樣用：找不到那一段就不捲，不要整頁變成錯誤畫面
 */
export function sectionFromHash(hash: string): string {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/** 上一次跳轉還在對齊的話先停掉，不然兩次跳轉會搶著對齊 */
let current: AbortController | null = null;

/** 跳完以後看多久（毫秒）：畫面外的段落排版、字型載入，大多在這段時間內完成 */
const WATCH_MS = 1500;

/** 使用者自己動了（捲動、點了別的地方、按鍵）就不再對齊 */
const USER_INPUT = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;

/**
 * 跳完以後，這一格畫面要不要再對齊一次。
 * top：目標離畫面上緣多遠，y：頁面捲到哪裡（上一格畫面的是 lastTop、lastY）。
 * - 'stop'：目標在頁面裡的位置（top + y）沒變、頁面卻捲動了，是使用者自己捲的（例如拖捲軸：不一定有任何事件）。
 * - 'align'：目標被版面推開了（旁邊的區塊排出真正的高度、字型載入）。這時瀏覽器的捲動錨點常常也會捲動頁面，
 *   所以不能只看「頁面捲動過」就當成使用者捲的。
 * - 'keep'：沒有動，接著看。
 */
export function alignStep(top: number, y: number, lastTop: number, lastY: number): 'stop' | 'align' | 'keep' {
  const scrolled = Math.abs(y - lastY) > 1;
  const moved = Math.abs(top + y - (lastTop + lastY)) > 1;
  if (scrolled && !moved) return 'stop';
  return Math.abs(top - lastTop) > 1 ? 'align' : 'keep';
}

/**
 * 跳到頁面的某一段（照 scroll-margin-top 對齊畫面上方），焦點放到 focusEl（鍵盤和讀屏軟體從那裡接著讀）。
 * 課文目錄、課程列表、模擬考的跳轉都用這個。回傳的函式可以停掉這次跳轉還沒做完的對齊（例如離開這一頁）。
 *
 * 長頁面畫面外的段落（課文每一節裡的區塊也是）先不排版（content-visibility: auto，先用預估的高度），所以：
 * - 不平滑捲動：平滑捲動一開始就用預估高度算好終點，捲的途中段落排出真正的高度，會停在差好幾千 px 的地方。
 * - 直接跳過去以後，旁邊的區塊排出真正的高度，目標常常被推開（目標在頁尾、捲不到最上面時，例如模擬考的「看成績」，
 *   也會被往下推）：接下來一小段時間，目標被版面推開就再對齊一次；使用者自己捲了、點了、按了鍵就不管。
 * - settle（例如直接打開分享連結時的 document.fonts.ready：字型載入後版面會變長）：等它好了再對齊一次，
 *   同樣是使用者在那之前動過就不做，不會把已經往下捲的人拉回段落標題。
 */
export function jumpToElement(el: HTMLElement, focusEl: HTMLElement | null = el, settle?: PromiseLike<unknown>): () => void {
  current?.abort();
  const ac = new AbortController();
  current = ac;
  for (const type of USER_INPUT) window.addEventListener(type, () => ac.abort(), { capture: true, passive: true, signal: ac.signal });

  let lastTop = 0;
  let lastY = 0;
  let until = 0;
  // 還在對齊（running）、還在等 settle（settling）：兩個都結束了才不再聽使用者的動作
  let running = false;
  let settling = !!settle;
  const end = () => {
    if (!running && !settling) ac.abort();
  };
  const check = () => {
    if (ac.signal.aborted) return;
    if (!el.isConnected || performance.now() > until) {
      running = false;
      end();
      return;
    }
    const step = alignStep(el.getBoundingClientRect().top, window.scrollY, lastTop, lastY);
    if (step === 'stop') {
      ac.abort();
      return;
    }
    if (step === 'align') el.scrollIntoView({ block: 'start' });
    lastTop = el.getBoundingClientRect().top;
    lastY = window.scrollY;
    requestAnimationFrame(check);
  };
  /** 捲過去；接下來 WATCH_MS 內目標被版面推開就再對齊（已經在看的話，從現在起再看 WATCH_MS） */
  const align = () => {
    el.scrollIntoView({ block: 'start' });
    lastTop = el.getBoundingClientRect().top;
    lastY = window.scrollY;
    until = performance.now() + WATCH_MS;
    if (running) return;
    running = true;
    requestAnimationFrame(check);
  };
  align();
  focusEl?.focus({ preventScroll: true });
  if (settle) {
    const settled = () => {
      if (ac.signal.aborted) return;
      settling = false;
      // 上一段對齊結束以後，使用者自己捲了（拖捲軸不一定有事件）：不拉回去
      if (!running && alignStep(el.getBoundingClientRect().top, window.scrollY, lastTop, lastY) === 'stop') {
        ac.abort();
        return;
      }
      if (el.isConnected) align();
      end();
    };
    void Promise.resolve(settle).then(settled, settled);
  }
  return () => ac.abort();
}
