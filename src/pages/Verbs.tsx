/**
 * 動詞變化練習（#/verbs）：看辭書形（練辭書形時看ます形），選出或自己打出要變的形。一輪 10 題，答完馬上看規則。
 * 網址參數 form（例如 te、te,ta）指定要練的形，課文的作業會連過來；沒有帶時照進度預選。出題見 lib/verbDrill.ts。
 * 每答一題記一次「練習題」（學習紀錄）；不另外存作答。
 */
import { Suspense, use, useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { VocabItem } from '../data/types';
import { loadDeck } from '../data/vocab/load';
import { lessonStore, logActivity } from '../state';
import { useStore } from '../state/store';
import { usePageTitle } from '../lib/title';
import { focusLost } from '../lib/flashcard';
import {
  DRILL_FORMS, FAKE_ICHIDAN_NOTE, FORM_LABEL, FORM_LESSON, ROUND_SIZE, RULE_SHEET, buildRound, checkTyped, courseReach, defaultForms, formLevel,
  formOf, formVerbs, formsParam, hintOf, learnedForms, parseForms, retryRound, ruleOf, sameForms, verbDeckIds, verbPool, verbSpeech, whyWrong,
  withRuby, type DrillForm, type Mistake, type Question,
} from '../lib/verbDrill';
import { PracticeTabs } from '../components/PracticeTabs';
import { Segmented } from '../components/Controls';
import { Hanamaru } from '../components/Hanamaru';
import { Icon } from '../components/Icon';
import { Ja } from '../components/Ja';
import { Rich } from '../components/Rich';
import { SpeakButton, SpeakIcon } from '../components/Speak';
import './Verbs.css';

type Mode = 'pick' | 'type';

/** 一題的作答：選的選項，或打的字 */
interface Answer {
  pick?: number;
  typed?: string;
  ok: boolean;
  kind?: Mistake;
  /** 打成了別的形（て形題打了た形） */
  other?: DrillForm[];
}

/**
 * 出題要用的牌組：上到的課的字在哪幾副牌組就只下載那幾副（第一次打開顯示「載入中」）。
 * 同樣的牌組只下載一次：React 的 use() 要拿到同一個 Promise。
 */
const itemsCache = new Map<string, Promise<VocabItem[]>>();
function loadItems(key: string): Promise<VocabItem[]> {
  let p = itemsCache.get(key);
  if (!p) {
    p = Promise.all(key.split(',').map((id) => loadDeck(id))).then((decks) => decks.flatMap((d) => d?.items ?? []));
    itemsCache.set(key, p);
    // 下載失敗（例如離線又沒有快取）：下次再試，不要一直拿到同一個失敗
    p.catch(() => itemsCache.delete(key));
  }
  return p;
}

export default function Verbs() {
  usePageTitle('動詞變化');
  const progress = useStore(lessonStore);
  const [params, setParams] = useSearchParams();
  // 照進度預選的形：進頁面時決定（別的分頁完成一課時，這一輪不會突然換題）
  const [preset] = useState(() => defaultForms(lessonStore.get()));
  const fromUrl = parseForms(params.get('form'));
  const forms = fromUrl.length ? fromUrl : preset;
  const reach = courseReach(progress);
  const learned = learnedForms(progress);
  const [mode, setMode] = useState<Mode>('pick');
  const deckKey = verbDeckIds(progress).join(',');

  // 選的形記在網址（重新整理、上一頁都還在）；和照進度預選的一樣時不帶參數
  const setForms = (next: DrillForm[]) =>
    setParams(
      (p) => {
        const q = new URLSearchParams(p);
        if (sameForms(next, preset)) q.delete('form');
        else q.set('form', formsParam(next));
        return q;
      },
      { replace: true },
    );
  const toggle = (f: DrillForm) => {
    const on = forms.includes(f);
    if (on && forms.length === 1) return;
    setForms(on ? forms.filter((x) => x !== f) : [...forms, f]);
  };
  // 學過的形直接列出來；還沒教的收在下面（手機上十二個選擇鈕會把題目擠到畫面外），選了的時候展開
  const taught = DRILL_FORMS.filter((f) => FORM_LESSON[f] <= reach);
  const later = DRILL_FORMS.filter((f) => FORM_LESSON[f] > reach);
  const chip = (f: DrillForm, i: number, list: DrillForm[]) => (
    <span key={f} className="rchip-wrap">
      {i > 0 && formLevel(f) !== formLevel(list[i - 1]) ? <span className="rsep" aria-hidden="true" /> : null}
      <button type="button" className="rchip" aria-pressed={forms.includes(f)} onClick={() => toggle(f)}>
        <Rich text={FORM_LABEL[f]} />
        {FORM_LESSON[f] > reach ? <span className="rchip-n">第 {FORM_LESSON[f]} 課才教</span> : null}
      </button>
    </span>
  );

  return (
    <div className="wrap">
      <PracticeTabs />
      <header className="ph ph-tight">
        <h1>動詞變化</h1>
        <p className="lede">看動詞的辭書形，選出（或打出）變化以後的寫法。一輪 {ROUND_SIZE} 題，答完馬上看規則和念法。</p>
      </header>

      <div className="practice-layout">
        <div className="quiz-col">
          {reach < FORM_LESSON.masu ? (
            <div className="focus-bar" role="note">
              <p>
                動詞的變化從<Link to={`/lessons/${FORM_LESSON.masu}`}>第 {FORM_LESSON.masu} 課</Link>開始教（先學動詞分成三類）。還沒上到也可以先試試看，答完會說明規則。
              </p>
            </div>
          ) : null}
          <div className="settings">
            <div className="set-row vb-forms-row">
              <span className="set-l">練習</span>
              <div className="vb-forms">
                {taught.length ? (
                  <div className="rchips" role="group" aria-label="要練的形（可以選好幾種）">
                    {taught.map((f, i) => chip(f, i, taught))}
                  </div>
                ) : null}
                {later.length ? (
                  <details className="vb-later" open={!taught.length || later.some((f) => forms.includes(f)) || undefined}>
                    <summary>還沒教的形（{later.length} 種），也可以先練</summary>
                    <div className="rchips" role="group" aria-label="還沒教的形">
                      {later.map((f, i) => chip(f, i, later))}
                    </div>
                  </details>
                ) : null}
              </div>
            </div>
            {learned.length > 1 && !sameForms(forms, learned) ? (
              <div className="quick">
                <button type="button" className="linkbtn" onClick={() => setForms(learned)}>
                  學過的形全部練
                </button>
              </div>
            ) : null}
            <div className="set-row">
              <span className="set-l">作答</span>
              <Segmented
                label="作答方式"
                value={mode}
                onChange={setMode}
                options={[
                  { value: 'pick', label: '選擇' },
                  { value: 'type', label: '自己打字' },
                ]}
              />
            </div>
          </div>

          <Suspense fallback={<p className="loading">載入中…</p>}>
            {/* 換了要練的形就重新出一輪 */}
            <Quiz key={formsParam(forms)} forms={forms} mode={mode} deckKey={deckKey} reach={reach} />
          </Suspense>
        </div>

        <aside className="report vb-sheet" aria-labelledby="vb-sheet-h">
          <h2 id="vb-sheet-h">規則速查</h2>
          <p className="small">忘了怎麼變的時候打開看。</p>
          {forms.map((f) => (
            <details key={f} className="vb-rules">
              <summary>
                <Rich text={FORM_LABEL[f]} />
              </summary>
              <table>
                <tbody>
                  {RULE_SHEET[f].map(([label, text], i, rows) => {
                    // 標題空白的列是上一列的延續（例如第一類分兩列寫）：上一列的標題跨這幾列，讀屏軟體才知道這一列屬於哪一類
                    let span = 1;
                    while (label && rows[i + span]?.[0] === '') span++;
                    return (
                      <tr key={i}>
                        {label ? (
                          <th scope="row" rowSpan={span > 1 ? span : undefined}>
                            {label}
                          </th>
                        ) : null}
                        <td>
                          <Rich text={text} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </details>
          ))}
          <p className="small">
            <Rich text={FAKE_ICHIDAN_NOTE} />
          </p>
        </aside>
      </div>
    </div>
  );
}

function Quiz({ forms, mode, deckKey, reach }: { forms: DrillForm[]; mode: Mode; deckKey: string; reach: number }) {
  const items = use(loadItems(deckKey));
  const progress = useStore(lessonStore);
  const pool = useMemo(() => verbPool(items, progress), [items, progress]);
  const [round, setRound] = useState<Question[]>(() => buildRound(forms, pool));
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [at, setAt] = useState(0);
  const [hint, setHint] = useState(false);
  const [typed, setTyped] = useState('');
  const [typeNote, setTypeNote] = useState<string | null>(null);
  const qid = useId();
  const inputId = useId();
  const noteId = useId();
  const questionRef = useRef<HTMLParagraphElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const composing = useRef(false);
  /** 使用者按過（作答、下一題）之後才幫忙移焦點：剛進頁面、換範圍時不動 */
  const armed = useRef(false);

  const q = round[at] as Question | undefined;
  const a = answers[at];
  const right = answers.filter((x) => x?.ok).length;
  // 用到常用動詞的形（還沒上到教動詞的課）
  const common = forms.filter((f) => formVerbs(pool, f).common);

  const record = useCallback(
    (ans: Answer) => {
      armed.current = true;
      setAnswers((prev) => {
        if (prev[at]) return prev;
        const next = [...prev];
        next[at] = ans;
        return next;
      });
      logActivity('drill');
    },
    [at],
  );

  const pick = useCallback(
    (i: number) => {
      if (!q || a || !q.choices[i]) return;
      const c = q.choices[i];
      record({ pick: i, ok: c.ok, kind: c.kind });
    },
    [q, a, record],
  );

  const submit = () => {
    if (!q || a || composing.current) return;
    const r = checkTyped(q, typed);
    if (r.status === 'invalid') {
      setTypeNote(r.reason === 'latin' ? '請用平假名回答（例如 かいて）。沒有日文輸入法的話，可以改用「選擇」。' : '先打答案，再按「對答案」。');
      return;
    }
    setTypeNote(null);
    record(r.status === 'right' ? { typed, ok: true } : { typed, ok: false, kind: r.kind, other: r.other });
  };

  const next = useCallback(() => {
    armed.current = true;
    setAt((i) => i + 1);
    setHint(false);
    setTyped('');
    setTypeNote(null);
  }, []);

  const restart = (qs: Question[]) => {
    armed.current = true;
    setRound(qs);
    setAnswers([]);
    setAt(0);
    setHint(false);
    setTyped('');
    setTypeNote(null);
  };

  // 答完：焦點放到「下一題」（選項還在、只是不能再按；打字的輸入框變成唯讀）
  useEffect(() => {
    if (!a || !armed.current) return;
    const btn = nextRef.current;
    btn?.focus({ preventScroll: true });
    btn?.scrollIntoView({ block: 'nearest' });
  }, [a]);

  // 換題：打字時焦點放到輸入框；選擇時放到題目（讀螢幕軟體會念出第幾題、考什麼）。
  // 只看換題（at、round），切換作答方式時不搶焦點
  const modeNow = useRef(mode);
  useEffect(() => {
    modeNow.current = mode;
  }, [mode]);
  useEffect(() => {
    if (!armed.current) return;
    if (modeNow.current === 'type') inputRef.current?.focus({ preventScroll: true });
    else if (focusLost()) questionRef.current?.focus({ preventScroll: true });
  }, [at, round]);

  // 鍵盤：1–4 選答案，Enter 下一題
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || !q) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (mode === 'pick' && !a && /^[1-4]$/.test(e.key)) {
        e.preventDefault();
        pick(Number(e.key) - 1);
      } else if (e.key === 'Enter' && a && !t?.closest('a, button, select, summary')) {
        e.preventDefault();
        next();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [q, a, mode, pick, next]);

  if (!round.length) {
    return <p className="empty">選的形還沒有能練的動詞，換別的形試試看。</p>;
  }

  if (!q) {
    return (
      <Result
        round={round}
        answers={answers}
        onAgain={() => restart(buildRound(forms, pool))}
        onRetry={(wrong) => restart(retryRound(wrong, pool))}
      />
    );
  }

  const label = FORM_LABEL[q.form];
  // 手機上兩欄只放得下 4 個字左右（320 寬）：有更長的選項就一行一個
  const long = Math.max(...q.choices.map((c) => c.written.length)) > 4;
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (a) next();
    else submit();
  };

  return (
    <>
      <p className="small vb-pool">
        {common.length
          ? `${common.map((f) => FORM_LABEL[f]).join('、')}：你上到的課還沒有教到能練的動詞，先用 N5 的常用動詞出題。`
          : `出題的動詞：上到第 ${reach} 課為止教過的 ${pool.learned.length} 個。`}
      </p>
      <div className="card quiz vb-card">
        <div className="q-top">
          <span>
            第 {at + 1}／{round.length} 題
          </span>
          <span>
            答對 <b>{right}</b>
          </span>
          <span>
            <Rich text={label} />
            {FORM_LESSON[q.form] > reach ? `（第 ${FORM_LESSON[q.form]} 課才教）` : ''}
          </span>
        </div>

        <p className="sr-only" id={qid} ref={questionRef} tabIndex={-1}>
          第 {at + 1} 題：{q.form === 'dict' ? 'ます形 ' : ''}
          <span lang="ja">{q.promptPlain}</span>（
          {q.promptPlain === q.promptKana ? null : (
            <>
              <span lang="ja">{q.promptKana}</span>，
            </>
          )}
          {q.verb.zh}）的
          <Rich text={label} />？
        </p>
        <div className="vb-prompt">
          <div className="vb-stage" aria-hidden="true">
            <Ja text={q.prompt} className="vb-word" as="p" />
            <Hanamaru show={!!a?.ok} />
          </div>
          <p className="vb-zh" aria-hidden="true">
            {q.verb.zh}
          </p>
          <p className="vb-ask" aria-hidden="true">
            {q.form === 'dict' ? (
              <>
                <Rich text="ます形" /> →{' '}
              </>
            ) : (
              '→ '
            )}
            <b>
              <Rich text={label} />
            </b>
          </p>
          <div className="vb-tools">
            <SpeakIcon text={verbSpeech(q.prompt)} label={`播放 ${q.promptKana}`} />
            {a ? null : (
              <>
                <button type="button" className="linkbtn" aria-expanded={hint} onClick={() => setHint(true)}>
                  看提示
                </button>
                <span className="vb-hint" role="status">
                  {hint ? `提示：${hintOf(q.verb)}` : ''}
                </span>
              </>
            )}
          </div>
        </div>

        {mode === 'pick' ? (
          <div className={`q-opts vb-opts${long ? ' is-long' : ''}`} role="group" aria-labelledby={qid}>
            {q.choices.map((c, i) => {
              const mine = a?.pick === i;
              const cls = a ? (mine ? (c.ok ? 'is-right' : 'is-wrong') : c.ok ? 'is-answer' : '') : '';
              return (
                <button
                  key={`${at}-${c.kana}`}
                  type="button"
                  className={`opt ja vb-opt ${cls}`}
                  lang="ja"
                  aria-disabled={a ? true : undefined}
                  onClick={() => pick(i)}
                >
                  <span className="n" aria-hidden="true">
                    {i + 1}
                  </span>
                  {c.written}
                  <span className="mk" aria-hidden="true">
                    {a && (mine || c.ok) ? (c.ok ? '◯' : '×') : ''}
                  </span>
                  {a && c.ok ? (
                    <span className="sr-only" lang="zh-Hant-TW">
                      （正確答案）
                    </span>
                  ) : null}
                  {mine && !c.ok ? (
                    <span className="sr-only" lang="zh-Hant-TW">
                      （你的答案）
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        ) : (
          <form className="vb-type" onSubmit={onSubmit} noValidate>
            <label htmlFor={inputId} className="vb-type-l">
              你的答案
            </label>
            <div className="vb-type-row">
              <input
                id={inputId}
                ref={inputRef}
                type="text"
                lang="ja"
                className={a ? (a.ok ? 'is-right' : 'is-wrong') : ''}
                // 用選的答完才切到打字：輸入框顯示選的那一個
                value={a?.pick !== undefined ? q.choices[a.pick].written : typed}
                readOnly={!!a}
                onChange={(e) => {
                  setTyped(e.target.value);
                  if (typeNote) setTypeNote(null);
                }}
                // 日文輸入法選字時按的 Enter 不算送出（Safari 選完字的 Enter 也會觸發送出）
                onCompositionStart={() => {
                  composing.current = true;
                }}
                onCompositionEnd={() => {
                  window.setTimeout(() => {
                    composing.current = false;
                  }, 0);
                }}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                enterKeyHint="done"
                aria-describedby={`${qid} ${noteId}`}
                aria-invalid={a ? !a.ok : undefined}
              />
              {a ? null : (
                <button type="submit" className="btn btn-primary">
                  對答案
                </button>
              )}
            </div>
            <p className={`small vb-type-note${typeNote ? ' is-err' : ''}`} id={noteId} aria-live="polite">
              {typeNote ?? '打平假名（例如 かいて），用漢字寫也可以。'}
            </p>
          </form>
        )}

        <div className="vb-fb" aria-live="polite">
          {a ? <Feedback q={q} a={a} /> : null}
        </div>
        {a ? (
          <div className="btn-row vb-next">
            <SpeakButton text={verbSpeech(q.answer.ja)}>聽答案</SpeakButton>
            <button ref={nextRef} type="button" className="btn btn-primary" onClick={next}>
              {at + 1 < round.length ? '下一題' : '看這一輪的結果'} <Icon name="arrow-right" size={17} />
            </button>
          </div>
        ) : null}
      </div>
      <p className="kbd-hint">{mode === 'pick' ? '用鍵盤：1–4 選答案，Enter 下一題' : '打完按 Enter 對答案，再按一次 Enter 下一題'}</p>
    </>
  );
}

/** 答完的說明：對錯、正確答案、錯在哪裡、規則 */
function Feedback({ q, a }: { q: Question; a: Answer }) {
  let why: string | null = null;
  if (!a.ok && a.other?.length) {
    // 打成了別的形：用那個形的寫法說明（不直接放使用者打的字，裡面可能有標記用的符號）
    const o = formOf(q.verb, a.other[0]);
    why = `{{${withRuby(o.written, o.kana)}}} 是${a.other.map((f) => FORM_LABEL[f]).join('、')}，不是${FORM_LABEL[q.form]}。`;
  } else if (!a.ok) why = whyWrong(q, a.kind);
  return (
    <>
      <p className="vb-verdict">{a.ok ? <span className="ok">正解！</span> : <span className="ng">答錯了</span>}</p>
      <p className="vb-ans">
        {a.ok ? '' : '正確答案是 '}
        <Ja text={q.answer.ja} className="vb-ans-ja" />
      </p>
      {why ? (
        <p className="vb-why">
          <Rich text={why} />
        </p>
      ) : null}
      <p className="vb-rule">
        <Rich text={ruleOf(q.verb, q.form)} />
      </p>
    </>
  );
}

/** 一輪做完：答對幾題、答錯的題目，再練一輪或只練答錯的 */
function Result({ round, answers, onAgain, onRetry }: { round: Question[]; answers: Answer[]; onAgain: () => void; onRetry: (wrong: Question[]) => void }) {
  const right = answers.filter((x) => x?.ok).length;
  const wrong = round.map((q, i) => ({ q, a: answers[i] })).filter((x) => !x.a?.ok);
  const headRef = useRef<HTMLHeadingElement>(null);
  // 最後一題的「看結果」按下後就不見了：焦點放到成績，讀螢幕軟體會念出來
  useEffect(() => headRef.current?.focus({ preventScroll: true }), []);
  return (
    <section className="card vb-result" aria-labelledby="vb-result-h">
      <div className="vb-score">
        <h2 id="vb-result-h" ref={headRef} tabIndex={-1} className="q-result">
          這一輪答對 <b>{right}</b>／{round.length} 題
        </h2>
        {right === round.length ? <p>全部答對！換別的形，或再練一輪。</p> : <p>看一下答錯的題目和規則，再練一次。</p>}
      </div>
      {wrong.length ? (
        <>
          <h3 className="vb-wrong-h">答錯的題目</h3>
          <ol className="vb-wrong">
            {wrong.map(({ q, a }, i) => (
              <li key={i}>
                <p className="vb-w-q">
                  <Ja text={q.prompt} className="vb-w-word" />
                  <span>
                    → <Rich text={FORM_LABEL[q.form]} />
                  </span>
                </p>
                <p>
                  <span>
                    你的答案：<s lang="ja">{a?.typed ?? (a?.pick !== undefined ? q.choices[a.pick].written : '')}</s>
                  </span>
                  <span className="vb-w-right">
                    正確：
                    <Ja text={q.answer.ja} className="vb-w-ans" />
                    <SpeakIcon text={verbSpeech(q.answer.ja)} label={`播放 ${q.answer.kana}`} />
                  </span>
                </p>
                <p className="vb-rule">
                  <Rich text={ruleOf(q.verb, q.form)} />
                </p>
              </li>
            ))}
          </ol>
        </>
      ) : null}
      <div className="btn-row">
        <button type="button" className="btn btn-primary" onClick={onAgain}>
          <Icon name="refresh" size={17} /> 再練一輪
        </button>
        {wrong.length ? (
          <button type="button" className="btn" onClick={() => onRetry(wrong.map((w) => w.q))}>
            只練答錯的（{wrong.length} 題）
          </button>
        ) : null}
      </div>
    </section>
  );
}
