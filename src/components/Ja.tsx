import { createContext, Fragment, useContext } from 'react';
import { isKanji, parseJa, type JaText } from '../lib/ja';

/**
 * 學過的漢字（模擬考的考試模式用）：頁面用 <KnownKanji value={字的集合}> 包起來，裡面只用這些字寫的詞
 * 加上 .furi-known，頁面再用 .furi-exam 決定要不要藏起讀音（見 app.css）。
 * 用 class 切換、不重畫：模擬考 51 題，切換「全部標讀音」時只改外層的 class。沒有包的頁面（課文）照常全部標。
 */
export const KnownKanji = createContext<ReadonlySet<string> | null>(null);

/** 這個詞（《》前面的字）的漢字是不是全部學過。々、〆、ヶ 不是要學的字（時々、3ヶ月），數字、假名也不算 */
export function allKnown(base: string, known: ReadonlySet<string>): boolean {
  return [...base].every((ch) => !isKanji(ch) || '々〆ヶ'.includes(ch) || known.has(ch));
}

/**
 * 顯示日文句子（JaText）：《》裡的讀音顯示成振假名，〔〕是句型的空格。
 * 振假名可以整頁隱藏（.furi-off，見 app.css），隱藏時仍佔位置，切換時版面不跳動。
 */
export function Ja({ text, className, as: Tag = 'span', id }: { text: JaText; className?: string; as?: 'span' | 'p'; id?: string }) {
  return (
    <Tag lang="ja" className={className} id={id}>
      <JaParts text={text} />
    </Tag>
  );
}

/** 只有內容、外面不包元素（給已經標了 lang="ja" 的地方用） */
export function JaParts({ text }: { text: JaText }) {
  const known = useContext(KnownKanji);
  return (
    <>
      {parseJa(text).map((s, i) => {
        if ('slot' in s)
          return (
            <span key={i} className="slot" lang="zh-Hant-TW">
              {s.slot}
            </span>
          );
        const body =
          'r' in s ? (
            <ruby className={known && allKnown(s.t, known) ? 'furi-known' : undefined}>
              {s.t}
              <rp>（</rp>
              <rt>{s.r}</rt>
              <rp>）</rp>
            </ruby>
          ) : (
            s.t
          );
        // ⟦⟧：考題要考的詞，加底線
        return s.u ? (
          <u key={i} className="ja-target">
            {body}
          </u>
        ) : (
          <Fragment key={i}>{body}</Fragment>
        );
      })}
    </>
  );
}
