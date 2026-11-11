import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { settingsStore, updateSettings } from '../state';
import { useStore } from '../state/store';
import { Switch } from './Controls';

/**
 * 複習頁的頁首：牌組名稱、標題、自動發音和羅馬拼音的開關。
 * 單字資料還在載入時就先顯示（見 pages/Review.tsx）；這一輪的張數（counts）和說明（children）載入後才有。
 */
export function ReviewHead({
  title,
  counts,
  tools = true,
  children,
}: {
  title: string;
  counts?: { fresh: number; learning: number; review: number };
  /** 自動發音、羅馬拼音的開關（手機時間不對、先不複習時不放） */
  tools?: boolean;
  children?: ReactNode;
}) {
  const settings = useStore(settingsStore);
  return (
    <header className="ph ph-tight">
      <p className="eyebrow">
        <Link to="/vocab">單字牌組</Link> · {title}
      </p>
      <div className="review-head">
        <h1>單字複習</h1>
        {counts ? (
          <p className="review-counts" aria-label={`新卡 ${counts.fresh}、學習中 ${counts.learning}、複習 ${counts.review}`}>
            <span className="c-new">新 {counts.fresh}</span>
            <span className="c-learn">學習中 {counts.learning}</span>
            <span className="c-rev">複習 {counts.review}</span>
          </p>
        ) : null}
      </div>
      {tools ? (
        <div className="toolbar">
          <Switch id="rv-auto" checked={settings.autoplay} onChange={(v) => updateSettings({ autoplay: v })}>
            自動發音
          </Switch>
          <Switch id="rv-romaji" checked={settings.showRomaji} onChange={(v) => updateSettings({ showRomaji: v })}>
            羅馬拼音
          </Switch>
        </div>
      ) : null}
      {children}
    </header>
  );
}
