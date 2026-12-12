// Imports the TypeScript sources directly (Node strips types natively). End times are built with
// new Date(y, m, d) so the month arithmetic is checked in local time, whatever the machine's zone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { last12Months, monthsOfYear, yearShare } from '../src/components/charts/chart-data.ts';
import { formatCompactVnd } from '../src/utils/format.ts';

const stats = (tongTien, donHang) => ({ tongTien, donHang, sanPham: donHang, tienChuaGiam: tongTien });
const ym = (points) => points.map((p) => `${p.year}-${p.month}`);

test('last12Months ends with the month of endMs', () => {
  const points = last12Months({}, new Date(2026, 11, 12).getTime());
  assert.equal(points.length, 12);
  assert.deepEqual([points[0].year, points[0].month], [2026, 1]);
  assert.deepEqual([points[11].year, points[11].month], [2026, 12]);
});

test('last12Months spans a year boundary', () => {
  const points = last12Months({}, new Date(2027, 1, 3).getTime());
  assert.equal(ym(points)[0], '2026-3');
  assert.equal(ym(points)[11], '2027-2');
});

test('last12Months fills missing months with zeros and reads existing ones', () => {
  const theoNam = { 2026: { total: stats(300, 3), months: { 11: stats(200, 2), 12: stats(100, 1) } } };
  const points = last12Months(theoNam, new Date(2026, 11, 1).getTime());
  assert.deepEqual(points[10], { year: 2026, month: 11, tongTien: 200, donHang: 2 });
  assert.deepEqual(points[11], { year: 2026, month: 12, tongTien: 100, donHang: 1 });
  assert.ok(points.slice(0, 10).every((p) => p.tongTien === 0 && p.donHang === 0));
  assert.ok(last12Months({}, Date.now()).every((p) => p.tongTien === 0 && p.donHang === 0));
});

test('monthsOfYear returns January to December', () => {
  const points = monthsOfYear({ 2025: { total: stats(531, 5), months: { 3: stats(531, 5) } } }, 2025);
  assert.deepEqual(points.map((p) => p.month), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  assert.deepEqual(points[2], { year: 2025, month: 3, tongTien: 531, donHang: 5 });
  assert.equal(points.filter((p) => p.tongTien > 0).length, 1);
});

test('yearShare is each year relative to the largest', () => {
  const share = yearShare({
    2026: { total: stats(1900000, 17), months: {} },
    2025: { total: stats(531000, 5), months: {} },
  });
  assert.equal(share['2026'], 1);
  assert.ok(Math.abs(share['2025'] - 0.27947) < 1e-5);
  assert.deepEqual(yearShare({ 2024: { total: stats(0, 0), months: {} } }), { 2024: 0 });
  assert.deepEqual(yearShare({}), {});
});

test('formatCompactVnd', () => {
  assert.equal(formatCompactVnd(0), '0');
  assert.equal(formatCompactVnd(950), '950');
  assert.equal(formatCompactVnd(850000), '850k');
  assert.equal(formatCompactVnd(1250000), '1.3tr');
  assert.equal(formatCompactVnd(12000000), '12tr');
});
