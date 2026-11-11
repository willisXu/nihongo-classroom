import { Link } from 'react-router-dom';
import { DECK_META, learnedInOtherDeck, metaItemIds, unseenWords, wordLearned } from '../data/vocab/meta';
import { NEW_PER_DAY_OPTIONS, lessonStore, settingsStore, srsStore, updateSettings } from '../state';
import { useStore } from '../state/store';
import { deckStats, dueToday } from '../lib/srs';
import { studyDayKey } from '../lib/date';
import { courseWords, kanaCourseDone, kanaLessonsDone, nextCourseLesson } from '../lib/progress';
import { Meter } from '../components/Controls';
import { Icon } from '../components/Icon';
import { usePageTitle } from '../lib/title';
import { useNow } from '../lib/useNow';
import type { ReviewLinkState } from './Review';

const DECK_NOTE: Record<string, string> = {
  n5: '先背這組：檢定和日常都用得到。',
  n4: '上 N4 課程時，用每一課的單字卡一起練；N5 單字熟了以後也可以直接背這組。',
  n4plus: '學完 N4 課程、準備考 N4 時背。',
  travel: '出發去日本前一個月開始背。',
  business: '和日本同事、客戶往來用。',
  anime: '看劇、看動畫、聽歌時最常聽到。',
  course: '上 N5 課程時，用每一課的單字卡一起練就好。',
};

