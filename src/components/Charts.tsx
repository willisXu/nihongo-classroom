/**
 * 學習紀錄頁的圖表（純 SVG／HTML，不用圖表套件）。
 * 顏色都用 CSS 變數（tokens.css 的 --heat-*、--series-*），深色模式有自己的一組；
 * 細線條、單一基線、滑過（或點一下）有提示；每張圖下面都有「看數字」的表格，提示不是唯一的讀法。
 */
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { CalendarDay, Point } from '../lib/stats';

/* ---------------- 提示框 ---------------- */

interface TipLine {
  text: string;
  /** 有顏色時前面畫一小段線（代表哪一條線） */
  color?: string;
  strong?: boolean;
}
interface Tip {
  x: number;
  y: number;
  /** 圖表寬度（提示框靠邊時往內收） */
  w: number;
  lines: TipLine[];
}

function useTip() {
  const ref = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<Tip | null>(null);
  const open = tip !== null;
  const show = (e: { clientX: number; clientY: number }, lines: TipLine[]) => {
    const box = ref.current?.getBoundingClientRect();
    if (!box) return;
    setTip({ x: e.clientX - box.left, y: e.clientY - box.top, w: box.width, lines });
  };
  /** 滑鼠移開就收起來；手指點的不算（手指一放開就算「離開」），要點圖表以外的地方才收 */
  const hide = (e?: { pointerType?: string }) => {
    if (e?.pointerType !== 'touch') setTip(null);
  };
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setTip(null);
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [open]);
  return { ref, show, hide, open, box: <TipBox tip={tip} /> };
}

function TipBox({ tip }: { tip: Tip | null }) {
  const ref = useRef<HTMLDivElement>(null);
  // 提示框的中心對著手指／滑鼠，靠邊時往內收：量實際的寬度，不超出圖表（手機上也不會把頁面撐寬）
  useLayoutEffect(() => {
    const el = ref.current;
    if (!tip || !el) return;
    const half = el.offsetWidth / 2;
    el.style.left = `${Math.min(Math.max(tip.x, half), Math.max(half, tip.w - half))}px`;
  }, [tip]);
  if (!tip) return null;
  return (
    <div className="viz-tip" ref={ref} style={{ left: tip.x, top: tip.y }} role="presentation">
      {tip.lines.map((l, i) => (
        <p key={i} className={l.strong ? 'strong' : undefined}>
          {l.color ? <span className="viz-key" style={{ background: l.color }} /> : null}
          {l.text}
        </p>
      ))}
    </div>
  );
}

/**
 * 數字加千分位（1,234）。共用一個格式化器：Number.prototype.toLocaleString('zh-TW') 每次呼叫都重建一個，
 * 學習紀錄頁一年份的資料一次要格式化九百多個數字（模擬中階手機量到 33–60 ms → 1–4 ms）
 */
const NF = new Intl.NumberFormat('zh-TW');
export const fmt = (n: number): string => NF.format(n);

