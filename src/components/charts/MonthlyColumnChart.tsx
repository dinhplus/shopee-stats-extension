import React, { useState } from 'react';
import type { MonthPoint } from './chart-data';
import { formatCompactVnd, formatPrice } from '@/utils/format';
import './charts.css';

interface Props {
  points: MonthPoint[];
  ariaLabel: string;
  /** Show the year under the first column and under each January. */
  markYears?: boolean;
}

// Geometry in SVG units; the SVG scales to its container width (≈1:1 in the 500px popup).
const W = 440;
const H = 150;
const PAD = { left: 36, right: 6, top: 20, bottom: 32 };
const PLOT_W = W - PAD.left - PAD.right;
const PLOT_H = H - PAD.top - PAD.bottom;
const BASELINE = PAD.top + PLOT_H;
const MAX_BAR_W = 24;
const RADIUS = 4;

/**
 * Axis top: smallest of 1, 2, 3, 4, 5, 6, 8, 10 × 10^k that is ≥ value (1 when value is 0).
 * Every candidate has a clean half too, so both gridline labels stay exact (2.5tr → 1.25tr would not).
 */
function niceMax(value: number): number {
  if (value <= 0) return 1;
  const magnitude = Math.pow(10, Math.floor(Math.log10(value)));
  const step = [1, 2, 3, 4, 5, 6, 8, 10].find((s) => s * magnitude >= value) ?? 10;
  return step * magnitude;
}

/** Column with a rounded data end and a square base on the baseline. */
function columnPath(x: number, w: number, h: number): string {
  const r = Math.min(RADIUS, h, w / 2);
  const top = BASELINE - h;
  return `M${x},${BASELINE} V${top + r} Q${x},${top} ${x + r},${top} H${x + w - r} Q${x + w},${top} ${x + w},${top + r} V${BASELINE} Z`;
}

export function MonthlyColumnChart({ points, ariaLabel, markYears = false }: Props) {
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(0, ...points.map((p) => p.tongTien));
  const top = niceMax(max);
  const band = PLOT_W / points.length;
  const barW = Math.min(MAX_BAR_W, band - 6);
  const maxIndex = max > 0 ? points.findIndex((p) => p.tongTien === max) : -1;
  const y = (v: number) => BASELINE - (v / top) * PLOT_H;
  const cx = (i: number) => PAD.left + band * i + band / 2;

  const activePoint = active !== null ? points[active] : null;
  // Tooltip beside the hovered column at its top (flipped left on the right half), so it never
  // covers the section heading above the chart.
  let tooltipStyle: React.CSSProperties = {};
  if (active !== null && activePoint) {
    const flip = cx(active) > W * 0.6;
    const edgeX = flip ? cx(active) - barW / 2 - 6 : cx(active) + barW / 2 + 6;
    const anchorY = Math.min(y(activePoint.tongTien), BASELINE - 14);
    tooltipStyle = {
      left: `${(edgeX / W) * 100}%`,
      top: `${(anchorY / H) * 100}%`,
      transform: flip ? 'translate(-100%, -50%)' : 'translate(0, -50%)',
    };
  }

  return (
    <div className="month-chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="group" aria-label={ariaLabel}>
        {/* recessive grid: top and middle ticks, then the baseline */}
        {max > 0 &&
          [top, top / 2].map((v) => (
            <g key={v}>
              <line className="chart-grid" x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} />
              <text className="chart-tick" x={PAD.left - 6} y={y(v) + 3} textAnchor="end">
                {formatCompactVnd(v)}
              </text>
            </g>
          ))}
        <line className="chart-baseline" x1={PAD.left} x2={W - PAD.right} y1={BASELINE} y2={BASELINE} />
        <text className="chart-tick" x={PAD.left - 6} y={BASELINE + 3} textAnchor="end">0</text>

        {max === 0 && (
          <text className="chart-empty" x={PAD.left + PLOT_W / 2} y={PAD.top + PLOT_H / 2} textAnchor="middle">
            Chưa có chi tiêu trong giai đoạn này
          </text>
        )}

        {points.map((p, i) => {
          const h = (p.tongTien / top) * PLOT_H;
          const x = cx(i) - barW / 2;
          const showYear = markYears && (i === 0 || p.month === 1);
          return (
            <g key={`${p.year}-${p.month}`}>
              {h > 0 && <path className={`chart-bar${active === i ? ' is-active' : ''}`} d={columnPath(x, barW, h)} />}
              {i === maxIndex && (
                <text className="chart-value" x={cx(i)} y={BASELINE - h - 5} textAnchor="middle">
                  {formatCompactVnd(p.tongTien)}
                </text>
              )}
              <text className="chart-month" x={cx(i)} y={BASELINE + 13} textAnchor="middle">{p.month}</text>
              {showYear && (
                <text className="chart-year" x={cx(i)} y={BASELINE + 25} textAnchor="middle">{p.year}</text>
              )}
              {/* hit target: the whole band, bigger than the bar; same details on focus as on hover */}
              <rect
                className="chart-hit"
                x={PAD.left + band * i}
                y={PAD.top - 8}
                width={band}
                height={PLOT_H + 8 + 16}
                tabIndex={0}
                aria-label={`Tháng ${p.month}/${p.year}: ${formatPrice(p.tongTien)} đ, ${p.donHang} đơn`}
                onMouseEnter={() => setActive(i)}
                onMouseLeave={() => setActive(null)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
              />
            </g>
          );
        })}
      </svg>
      {activePoint && (
        <div className="chart-tooltip" style={tooltipStyle} aria-hidden="true">
          <strong>{formatPrice(activePoint.tongTien)} đ</strong>
          <span>Tháng {activePoint.month}/{activePoint.year} · {activePoint.donHang} đơn</span>
        </div>
      )}
    </div>
  );
}