export default function Vocab() {
  usePageTitle('單字牌組');
  // 開著過夜、從背景切回來時重新取時間：過了凌晨 4 點，到期和新卡的數字才會更新
  const now = useNow();
  const srs = useStore(srsStore);
  const settings = useStore(settingsStore);
  const lessons = useStore(lessonStore);
  const freshToday = srs.days[studyDayKey(now)]?.fresh ?? 0;
  const newLeft = Math.min(unseenWords(srs.cards), Math.max(0, settings.newPerDay - freshToday));
  const all = deckStats(srs.cards, DECK_META.flatMap(metaItemIds), now);
  // 到期的卡片比每天最多複習的多（很久沒開）：今天先複習上限內的，其餘的之後幾天陸續出現（「N 張到期」照舊是總數）
  const plan = dueToday(all.due, all.dueReview, settings.reviewPerDay, srs.days[studyDayKey(now)]?.rev ?? 0);
  // 在上初級課程：新卡先出上到的那幾課的字（見 lib/vocab.ts 的 courseFirst）。
  // 上到 N4 時，N5 的課都完成了，先出的字包含 N5 和 N4 兩部分
  const courseNow = kanaCourseDone(lessons) ? nextCourseLesson(lessons) : undefined;
  const courseLevels = courseNow?.level === 'n4' ? 'N5、N4' : 'N5';
  // 在別的牌組學過的同一個字不會再當新卡，不算「沒學」
  const courseLeft = courseWords(lessons).filter((id) => !wordLearned(srs.cards, id)).length;

  return (
    <div className="wrap">
      <header className="ph">
        <p className="eyebrow">單字卡 · 間隔複習</p>
        <h1>單字牌組</h1>
        <p className="lede">
          每天先把「到期」的卡片複習完，再學幾張新卡。記得越清楚的字，下次出現的間隔越長；忘記的字會很快再出現。
        </p>
      </header>

      {kanaLessonsDone(lessons) < 6 && !kanaCourseDone(lessons) ? (
        <p className="callout callout-soft">
          還沒學完平假名也可以先看看，不過建議完成第 1–6 課再開始背，看得懂假名會輕鬆很多。
        </p>
      ) : null}

      <section className="card today-card" aria-labelledby="h-today-vocab">
        <div className="today-nums">
          <div>
            <span className="bignum">{all.due}</span>
            <span className="bignum-l">張到期</span>
          </div>
          <div>
            <span className="bignum">{newLeft}</span>
            <span className="bignum-l">今天還能學的新卡</span>
          </div>
          <div>
            <span className="bignum">{all.seen}</span>
            <span className="bignum-l">張學過</span>
          </div>
        </div>
        <div className="today-actions">
          <h2 id="h-today-vocab" className="sr-only">
            今天的單字
          </h2>
          {/* 今天的複習到上限、也沒有新卡了：「再複習一些」一進複習頁就多排一批（見 pages/Review.tsx） */}
          <Link className="btn btn-primary" to="/review/all" state={plan.held && !plan.todo && !newLeft ? ({ more: true } satisfies ReviewLinkState) : undefined}>
            {plan.held
              ? plan.todo
                ? `今天先複習 ${plan.todo} 張`
                : newLeft
                  ? '學新卡'
                  : '再複習一些'
              : all.due > 0
                ? `複習全部到期卡片（${all.due}）`
                : '開始今天的單字'}{' '}
            <Icon name="arrow-right" size={17} />
          </Link>
          <label className="newper" htmlFor="newPerDay">
            每天新卡
            <select id="newPerDay" value={settings.newPerDay} onChange={(e) => updateSettings({ newPerDay: Number(e.target.value) })}>
              {NEW_PER_DAY_OPTIONS.map((n) => (
                <option key={n} value={n}>
                  {n} 張
                </option>
              ))}
            </select>
          </label>
        </div>
        {plan.held ? (
          <p className="small">
            {plan.todo ? `到期的卡片比每天最多複習的 ${settings.reviewPerDay} 張多：今天先複習 ${plan.todo} 張，` : `今天的複習到上限了（每天最多 ${settings.reviewPerDay} 張），`}
            其餘 {plan.held} 張之後幾天會陸續出現。可以到<Link to="/settings">設定</Link>調整每天最多複習幾張。
          </p>
        ) : null}
        {courseNow ? (
          <p className="small">
            新卡會先出 {courseLevels} 課程上到的字{courseLeft ? `（還有 ${courseLeft} 個沒學）` : ''}。只練一課：
            <Link to={`/review/lesson-${courseNow.id}`}>第 {courseNow.id} 課的單字</Link>
          </p>
        ) : null}
      </section>

      <div className="deck-grid">
        {DECK_META.map((d) => {
          const s = deckStats(srs.cards, metaItemIds(d), now);
          // 在別的牌組學過的同一個字，這個牌組不會再當新卡出現：也算學過
          const elsewhere = metaItemIds(d).filter((id) => learnedInOtherDeck(srs.cards, id)).length;
          // 整組都學過了：還有到期或學習中的卡就照常複習，都沒有的話不放「學新卡」（按下去也沒有卡）
          const allLearned = s.seen + elsewhere >= s.total;
          const finished = allLearned && !s.due && !s.learning;
          return (
            <article key={d.id} className="card deck-card">
              <div className="deck-top">
                <h2>{d.title}</h2>
                <span className={`pill ${s.due ? 'pill-accent' : ''}`}>{s.due ? `${s.due} 張到期` : '沒有到期'}</span>
              </div>
              <p className="muted">{d.description}</p>
              <p className="small">{DECK_NOTE[d.id]}</p>
              <div className="meter-row">
                <span>學過</span>
                <Meter value={s.seen + elsewhere} max={s.total} label={`${d.title} 學過`} />
                <span className="num">
                  {s.seen + elsewhere}/{s.total}
                </span>
              </div>
              {elsewhere ? <p className="small">其中 {elsewhere} 個字在別的牌組學過，這裡不會再當新卡出現。</p> : null}
              <div className="btn-row">
                {finished ? (
                  <span className="small">這組都學過了，卡片到期時會再出現。</span>
                ) : (
                  <Link className="btn btn-primary" to={`/review/${d.id}`}>
                    {s.due || allLearned ? '開始複習' : '學新卡'}
                  </Link>
                )}
                <Link className="btn" to={`/vocab/${d.id}`}>
                  瀏覽單字
                </Link>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