/** 「看數字」：每張圖的表格版本 */
export function DataTable({ caption, head, rows }: { caption: string; head: string[]; rows: (string | number)[][] }) {
  return (
    <details className="viz-table">
      <summary>
        看數字<span className="sr-only">：{caption}</span>
      </summary>
      {/* 手機上表格比畫面寬時可以左右捲動：捲動的框要能用鍵盤選到 */}
      <div className="viz-table-scroll" tabIndex={0} role="region" aria-label={`${caption}（表格）`}>
        <table>
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr>
              {head.map((h) => (
                <th key={h} scope="col">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                {r.map((c, j) => (j === 0 ? <th key={j} scope="row">{c}</th> : <td key={j}>{typeof c === 'number' ? fmt(c) : c}</td>))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
/** 10/12（圖表的軸標用短的） */
export const md = (t: number) => {
  const d = new Date(t);
  return `${d.getMonth() + 1}/${d.getDate()}`;
};
/** 10/12；不是 thisYear 那一年就加上年份（2025/10/12）：用滿一年以後，表格、提示、課程進度才分得出是哪一年 */
export const ymd = (t: number, thisYear: number) => {
  const y = new Date(t).getFullYear();
  return y === thisYear ? md(t) : `${y}/${md(t)}`;
};
/** 10/12（一）；不是 thisYear 那一年就加上年份 */
export const ymdw = (t: number, thisYear: number) => `${ymd(t, thisYear)}（${WEEK[new Date(t).getDay()]}）`;

/* ---------------- 學習日曆 ---------------- */

const CELL = 12;
const STEP = 15;
const LEFT = 20;
const TOP = 16;

/** thisYear：今天是哪一年（不是那一年的日期加上年份） */
export function activityLines(day: CalendarDay, thisYear = new Date(day.date).getFullYear()): TipLine[] {
  const a = day.act;
  // 一種練習一行：手機上提示框才不會太寬
  const parts = [
    a.kana ? `假名 ${a.kana} 題` : '',
    a.review ? `單字 ${a.review} 次` : '',
    a.writing ? `手寫 ${a.writing} 字` : '',
    a.drill ? `練習題 ${a.drill} 題` : '',
    a.lesson ? `完成 ${a.lesson} 課` : '',
    a.tutor ? `AI 家教 ${a.tutor} 次` : '',
  ].filter(Boolean);
  return [{ text: a.total ? `練習 ${a.total} 次` : '沒有學習', strong: true }, { text: ymdw(day.date, thisYear) }, ...parts.map((text) => ({ text }))];
}

/**
 * 日曆上方的月份：標在那個月第一次出現的那一週（週日在那個月）。
 * 兩個月份靠太近（不到 3 欄）時：第一欄只露出上個月的尾巴，就讓給下個月；其他情況跳過新的月份。
 */
export function monthLabels(weeks: CalendarDay[][]): { col: number; text: string }[] {
  const out: { col: number; text: string }[] = [];
  weeks.forEach((col, w) => {
    const m = new Date(col[0].date).getMonth();
    const prev = w ? new Date(weeks[w - 1][0].date).getMonth() : -1;
    if (m === prev) return;
    const label = { col: w, text: `${m + 1}月` };
    const last = out[out.length - 1];
    if (!last || w - last.col >= 3) out.push(label);
    else if (out.length === 1 && last.col === 0) out[0] = label;
  });
  return out;
}

export function Heatmap({ weeks, todayKey, label }: { weeks: CalendarDay[][]; todayKey: string; label: string }) {
  const { ref, show, hide, box } = useTip();
  const width = LEFT + weeks.length * STEP;
  const height = TOP + 7 * STEP;
  const byKey = new Map(weeks.flat().map((d) => [d.key, d]));
  const months = monthLabels(weeks).map((m) => ({ x: LEFT + m.col * STEP, text: m.text }));
  const thisYear = Number(todayKey.slice(0, 4));
  const onMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const key = (e.target as Element).getAttribute?.('data-k');
    const day = key ? byKey.get(key) : undefined;
    if (day) show(e, activityLines(day, thisYear));
    else hide();
  };
  return (
    <div className="viz-fig" ref={ref}>
      <svg
        className="heatmap"
        viewBox={`0 0 ${width} ${height}`}
        style={{ maxWidth: width * 1.6 }}
        role="img"
        aria-label={label}
        onPointerMove={onMove}
        onPointerDown={onMove}
        onPointerLeave={hide}
      >
        {months.map((m) => (
          <text key={m.x} x={m.x} y={10} className="viz-axis">
            {m.text}
          </text>
        ))}
        {[1, 3, 5].map((r) => (
          <text key={r} x={0} y={TOP + r * STEP + CELL - 2} className="viz-axis">
            {WEEK[r]}
          </text>
        ))}
        {weeks.map((col, w) =>
          col.map((d, r) =>
            d.future ? null : (
              <rect
                key={d.key}
                data-k={d.key}
                x={LEFT + w * STEP}
                y={TOP + r * STEP}
                width={CELL}
                height={CELL}
                rx={3}
                className={`hm hm-${d.level}${d.key === todayKey ? ' hm-today' : ''}`}
              />
            ),
          ),
        )}
      </svg>
      <p className="viz-scale" aria-hidden="true">
        少
        {[0, 1, 2, 3, 4].map((l) => (
          <span key={l} className={`hm-swatch hm-${l}`} />
        ))}
        多
      </p>
      {box}
    </div>
  );
}

/* ---------------- 每週的直條圖（小圖並排，各自的刻度） ---------------- */

/** 上面圓角 4px、底部直角的直條 */
function barPath(x: number, y: number, w: number, h: number): string {
  const r = Math.min(4, h, w / 2);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

export interface Column {
  /** 軸標（短的日期） */
  label: string;
  value: number;
  /** 提示裡的日期（不是今年的加上年份）；沒有就用 label */
  tip?: string;
}

export function Columns({ data, unit, max, color, label }: { data: Column[]; unit: string; max: number; color: string; label: string }) {
  const { ref, show, hide, open, box } = useTip();
  const [hoverAt, setHover] = useState<number | null>(null);
  const hover = open ? hoverAt : null;
  const W = 260;
  const H = 132;
  const L = 30;
  const T = 18;
  const B = 108;
  const band = (W - L - 2) / data.length;
  const bw = Math.min(24, band * 0.62);
  const y = (v: number) => B - (v / max) * (B - T);
  const last = data.length - 1;
  return (
    <div className="viz-fig" ref={ref}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} onPointerLeave={hide}>
        <line x1={L} x2={W} y1={T} y2={T} className="viz-grid" />
        <line x1={L} x2={W} y1={B} y2={B} className="viz-base" />
        <text x={L - 6} y={T + 4} className="viz-axis" textAnchor="end">
          {fmt(max)}
        </text>
        <text x={L - 6} y={B + 4} className="viz-axis" textAnchor="end">
          0
        </text>
        {data.map((d, i) => {
          const x = L + i * band + (band - bw) / 2;
          const h = Math.max(0, B - y(d.value));
          const onShow = (e: ReactPointerEvent) => {
            setHover(i);
            show(e, [{ text: `${fmt(d.value)} ${unit}`, strong: true }, { text: `${d.tip ?? d.label} 那週` }]);
          };
          return (
            <g key={d.label}>
              {h > 0 ? <path d={barPath(x, B - h, bw, h)} fill={color} className={hover === i ? 'is-hover' : undefined} /> : null}
              {/* 碰觸範圍比直條大：整個欄位的高度 */}
              <rect x={L + i * band} y={T - 14} width={band} height={B - T + 14} className="viz-hit" onPointerMove={onShow} onPointerDown={onShow} />
            </g>
          );
        })}
        {/* 只標這一週的數字 */}
        <text x={L + last * band + band / 2} y={y(data[last].value) - 6} className="viz-label" textAnchor="middle">
          {fmt(data[last].value)}
        </text>
        <text x={L + band / 2} y={H - 6} className="viz-axis" textAnchor="middle">
          {data[0].label}
        </text>
        <text x={L + last * band + band / 2} y={H - 6} className="viz-axis" textAnchor="middle">
          這週
        </text>
      </svg>
      {box}
    </div>
  );
}

/* ---------------- 進步曲線 ---------------- */

export interface Series {
  name: string;
  color: string;
  points: Point[];
}

export function LineChart({ series, max, unit, label, legend = true }: { series: Series[]; max: number; unit: string; label: string; legend?: boolean }) {
  const { ref, show, hide, open, box } = useTip();
  const [atIdx, setAt] = useState<number | null>(null);
  const at = open ? atIdx : null;
  const W = 320;
  const H = 160;
  const L = 30;
  const R = 40;
  const T = 12;
  const B = 132;
  const n = series[0]?.points.length ?? 0;
  // 最後一點是今天：不是今年的日期，提示加上年份
  const thisYear = n ? new Date(series[0].points[n - 1].date).getFullYear() : 0;
  const x = (i: number) => (n <= 1 ? (L + W - R) / 2 : L + (i / (n - 1)) * (W - L - R));
  const y = (v: number) => B - (v / max) * (B - T);
  // 中間那條格線只在剛好是整數時畫（上限 5 的一半是 2.5，標成「3」會對不上）
  const ticks = Number.isInteger(max / 2) ? [0, max / 2, max] : [0, max];
  const onMove = (e: ReactPointerEvent<SVGRectElement>) => {
    const svg = e.currentTarget.ownerSVGElement;
    if (!svg || !n) return;
    const box = svg.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    const i = n <= 1 ? 0 : Math.round(((px - L) / (W - L - R)) * (n - 1));
    const idx = Math.min(n - 1, Math.max(0, i));
    setAt(idx);
    show(e, [
      { text: ymdw(series[0].points[idx].date, thisYear) },
      ...series.map((s) => ({ text: `${fmt(s.points[idx].value)} ${unit} · ${s.name}`, color: s.color, strong: true })),
    ]);
  };
  return (
    <div className="viz-fig" ref={ref}>
      {legend && series.length > 1 ? (
        <p className="viz-legend">
          {series.map((s) => (
            <span key={s.name}>
              <span className="viz-key" style={{ background: s.color }} />
              {s.name}
            </span>
          ))}
        </p>
      ) : null}
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R + 6} y1={y(t)} y2={y(t)} className={t === 0 ? 'viz-base' : 'viz-grid'} />
            <text x={L - 6} y={y(t) + 4} className="viz-axis" textAnchor="end">
              {fmt(Math.round(t))}
            </text>
          </g>
        ))}
        {series.length === 1 && n > 1 ? (
          <path
            d={`M${x(0)},${B}` + series[0].points.map((p, i) => `L${x(i)},${y(p.value)}`).join('') + `L${x(n - 1)},${B}Z`}
            fill={series[0].color}
            opacity={0.1}
          />
        ) : null}
        {series.map((s) =>
          n > 1 ? (
            <path key={s.name} d={s.points.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.value)}`).join('')} className="viz-line" stroke={s.color} />
          ) : null,
        )}
        {at !== null ? <line x1={x(at)} x2={x(at)} y1={T} y2={B} className="viz-cross" /> : null}
        {series.map((s) => {
          const p = s.points[n - 1];
          if (!p) return null;
          // 線尾的數字靠太近會疊在一起：那就都不標，看圖例、提示和表格
          const crowded = series.some((o) => o !== s && o.points[n - 1] && Math.abs(y(o.points[n - 1].value) - y(p.value)) < 13);
          return (
            <g key={s.name}>
              <circle cx={x(n - 1)} cy={y(p.value)} r={4} fill={s.color} className="viz-dot" />
              {crowded ? null : (
                <text x={x(n - 1) + 9} y={y(p.value) + 4} className="viz-label">
                  {fmt(p.value)}
                </text>
              )}
            </g>
          );
        })}
        {n ? (
          <>
            <text x={x(0)} y={H - 8} className="viz-axis" textAnchor={n > 1 ? 'start' : 'middle'}>
              {n > 1 ? md(series[0].points[0].date) : '今天'}
            </text>
            {n > 1 ? (
              <text x={x(n - 1)} y={H - 8} className="viz-axis" textAnchor="end">
                今天
              </text>
            ) : null}
          </>
        ) : null}
        <rect x={L} y={T} width={W - L - R} height={B - T} className="viz-hit" onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={hide} />
      </svg>
      {box}
    </div>
  );
}
