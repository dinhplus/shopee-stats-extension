// Chart series derived from the stats the popup already has. Pure functions, imported directly
// by tests/chart-data.test.mjs (type-only imports, so Node can strip the types).
import type { YearBasedStats } from '@/types/shopee';

export interface MonthPoint {
  year: number;
  /** 1–12 */
  month: number;
  tongTien: number;
  donHang: number;
}

function point(theoNam: YearBasedStats, year: number, month: number): MonthPoint {
  const stats = theoNam[String(year)]?.months?.[String(month)];
  return { year, month, tongTien: stats?.tongTien ?? 0, donHang: stats?.donHang ?? 0 };
}

/** The 12 calendar months ending with endMs's local month, oldest first; months without orders are 0. */
export function last12Months(theoNam: YearBasedStats, endMs: number): MonthPoint[] {
  const end = new Date(endMs);
  const points: MonthPoint[] = [];
  for (let back = 11; back >= 0; back--) {
    const d = new Date(end.getFullYear(), end.getMonth() - back, 1);
    points.push(point(theoNam, d.getFullYear(), d.getMonth() + 1));
  }
  return points;
}

/** January to December of one year. */
export function monthsOfYear(theoNam: YearBasedStats, year: number): MonthPoint[] {
  return Array.from({ length: 12 }, (_, i) => point(theoNam, year, i + 1));
}

/** Each year's spending as a fraction of the largest year's (all 0 when nothing was spent). */
export function yearShare(theoNam: YearBasedStats): Record<string, number> {
  const years = Object.keys(theoNam);
  const max = Math.max(0, ...years.map((y) => theoNam[y].total.tongTien));
  const share: Record<string, number> = {};
  for (const y of years) share[y] = max > 0 ? theoNam[y].total.tongTien / max : 0;
  return share;
}
