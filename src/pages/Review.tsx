import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { currentClockState, settingsStore, srsStore } from '../state';
import { studyDayKey } from '../lib/date';
import { deckExists, deckTitle, missingDeckNote, moreReviewsExtra } from '../lib/deckMeta';
import { ClockNote } from '../components/ClockNote';
import { ReviewHead } from '../components/ReviewHead';
import { usePageTitle } from '../lib/title';
import { useNow } from '../lib/useNow';

// 一輪複習的程式和單字資料（7 副牌組，壓縮後約 146 kB）晚一點載入：頁首（標題、開關）先出來，
// 第一次打開、網路慢時不用等牌組全部下載完才看到這一頁（之後打開都在快取裡，沒有差別）
const ReviewSession = lazy(() => import('./ReviewSession'));

/** 單字牌組頁的「再複習一些」連過來時帶的 location state：一進來就多排一批 */
export interface ReviewLinkState {
  more?: boolean;
}

/** 按「再複習一些」：從今天已經複習的張數起再多排一批（見 lib/deckMeta.ts 的 moreReviewsExtra） */
function moreToday(extra: number): { day: string; n: number } {
  const day = studyDayKey(Date.now());
  return { day, n: moreReviewsExtra(settingsStore.get().reviewPerDay, srsStore.get().days[day]?.rev ?? 0, extra) };
}

/** 牌組改變或按「繼續複習」「再複習一些」時整個重新開始一輪 */
export default function ReviewRoute() {
  const { deck = 'all' } = useParams();
  const [round, setRound] = useState(0);
  const location = useLocation();
  const navigate = useNavigate();
  const linkMore = !!(location.state as ReviewLinkState | null)?.more;
  // 按「再複習一些」多給的複習張數：只算按的那一天（開著過夜不帶到隔天）。
  // 從單字牌組頁的「再複習一些」進來（今天的複習到上限了），一進來就多排一批，不用再按一次
  const [more, setMore] = useState(() => (linkMore ? moreToday(0) : { day: '', n: 0 }));
  useEffect(() => {
    // 用過就拿掉：重新整理、上一頁回來不會又多排一批
    if (linkMore) navigate({ pathname: location.pathname, search: location.search, hash: location.hash }, { replace: true, state: null });
  }, [linkMore, navigate, location.pathname, location.search, location.hash]);
  // 回到這個分頁時重新畫，重新檢查手機的時間（把時間改對再回來，就可以接著複習）
  useNow();
  const exists = deckExists(deck);
  usePageTitle(exists ? `單字複習：${deckTitle(deck)}` : '找不到這個牌組');
  if (!exists) return <MissingDeck deck={deck} />;
  // 手機的時間比上次用的時候還早（或是 2026 年以前）：先不評分，免得卡片排到很久以後、或卡住好幾天（見 state/clock.ts）。
  // 用真正的現在判斷：useNow 的時間只在回到分頁、換日時更新，一直開著複習超過一小時的話，拿它比會誤報「時間倒退」
  const now = Date.now();
  const clock = currentClockState(now);
  if (clock.kind !== 'ok') {
    return (
      <div className="wrap review-wrap">
        <ReviewHead title={deckTitle(deck)} tools={false} />
        <ClockNote state={clock} now={now} onConfirm={() => setRound((r) => r + 1)} />
      </div>
    );
  }
  const today = studyDayKey(now);
  const extra = more.day === today ? more.n : 0;
  return (
    <Suspense fallback={<Loading deck={deck} />}>
      <ReviewSession
        key={`${deck}:${round}`}
        deck={deck}
        extra={extra}
        restarted={round > 0}
        onRestart={() => setRound((r) => r + 1)}
        onMore={() => {
          setMore(moreToday(extra));
          setRound((r) => r + 1);
        }}
      />
    </Suspense>
  );
}

/** 單字資料還在下載（第一次打開、網路慢）：頁首先出來 */
function Loading({ deck }: { deck: string }) {
  return (
    <div className="wrap review-wrap">
      <ReviewHead title={deckTitle(deck)} />
      <p className="loading">載入中…</p>
    </div>
  );
}

/** 網址的牌組不存在（打錯、五十音的課沒有單字卡）：不要顯示成「今天的新卡已經學完」 */
function MissingDeck({ deck }: { deck: string }) {
  const note = missingDeckNote(deck);
  return (
    <div className="wrap">
      <header className="ph">
        <h1>找不到這個牌組</h1>
        <p className="lede">
          {note.text}
          {note.practice ? (
            <>
              可以到<Link to={`/practice?lesson=${note.practice}`}>假名測驗</Link>練這一課的假名。
            </>
          ) : null}
          <Link to="/vocab">回單字牌組</Link>
        </p>
      </header>
    </div>
  );
}
