import { memo, use, useEffect, useRef, useState, type MouseEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { lessonIdOf, loadLesson, preloadLesson } from '../data/lessons';
import { LESSON_META, lessonMetaById, unitOf } from '../data/lessons/meta';
import { rowById, originText } from '../data/kana';
import type { KanaRow, Lesson, LessonBlock, LessonWord, Script } from '../data/types';
import { lessonStore, setHomework, setLessonDone } from '../state';
import { useStore } from '../state/store';
import { romaji } from '../lib/romaji';
import { strokeCount } from '../data/strokeCounts';
import { speak } from '../lib/speech';
import { Rich } from '../components/Rich';
import { Ja } from '../components/Ja';
import { Masu, Stamp, Switch } from '../components/Controls';
import { SpeakButton, usePlayFlash } from '../components/Speak';
import { Icon } from '../components/Icon';
import { DialogBlock, ExamplesBlock, GrammarBlock, KanjiBlock, ReadingBlock, VocabBlock } from '../components/CourseBlocks';
import { DrillBlock } from '../components/Drill';
import { readJSON, writeJSON } from '../state/store';
import { usePageTitle } from '../lib/title';
import { jumpToElement, sectionFromHash } from '../lib/jump';

/** 課名裡有假名才標成日文（第 5～8 課的課名「濁音・半濁音」「片假名（一）」是中文也看得懂的漢字） */
const hasKana = (t: string) => /[\u3041-\u3096\u30a1-\u30fa]/u.test(t);

/**
 * 跳到課文的某一段，並把焦點放在段落標題（鍵盤和讀屏軟體才會從那裡接著讀）。
 * 直接跳、不平滑捲動：畫面外的段落還沒排版，平滑捲動會停在錯的地方（見 lib/jump.ts）。
 * settle：好了以後再對齊一次（使用者在那之前捲過就不做）；回傳停掉這次跳轉的函式
 */
function goToSection(id: string, settle?: PromiseLike<unknown>): (() => void) | undefined {
  const el = document.getElementById(id);
  return el ? jumpToElement(el, el.querySelector<HTMLElement>('h2'), settle) : undefined;
}

/** 振假名（漢字上面的讀音）顯示或隱藏：整個 N5 課程一起記住 */
const FURI_KEY = 'nk.furigana';

export default function LessonPage() {
  const { id } = useParams();
  // 課文一課一個檔，打開才下載（下載時顯示版面的「載入中」）
  const lesson = use(loadLesson(lessonIdOf(id)));
  return <LessonView key={lesson?.id ?? 'none'} lesson={lesson} />;
}

function LessonView({ lesson }: { lesson: Lesson | undefined }) {
  const progress = useStore(lessonStore);
  const [furi, setFuriState] = useState(() => readJSON(FURI_KEY) !== false);
  const setFuri = (v: boolean) => {
    setFuriState(v);
    writeJSON(FURI_KEY, v);
  };
  // 先下載下一課，按「下一課」不用等
  useEffect(() => {
    if (lesson) preloadLesson(lesson.id + 1);
  }, [lesson]);
  const location = useLocation();
  const navigate = useNavigate();
  usePageTitle(lesson ? `第 ${lesson.id} 課 ${lesson.title}` : '找不到這一課');

  // 網址帶段落（例如分享的連結 #/lessons/1#beats）就捲到那一段
  const hashRuns = useRef(0);
  useEffect(() => {
    const target = sectionFromHash(location.hash);
    const first = hashRuns.current++ === 0;
    if (!target) return;
    // 等版面的「換頁回到頂端」做完再捲。直接打開分享連結時，字型載入後版面會變長：
    // 載完再對齊一次，但在那之前已經自己往下捲的話不拉回來（見 lib/jump.ts）
    let stop: (() => void) | undefined;
    const t = window.setTimeout(() => {
      stop = goToSection(target, first ? document.fonts?.ready : undefined);
    }, 0);
    return () => {
      window.clearTimeout(t);
      stop?.();
    };
  }, [location.hash]);

  // 「完成這一課」和「改回未完成」互換時，焦點留在換上來的按鈕
  const toggleRef = useRef<HTMLButtonElement>(null);
  const refocusToggle = useRef(false);
  const isDoneNow = !!(lesson && progress.done[lesson.id]);
  useEffect(() => {
    if (!refocusToggle.current) return;
    refocusToggle.current = false;
    toggleRef.current?.focus();
  }, [isDoneNow]);

  /** 目錄連結：更新網址（可以複製分享），捲到那一段 */
  const tocClick = (e: MouseEvent<HTMLAnchorElement>, sectionId: string) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // 另開分頁照瀏覽器預設
    e.preventDefault();
    if (location.hash === `#${sectionId}`) goToSection(sectionId);
    else navigate({ hash: sectionId }, { replace: true });
  };

  if (!lesson) {
    return (
      <div className="wrap">
        <header className="ph">
          <h1>找不到這一課</h1>
          <p className="lede">
            課程只有第 1 到第 {LESSON_META.length} 課。<Link to="/lessons">回課程列表</Link>
          </p>
        </header>
      </div>
    );
  }

  const isDone = !!progress.done[lesson.id];
  const hwKeys = lesson.homework.map((_, i) => `${lesson.id}:${i}`);
  const hwDone = hwKeys.filter((k) => progress.hw[k]).length;
  const prev = lessonMetaById(lesson.id - 1);
  const next = lessonMetaById(lesson.id + 1);
  const course = lesson.kind === 'course' ? lesson : null;
  // 「用單字卡練這些字」只放在最後一組單字下面
  const lastVocab = lesson.sections.flatMap((s) => s.blocks).filter((b) => b.type === 'vocab').pop();
  const unit = course ? unitOf(course.unit) : undefined;

  return (
    <div className={`wrap${course && !furi ? ' furi-off' : ''}`}>
      <header className="ph">
        <p className="eyebrow">
          第 {lesson.id} 課{unit ? ` · 第 ${unit.n} 單元「${unit.title}」` : ''} · 約 {lesson.minutes} 分鐘{isDone ? ' · 已完成' : ''}
        </p>
        <h1>{lesson.headline}</h1>
        <p className="lede">
          <Rich text={lesson.summary} />
        </p>
        {course ? (
          <div className="goals">
            <p className="goals-h">學完這一課，你可以：</p>
            <ul>
              {course.goals.map((g, i) => (
                <li key={i}>
                  <Rich text={g} />
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <ol className="toc">
          {lesson.sections.map((s) => (
            <li key={s.id}>
              <a href={`#/lessons/${lesson.id}#${s.id}`} onClick={(e) => tocClick(e, s.id)}>
                {s.title}
              </a>
            </li>
          ))}
          <li>
            <a href={`#/lessons/${lesson.id}#homework`} onClick={(e) => tocClick(e, 'homework')}>
              作業
            </a>
          </li>
        </ol>
        {course ? (
          <div className="btn-row">
            {course.words.length ? (
              <Link className="btn" to={`/review/lesson-${lesson.id}`}>
                <Icon name="cards" size={17} /> 單字卡練這一課的單字
              </Link>
            ) : null}
            {course.kanji ? (
              <Link className="btn" to={`/writing?chars=${encodeURIComponent(course.kanji)}`}>
                <Icon name="pencil" size={17} /> 手寫這一課的漢字
              </Link>
            ) : null}
            {course.tutor ? (
              <Link className="btn" to={`/tutor?scenario=${course.tutor}`}>
                <Icon name="chat" size={17} /> 和 AI 家教練習
              </Link>
            ) : null}
            <Switch id="furi" checked={furi} onChange={setFuri}>
              漢字標讀音
            </Switch>
          </div>
        ) : (
          <div className="btn-row">
            <Link className="btn" to={`/practice?lesson=${lesson.id}`}>
              <Icon name="target" size={17} /> 練這一課的假名
            </Link>
            <Link className="btn" to={`/writing?lesson=${lesson.id}`}>
              <Icon name="pencil" size={17} /> 手寫這一課的字
            </Link>
          </div>
        )}
      </header>

      {lesson.sections.map((s, i) => (
        <section key={s.id} id={s.id} className="block lsec" aria-labelledby={`h-${s.id}`}>
          <h2 id={`h-${s.id}`} className="sec-h" tabIndex={-1}>
            <span className="secnum" aria-hidden="true">
              {i + 1}
            </span>
            {s.title}
          </h2>
          {s.blocks.map((b, j) => (
            <Block key={j} block={b} lessonId={lesson.id} deckLink={b === lastVocab} />
          ))}
        </section>
      ))}

      <section id="homework" className="block lsec" aria-labelledby="h-homework">
        <h2 id="h-homework" className="sec-h" tabIndex={-1}>
          <span className="secnum" aria-hidden="true">
            {lesson.sections.length + 1}
          </span>
          今天的作業
        </h2>
        <ul className="hw">
          {lesson.homework.map((h, i) => {
            const key = `${lesson.id}:${i}`;
            const item = typeof h === 'string' ? { text: h } : h;
            return (
              <li key={key}>
                <label htmlFor={`hw-${key}`}>
                  <input id={`hw-${key}`} type="checkbox" checked={!!progress.hw[key]} onChange={(e) => setHomework(key, e.target.checked)} />
                  <span>
                    <Rich text={item.text} />
                  </span>
                </label>
                {/* 寫句子的作業：參考答案和自我檢查先收起來，寫完再打開對照（不用 AI 家教也能自己檢查） */}
                {item.answers?.length || item.check?.length ? (
                  <details className="hw-ref">
                    <summary>{item.answers?.length ? '寫完再看：自我檢查和參考答案' : '寫完再看：自我檢查'}</summary>
                    {item.check?.length ? (
                      <ul className="hw-check">
                        {item.check.map((c, j) => (
                          <li key={j}>
                            <Rich text={c} />
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    {item.answers?.length ? (
                      <>
                        <p className="hw-ref-h">參考答案（寫法不只一種，意思對、文法對就好）</p>
                        <ul className="hw-answers">
                          {item.answers.map((a, j) => (
                            <li key={j}>
                              <Ja text={a} />
                            </li>
                          ))}
                        </ul>
                      </>
                    ) : null}
                  </details>
                ) : null}
              </li>
            );
          })}
        </ul>
        <div className="finish-row">
          {isDone ? (
            <>
              <p className="done-note">
                <Icon name="check" size={18} /> 這一課已完成
              </p>
              <button
                ref={toggleRef}
                type="button"
                className="linkbtn"
                onClick={() => {
                  refocusToggle.current = true;
                  setLessonDone(lesson.id, false);
                }}
              >
                改回未完成
              </button>
            </>
          ) : (
            <>
              <button
                ref={toggleRef}
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  refocusToggle.current = true;
                  setLessonDone(lesson.id, true);
                }}
              >
                <Icon name="check" size={17} /> 完成第 {lesson.id} 課
              </button>
              <p className="small">
                作業完成 {hwDone}/{lesson.homework.length}
                {hwDone < lesson.homework.length ? '，做完再按也可以。' : '，可以進下一課了。'}
              </p>
            </>
          )}
        </div>
        {course?.companion?.length ? (
          <div className="companion">
            <p className="companion-h">想多練習：可以搭配的教材</p>
            <ul>
              {course.companion.map((c, i) => (
                <li key={i}>
                  <Rich text={c} />
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {lesson.next ? (
          <div className="nextup">
            <p className="eyebrow">{next ? '下一課' : '接下來'}</p>
            <p>
              <Rich text={lesson.next} />
            </p>
          </div>
        ) : null}
      </section>

      <nav className="pager" aria-label="上一課與下一課">
        {prev ? (
          <Link className="btn" to={`/lessons/${prev.id}`}>
            <Icon name="arrow-left" size={17} /> 第 {prev.id} 課 <span className="ja" lang={hasKana(prev.title) ? 'ja' : undefined}>{prev.title}</span>
          </Link>
        ) : (
          <span />
        )}
        {next ? (
          <Link className="btn" to={`/lessons/${next.id}`}>
            第 {next.id} 課 <span className="ja" lang={hasKana(next.title) ? 'ja' : undefined}>{next.title}</span> <Icon name="arrow-right" size={17} />
          </Link>
        ) : (
          <Link className="btn" to="/lessons">
            回課程列表 <Icon name="arrow-right" size={17} />
          </Link>
        )}
      </nav>
    </div>
  );
}

/* ---------------- 區塊 ---------------- */

/**
 * memo：勾作業、切換振假名時課文頁會重畫，課文本身（props 都是不會變的課文資料）不用跟著重畫
 * （第 56 課有一千多個元件，不然每勾一次都整課重畫）。
 */
const Block = memo(function Block({ block, lessonId, deckLink }: { block: LessonBlock; lessonId: number; deckLink: boolean }) {
  switch (block.type) {
    case 'p':
      return (
        <p className="prose">
          <Rich text={block.text} />
        </p>
      );
    case 'kana':
      return <KanaBlock rows={block.rows} script={block.script} title={block.title} />;
    case 'callout':
      return (
        <div className="callout">
          <Stamp>{block.label}</Stamp>
          {block.items.length === 1 ? (
            <p>
              <Rich text={block.items[0]} />
            </p>
          ) : (
            <ul>
              {block.items.map((t, i) => (
                <li key={i}>
                  <Rich text={t} />
                </li>
              ))}
            </ul>
          )}
        </div>
      );
    case 'words':
      return <WordsBlock title={block.title} items={block.items} note={block.note} maskable={block.maskable} loan={block.variant === 'loan'} />;
    case 'pairs':
      return (
        <div className="pairs-block">
          {block.title ? <h3 className="rowtitle">{block.title}</h3> : null}
          <ul className="pairs">
            {block.items.map((p, i) => (
              <li key={i}>
                <WordCard w={p.a} />
                <span className="pair-vs" aria-hidden="true">
                  ↔
                </span>
                <WordCard w={p.b} />
                {p.note ? (
                  <span className="pair-note">
                    <Rich text={p.note} />
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      );
    case 'sentence':
      return (
        <div className="card sent-card">
          <div className="sent-legend" aria-hidden="true">
            <span className="lg s-kanji">漢字</span>
            <span className="lg s-hira">平假名</span>
            <span className="lg s-kata">片假名</span>
          </div>
          <p className="sent" lang="ja">
            {block.segments.map((seg, i) =>
              seg.kind === 'plain' ? (
                <span key={i} className="seg seg-plain">
                  {seg.text}
                </span>
              ) : (
                <span key={i} className={`seg s-${seg.kind}`}>
                  <span>{seg.ruby ? <ruby>{seg.text}<rt>{seg.ruby}</rt></ruby> : seg.text}</span>
                  <span className="seg-l" lang="zh-Hant-TW">
                    {seg.kind === 'kanji' ? '漢' : seg.kind === 'hira' ? '平' : '片'}
                  </span>
                </span>
              ),
            )}
          </p>
          <div className="sent-foot">
            <SpeakButton text={block.say}>播放整句</SpeakButton>
            <p className="sent-read">
              <span className="rm">{block.romaji}</span>
              <span>{block.zh}</span>
            </p>
          </div>
        </div>
      );
    case 'scripts':
      return (
        <div className="trio">
          <article className="card tri h">
            <p className="tri-name">
              平假名<span lang="ja">ひらがな</span>
            </p>
            <p className="tri-eg" lang="ja">
              あいう
            </p>
            <p>由漢字的草書簡化而來，線條圓滑。日文原有的詞、助詞、動詞的語尾都用它，所以最先學。</p>
          </article>
          <article className="card tri k">
            <p className="tri-name">
              片假名<span lang="ja">カタカナ</span>
            </p>
            <p className="tri-eg" lang="ja">
              アイウ
            </p>
            <p>多半取漢字的一部分而來，線條有稜角。用來寫外來語、外國人名地名、擬聲詞，或表示強調。</p>
          </article>
          <article className="card tri c">
            <p className="tri-name">
              漢字<span lang="ja">かんじ</span>
            </p>
            <p className="tri-eg" lang="ja">
              私好駅
            </p>
            <p>和中文同源，意思常常猜得到，但讀音要另外學，同一個字常有好幾種念法。</p>
          </article>
        </div>
      );
    case 'fontcompare':
      return (
        <figure className="fontcmp-wrap">
          <div className="fontcmp">
            <div>
              <div className="fc-k hand" lang="ja">
                {block.chars}
              </div>
              <p className="fc-cap">{block.labels?.[0] ?? '手寫（教科書體）：筆畫分開'}</p>
            </div>
            <div>
              <div className="fc-k print" lang="ja">
                {block.chars}
              </div>
              <p className="fc-cap">{block.labels?.[1] ?? '電腦字型（黑體）：常連成一筆'}</p>
            </div>
          </div>
          {block.caption ? (
            <figcaption>
              <Rich text={block.caption} />
            </figcaption>
          ) : null}
        </figure>
      );
    case 'table':
      return <LessonTable head={block.head} rows={block.rows} />;
    case 'dialog':
      return <DialogBlock title={block.title} scene={block.scene} lines={block.lines} />;
    case 'reading':
      return <ReadingBlock title={block.title} scene={block.scene} lines={block.lines} />;
    case 'grammar':
      return <GrammarBlock title={block.title} form={block.form} points={block.points} examples={block.examples} />;
    case 'examples':
      return <ExamplesBlock title={block.title} items={block.items} />;
    case 'vocab':
      return <VocabBlock title={block.title} items={block.items} note={block.note} lessonId={deckLink ? lessonId : undefined} />;
    case 'kanji':
      return <KanjiBlock items={block.items} />;
    case 'drill':
      return <DrillBlock title={block.title} intro={block.intro} items={block.items} />;
  }
});

/**
 * 課文表格：手機上跟著畫面寬度折行，平常不必左右捲動，也就不多佔一次 Tab。
 * 真的比畫面寬時（例如把字放得很大），才變成可以用鍵盤捲動、有名稱的區塊。
 */
function LessonTable({ head, rows }: { head: string[]; rows: string[][] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [overflow, setOverflow] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => setOverflow(el.scrollWidth > el.clientWidth + 1);
    // 第一次檢查也交給 ResizeObserver（開始觀察後，排版完會回呼一次）：
    // 在這裡直接讀 scrollWidth 會強迫整頁立刻排版，長課文在手機上要多卡好幾百毫秒
    if (typeof ResizeObserver !== 'function') {
      check();
      return;
    }
    const ro = new ResizeObserver(check);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => ro.disconnect();
  }, []);
  const scroll = overflow ? { tabIndex: 0, role: 'region', 'aria-label': `表格：${head.filter(Boolean).join('、')}（可左右捲動）` } : {};
  return (
    <div ref={ref} className="table-scroll" {...scroll}>
      <table className="ltable">
        <thead>
          <tr>
            {/* 左上角空白的格子（例如變化表）用 td：空的欄標題念不出東西 */}
            {head.map((h, i) =>
              h ? (
                <th key={i} scope="col">
                  {h}
                </th>
              ) : (
                <td key={i} />
              ),
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j}>
                  <Rich text={c} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function KanaBlock({ rows, script, title }: { rows: string[]; script: Script; title?: string }) {
  const list = rows.map((r) => rowById(r)).filter((r): r is KanaRow => !!r);
  return (
    <div className="kana-block">
      {title ? (
        <h3 className="rowtitle" lang="ja">
          {title}
        </h3>
      ) : null}
      {list.map((row) => (
        <KanaRowView key={row.id} row={row} script={script} showLabel={list.length > 1} />
      ))}
    </div>
  );
}

function KanaRowView({ row, script, showLabel }: { row: KanaRow; script: Script; showLabel: boolean }) {
  const cells = row.cells;
  const filled = cells.filter((c): c is NonNullable<typeof c> => !!c);
  return (
    <div className="kana-row">
      {showLabel ? (
        <p className="row-label" lang="ja">
          {script === 'h' ? row.label : row.kLabel}
        </p>
      ) : null}
      <div className={`row5 ${filled.length < 5 ? 'row-sparse' : ''}`}>
        {cells.map((c, i) => {
          if (!c) return <span key={i} className="mbtn-empty" aria-hidden="true" />;
          const ch = script === 'h' ? c.h : c.k;
          const ghost = script === 'h' ? c.ho : c.ko ?? undefined;
          return <KanaButton key={ch} ch={ch} romaji={c.r} ghost={ghost} />;
        })}
      </div>
      {row.tip ? <p className="row-tip">{row.tip}</p> : null}
      {filled.some((c) => c.tip) ? (
        <ul className="knotes">
          {filled.map((c) => {
            const ch = script === 'h' ? c.h : c.k;
            const strokes = strokeCount(ch);
            const example = script === 'h' ? c.ex : c.kx;
            return (
              <li key={ch}>
                <span className="kn-k" lang="ja">
                  {ch}
                </span>
                <span className="kn-r">{c.r}</span>
                <span className="kn-t">
                  {script === 'h' ? (
                    <>
                      {c.zy ? <span className="zy">{c.zy}</span> : null}
                      {c.tip}
                    </>
                  ) : example ? (
                    <>
                      例：
                      <button type="button" className="say-inline" lang="ja" onClick={() => speak(example[0])}>
                        {example[0]}
                      </button>
                      （{example[1]}）
                    </>
                  ) : (
                    c.tipK ?? c.tip
                  )}
                </span>
                <span className="kn-o">
                  {originText(c, script)}
                  {strokes ? ` · ${strokes} 畫` : ''}
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

function KanaButton({ ch, romaji: r, ghost }: { ch: string; romaji: string; ghost?: string }) {
  const [on, flash] = usePlayFlash();
  return (
    <button
      type="button"
      className={`mbtn ${on ? 'is-playing' : ''}`}
      onClick={() => {
        speak(ch);
        flash();
      }}
    >
      <span className="sr-only">播放 </span>
      <Masu ch={ch} ghost={ghost} />
      <span className="romaji">{r}</span>
    </button>
  );
}

function WordsBlock({ title, items, note, maskable, loan }: { title?: string; items: LessonWord[]; note?: string; maskable?: boolean; loan?: boolean }) {
  const [mask, setMask] = useState(false);
  const [maskId] = useState(() => `mask-${Math.random().toString(36).slice(2, 8)}`);
  return (
    <div className="words-block">
      {title || maskable ? (
        <div className="h3row">
          {title ? <h3 className="rowtitle">{title}</h3> : <span />}
          {maskable ? (
            <Switch id={maskId} checked={mask} onChange={setMask}>
              遮住拼音
            </Switch>
          ) : null}
        </div>
      ) : null}
      <div className={`words ${mask ? 'mask-r' : ''} ${loan ? 'loans' : ''}`}>
        {items.map((w, i) => (
          <WordCard key={i} w={w} loan={loan} />
        ))}
      </div>
      {note ? (
        <p className="small">
          <Rich text={note} />
        </p>
      ) : null}
    </div>
  );
}

function WordCard({ w, loan }: { w: LessonWord; loan?: boolean }) {
  const [on, flash] = usePlayFlash();
  const r = w.r ?? romaji(w.ja);
  return (
    <button
      type="button"
      className={`word ${on ? 'is-playing' : ''}`}
      onClick={() => {
        speak(w.ja);
        flash();
      }}
    >
      {loan ? <span className="w-zh">{w.zh}</span> : null}
      <span className="w-ja" lang="ja">
        {w.ja}
      </span>
      <span className="w-r">{r}</span>
      {!loan ? (
        <span className="w-zh">
          {w.zh}
          {w.kanji && w.kanji !== w.zh ? (
            <span className="w-kanji" lang="ja">
              {' '}
              {w.kanji}
            </span>
          ) : null}
        </span>
      ) : null}
      {w.note ? <span className="w-note">{w.note}</span> : null}
    </button>
  );
}
