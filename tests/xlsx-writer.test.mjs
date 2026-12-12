// Tests the BUILT dist/content/xlsx-writer.js (npm test builds first) in a vm context,
// the same way it runs in the Shopee tab's MAIN world.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { randomBytes } from 'node:crypto';
import { docZip } from './helpers/zip.mjs';

const src = fs.readFileSync(new URL('../dist/content/xlsx-writer.js', import.meta.url), 'utf8');
const ctx = { TextEncoder };
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(src, ctx);
const { taoXlsx, crc32, tenCot, xmlText, excelSerial } = ctx.__shopeeStatsXlsx;

const utf8 = (s) => new TextEncoder().encode(s);

const cols3 = [
  { tieuDe: 'Mã đơn', kieu: 'text', rong: 18 },
  { tieuDe: 'Ngày giao', kieu: 'date', rong: 17 },
  { tieuDe: 'Số tiền', kieu: 'money', rong: 15 },
];
const rows2 = [
  ['123', Date.UTC(2026, 11, 12, 3, 30), 250000],
  ['456', null, 99000],
];

test('crc32 matches zlib', () => {
  assert.equal(crc32(utf8('123456789')), 0xcbf43926);
  assert.equal(crc32(new Uint8Array(0)), 0);
  const random = randomBytes(10 * 1024);
  assert.equal(crc32(new Uint8Array(random)), zlib.crc32(random));
});

test('column letters', () => {
  assert.equal(tenCot(0), 'A');
  assert.equal(tenCot(25), 'Z');
  assert.equal(tenCot(26), 'AA');
  assert.equal(tenCot(701), 'ZZ');
  assert.equal(tenCot(702), 'AAA');
});

test('xml text escapes and strips invalid characters', () => {
  assert.equal(xmlText('a<b&"c\'\u0001\uD800x😀 Áo khoác'), 'a&lt;b&amp;&quot;c&apos;x😀 Áo khoác');
  assert.equal(xmlText('a\tb\nc'), 'a\tb\nc');
});

test('excel serial in local time', () => {
  assert.equal(excelSerial(Date.UTC(2026, 11, 12, 3, 30), -420), 46368.4375);
  assert.equal(excelSerial(0, 0), 25569);
});

test('workbook structure', () => {
  const files = docZip(taoXlsx(cols3, rows2, { tenSheet: 'Đơn hàng', tzOffsetMinutes: -420 }));
  assert.deepEqual([...files.keys()].sort(), [
    '[Content_Types].xml', '_rels/.rels', 'xl/_rels/workbook.xml.rels',
    'xl/styles.xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml',
  ]);
  assert.ok(files.get('xl/workbook.xml').includes(Buffer.from('name="Đơn hàng"', 'utf8')));

  const sheet = files.get('xl/worksheets/sheet1.xml').toString('utf8');
  assert.ok(sheet.includes('<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>'));
  assert.ok(sheet.includes('<autoFilter ref="A1:C3"/>'));
  assert.match(sheet, /<c r="A1" t="inlineStr" s="1"><is><t xml:space="preserve">Mã đơn<\/t><\/is><\/c>/);
  assert.match(sheet, /<c r="B2" s="2"><v>46368\.4375<\/v><\/c>/);
  assert.match(sheet, /<c r="C2" s="3"><v>250000<\/v><\/c>/);
  assert.doesNotMatch(sheet, /r="B3"/);
  // Excel rejects a sheet whose children are out of schema order
  const order = ['<sheetViews', '<sheetFormatPr', '<cols', '<sheetData', '<autoFilter'].map((t) => sheet.indexOf(t));
  assert.ok(order.every((i, k) => i > 0 && (k === 0 || i > order[k - 1])), `child order: ${order}`);
});

test('large export', () => {
  const cols9 = Array.from({ length: 9 }, (_, i) => ({ tieuDe: 'Cột ' + i, kieu: i % 3 === 0 ? 'text' : 'money', rong: 12 }));
  const rows = Array.from({ length: 10000 }, (_, r) => cols9.map((c, i) => (c.kieu === 'text' ? `Sản phẩm ${r}-${i} 😀` : r * 1000 + i)));
  const start = performance.now();
  const bytes = taoXlsx(cols9, rows, { tenSheet: 'Đơn hàng', tzOffsetMinutes: -420 });
  const ms = performance.now() - start;
  assert.ok(ms < 2000, `took ${ms}ms`);
  const sheet = docZip(bytes).get('xl/worksheets/sheet1.xml').toString('utf8');
  assert.ok(sheet.includes('<autoFilter ref="A1:I10001"/>'));
});
