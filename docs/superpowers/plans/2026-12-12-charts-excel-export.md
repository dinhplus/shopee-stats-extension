# Charts, Excel Export & Savings Fix Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship v2.0.2 with a corrected "Tiết kiệm", an "📥 Xuất Excel" export built inside the Shopee tab, and hand-drawn SVG spending charts in the popup.

**Architecture:** The MAIN-world content script (`shopee-stats.js`) gains an export mode that collects one row per product during the existing pagination loop and hands them to a new dependency-free XLSX writer (`public/content/xlsx-writer.js`), which downloads the file from the page. Only export metadata (file name, row count) travels to storage via the bridge. The popup derives chart series from the stats it already has and renders them with small React/SVG components.

**Tech Stack:** Plain JS content scripts, React 19 + TypeScript popup, Vite 6, `node:test` + `node:vm` tests, Node ≥ 22.18 (native `.ts` imports, `zlib.crc32`).

**Spec:** `docs/superpowers/specs/2026-12-12-charts-excel-export-design.md`, plus `CLAUDE.md` for the project's rules.

## Global Constraints

- Content scripts stay plain JS. In `shopee-stats.js`, messages keep the exact form `chrome.runtime.sendMessage({` with `type: 'progress' | 'complete' | 'error'` in single quotes. Do not add message types.
- No new permissions, no new npm dependencies.
- Order contents (product/shop names, variants, order IDs) go **only** into the downloaded file. Never into `chrome.storage`, `console.*`, error messages or diagnostics.
- Prices are × 100000. `item_price` is the unit price (fallback `order_price`). `price_before_discount` is the unit list price: missing, null or 0 falls back to the unit price. `final_total` is the amount paid.
- Ignore `parcel_cards`. Never read `tracking_info.driver_name` / `driver_phone`, images, or user IDs.
- Popup is 500 × 600px; brand color `#ee4d2d` (validated as a single series on `#ffffff` and `#f8f9fa`). All UI text is Vietnamese.
- Stats saved by older versions lack new fields: every new `Statistics` field is optional.
- `npm test` must pass at the end of every task. `npx tsc --noEmit` must be clean.

## Review Focus

1. **Product names with emoji, Vietnamese diacritics, `&<>"'`, control characters or lone surrogates**: the file must open in Excel without a repair prompt, with text intact (control characters dropped). Covered in Task 2 (`xmlText` cases) and in the Task 2 real-Excel step.
2. **Large accounts (thousands of orders)**: the export must finish and stay valid. Task 2: 10,000 rows in under 2s, ZIP verified.
3. **Orders missing optional fields** (no `shop_info`, no `name` / `model_name`, several `order_list_cards`): empty cells, no crash, the paid amount still once per order. Task 3.
4. **A second export on the same page load** (Chrome's "download multiple files" prompt): `lanXuat` counts up and the popup shows the hint. Task 3 (count) and Task 4 (copy).
5. **Empty or brand-new accounts and sparse data** (0 orders, only undated orders, one year, all-zero months): export is header-only, charts show zeros with no NaN or division by zero, share bars are 0. Tasks 3 and 5.

---

### Task 0: Branch and checkpoint the work already done

**Files:** none (git only)

- [ ] **Step 1:** `git switch -c feature/v2.0.2` (from `master`).
- [ ] **Step 2:** Commit the bug fixes: `shopee-stats.js public/content/bridge.js src/ tests/ package.json package-lock.json public/manifest.json`, message `fix: keep results when popup closes, paginate by next_offset, count undated orders (v2.0.2)`.
- [ ] **Step 3:** Commit the tooling and docs: `CLAUDE.md .claude/ .gitignore docs/` plus the deletion of `.github/copilot-instructions.md`, message `chore: move AI instructions from Copilot to Claude Code; add design spec and plan`.
- [ ] **Step 4:** `npm test` → 13 pass. `git status` is clean.

### Task 1: Correct savings and record the run time

**Files:**
- Modify: `shopee-stats.js` (the per-item loop inside `orders.forEach`, and the `complete` payload)
- Modify: `src/types/shopee.ts`
- Modify: `tests/content-scripts.test.mjs`
- Modify: `CLAUDE.md` (the "Shopee API" section: replace the "Unverified whether…" savings line with the price facts from the spec)

**Interfaces:**
- Produces: `Statistics.thoiDiemChay?: number` (ms at completion). `OrderItem` gains optional `item_price`, `price_before_discount`, `name`, `model_name`. `ShopeeOrder.info_card.order_id?: number`. `OrderListCard.shop_info?: { shop_name?: string }`.
- Produces (tests): `order(finalTotal, items, ctime, shippingShape)` where each item is `[unitPrice, amount, listPrice?, name?, model?]`. It emits `item_price` = `order_price` = unitPrice × 1e5, `price_before_discount` only when `listPrice` is given, plus `name` / `model_name` when given. The card gets `shop_info.shop_name` and `info_card.order_id` from an extra options argument `{ orderId, shopName }`. Task 3 relies on this helper.

- [ ] **Step 1: Write the failing tests** in `tests/content-scripts.test.mjs`:
  - `savings use list price × quantity minus amount paid`: one order, `final_total` 250, item `[100, 2, 150]` → `tongtienhangchuagiam === 300`, `tongTienTietKiem === 50`.
  - `missing or zero list price falls back to the unit price`: items `[100, 1]` and `[80, 3, 0]` in an order paying 340 → `tongtienhangchuagiam === 340`, `tongTienTietKiem === 0`.
  - `completion records the run time`: `thoiDiemChay` is a number within 5s of `Date.now()`.
- [ ] **Step 2:** `npm test` → the three new tests FAIL. Savings is computed from `order_price` without quantity; `thoiDiemChay` is undefined.
- [ ] **Step 3: Implement.** Per item: `donGia = item_price ?? order_price`; `giaGoc = price_before_discount > donGia ? price_before_discount : donGia`; add `giaGoc × amount / 100000` to `tongTienChuaGiamDonHang` and `tongtienhangchuagiam`. Add `thoiDiemChay: Date.now()` to the `complete` payload. Update the types.
- [ ] **Step 4:** `npm test` → all pass. `npx tsc --noEmit` is clean.
- [ ] **Step 5: Commit** `fix: savings = list price × quantity − amount paid; record run time`.

### Task 2: Dependency-free XLSX writer

**Files:**
- Create: `public/content/xlsx-writer.js`
- Create: `tests/helpers/zip.mjs`
- Create: `tests/xlsx-writer.test.mjs`
- Modify: `vite.config.ts` (copy `public/content/xlsx-writer.js` → `dist/content/xlsx-writer.js` next to `bridge.js`)

**Interfaces:**
- Produces: the script defines `window.__shopeeStatsXlsx = { taoXlsx, crc32, tenCot, xmlText, excelSerial }`:
  - `taoXlsx(columns, rows, options) → Uint8Array`
    - `columns: Array<{ tieuDe: string, kieu: 'text'|'number'|'money'|'date', rong: number }>`
    - `rows: Array<Array<string|number|null>>`: date cells are epoch ms; `null` = empty cell
    - `options: { tenSheet: string, tzOffsetMinutes?: number }`. When `tzOffsetMinutes` is omitted, each date uses its own `new Date(ms).getTimezoneOffset()`.
  - `crc32(bytes: Uint8Array) → number` (unsigned)
  - `tenCot(index0: number) → string`
  - `xmlText(s: string) → string`: escapes and strips characters that are invalid in XML 1.0
  - `excelSerial(ms: number, tzOffsetMinutes: number) → number`
- Produces: `tests/helpers/zip.mjs` exports `docZip(bytes) → Map<string, Buffer>`. It walks the central directory, accepts only method 0, and throws on a CRC mismatch (checked with `zlib.crc32`) or a size mismatch. Task 3 uses it too.
- Script shape: one IIFE that assigns to `window`. It must run unchanged in Chrome's MAIN world and in a `node:vm` context whose global has `window` (see `makeWorld` in `tests/content-scripts.test.mjs`). It uses `TextEncoder`, so the test world must provide it.

- [ ] **Step 1: Write the failing tests** in `tests/xlsx-writer.test.mjs`. Load `dist/content/xlsx-writer.js` into a vm context that has `window`, `TextEncoder`, `Uint8Array` and `DataView`.
  - `crc32 matches zlib`: `crc32(utf8("123456789")) === 0xcbf43926`, `crc32(empty) === 0`, and a random 10KB buffer equals `zlib.crc32`.
  - `column letters`: `tenCot(0)==='A'`, `tenCot(25)==='Z'`, `tenCot(26)==='AA'`, `tenCot(701)==='ZZ'`, `tenCot(702)==='AAA'`.
  - `xml text escapes and strips invalid characters`: `xmlText('a<b&"c\'\u0001\uD800x😀 Áo khoác')` === `'a&lt;b&amp;&quot;c&apos;x😀 Áo khoác'`; tab and `\n` are kept.
  - `excel serial in local time`: `excelSerial(Date.UTC(2026,11,12,3,30), -420) === 46368.4375`; `excelSerial(0, 0) === 25569`.
  - `workbook structure`: `docZip(taoXlsx(cols3, rows2, {tenSheet:'Đơn hàng', tzOffsetMinutes:-420}))` has exactly `[Content_Types].xml`, `_rels/.rels`, `xl/workbook.xml`, `xl/_rels/workbook.xml.rels`, `xl/styles.xml`, `xl/worksheets/sheet1.xml`. `workbook.xml` contains `name="Đơn hàng"` as UTF-8 bytes. `sheet1.xml` contains `<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>` and `<autoFilter ref="A1:C3"/>`. Header cells are `t="inlineStr"` with style 1, a date cell is numeric `46368.4375` with style 2, a money cell is numeric with style 3, and a `null` produces no `<c>`.
  - `large export`: 10,000 rows × 9 columns builds in under 2000 ms and `docZip` validates.
- [ ] **Step 2:** `npm test` → FAIL (`dist/content/xlsx-writer.js` does not exist).
- [ ] **Step 3: Implement `xlsx-writer.js`.** Pinned facts:
  - ZIP: stored (method 0); version 20; flags 0 (all entry names are ASCII); DOS time/date 0. For each entry, a local header `0x04034b50` then the data. Then one central-directory record `0x02014b50` per entry, then EOCD `0x06054b50`. All little-endian, sizes and CRC as computed.
  - Styles `cellXfs` indices: 0 = default, 1 = bold header (font 1), 2 = date (`numFmtId 164` = `dd/mm/yyyy hh:mm`, `applyNumberFormat="1"`), 3 = integer money (`numFmtId 3` = `#,##0`). Quantity (`number`) uses style 3 as well.
  - Sheet child order is required by Excel: `sheetViews`, `sheetFormatPr`, `cols`, `sheetData`, `autoFilter`. Use `<cols>` widths from `rong` with `customWidth="1"`.
  - Strings are `<c r="B5" t="inlineStr" s="0"><is><t xml:space="preserve">…</t></is></c>`. Numbers are `<c r="F5" s="3"><v>…</v></c>`.
- [ ] **Step 4:** `npm test` → all pass.
- [ ] **Step 5: Check in real Excel.** Tell the user first that an Excel window will open. Write a sample file to the scratchpad with a node script; it should include a Vietnamese name with an emoji, a control character, a date and money values. Open it with `open -a "Microsoft Excel" <file>`. Expect: no "We found a problem" prompt, text intact, `dd/mm/yyyy hh:mm` dates, `#,##0` money, a frozen bold header, filter arrows. Read A2:B2 back with `osascript` to confirm the values.
- [ ] **Step 6: Commit** `feat: add dependency-free xlsx writer for the export`.

### Task 3: Export mode in the content script and bridge

**Files:**
- Modify: `shopee-stats.js`
- Modify: `public/content/bridge.js`
- Modify: `tests/content-scripts.test.mjs`
- Modify: `PRIVACY_POLICY.md`, `CLAUDE.md`, `.claude/agents/extension-reviewer.md`, `.claude/skills/release/SKILL.md`

**Interfaces:**
- Consumes: `window.__shopeeStatsXlsx.taoXlsx` (Task 2); the `order()` fixture (Task 1).
- Produces:
  - **Input:** `shopee-stats.js` reads `window.__shopeeStatsExtOptions` once at start. `{ xuatExcel: true }` turns export on; a missing value means off.
  - **Completion message:** the `complete` message gets a sibling field next to `data`: `xuatExcel: { ok: true, tenFile, soDong, lanXuat } | { ok: false, loi, lanXuat }`. It is present only in export mode.
  - **Export counter:** `window.__shopeeStatsExtSoLanXuat` counts export attempts on this page load. `lanXuat` is its value after incrementing.
  - **Bridge:** on `SHOPEE_STATS_COMPLETE`, the bridge also saves `lastExport: e.data.xuatExcel ?? null`.
  - **Columns,** in order (`tieuDe` / `kieu` / `rong`):
    - Mã đơn / text / 18 (the order ID written as a string, because Excel shows 15+ digit numbers in scientific notation)
    - Ngày giao / date / 17
    - Shop / text / 24
    - Sản phẩm / text / 50
    - Phân loại / text / 20
    - Số lượng / number / 9
    - Đơn giá / money / 13
    - Thành tiền / money / 14
    - Số tiền đã trả / money / 15 (filled on each order's first row only)
  - **Sheet and file:** `tenSheet: 'Đơn hàng'`. File name `shopee-don-hang-YYYY-MM-DD.xlsx` (local date of the run).
  - **Download:** a Blob of type `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`, `URL.createObjectURL`, then a temporary `<a download>` appended to `document.body || document.documentElement`, `click()`, removed, and the URL revoked after 60s.

- [ ] **Step 1: Extend the harness.**
  - `makeTab({ ..., options })` sets `main.__shopeeStatsExtOptions`.
  - `tab.injectXlsx()` runs `dist/content/xlsx-writer.js` in MAIN.
  - The MAIN world gets fakes for `document`, `Blob`, `URL` and `TextEncoder` that record downloads as `tab.downloads: Array<{ fileName, bytes }>`.
- [ ] **Step 2: Write the failing tests.** Use the Task 2 `docZip`. Parse sheet cells with a small regex helper in the test file.
  - `export downloads one row per product, paid amount once per order`: 2 orders (one with 2 items) → 3 data rows. Row 1 of each order has paid = `final_total`, the other row is empty. Thành tiền = Đơn giá × Số lượng. `xuatExcel` is `{ok:true, soDong:3, lanXuat:1}`, and the file name matches `/^shopee-don-hang-\d{4}-\d{2}-\d{2}\.xlsx$/`.
  - `rows sorted by delivery newest first, undated last, an order's items together`.
  - `missing shop, product or variant names become empty cells`, including an order with two `order_list_cards`.
  - `export with zero orders produces a header-only file`: `soDong: 0`.
  - `export failure still saves the stats`: no writer injected → `shopeeStats` saved and `lastExport.ok === false` with a `loi` string.
  - `second export on the same page reports lanXuat 2`.
  - `a normal run saves lastExport null and downloads nothing`.
  - `storage never contains product names, shop names or order IDs`: the fixture's names and IDs do not appear in `JSON.stringify(tab.storage)`.
- [ ] **Step 3:** `npm test` → the new tests FAIL.
- [ ] **Step 4: Implement.**
  - In the existing per-order loop (export mode only), build per-order groups `{ thoiGian, dong[] }`.
  - At completion, sort the groups and flatten them, then call `taoXlsx` and download. The whole export (build + download) sits in its own try/catch. Its error becomes `xuatExcel.ok=false`, and the stats are still sent.
  - Never put row data into the message, the console or the error text.
  - Update `bridge.js`.
- [ ] **Step 5:** `npm test` → all pass.
- [ ] **Step 6: Update the docs.**
  - `PRIVACY_POLICY.md`: export reads product names, shop names, variants and order IDs only to build a file on the user's device when they click "Xuất Excel". Nothing is stored or sent. Update the date.
  - `CLAUDE.md`: add the writer row to "What actually runs", the export flow, `lastExport` in the storage section, and the privacy rule's single exception (the downloaded file).
  - `extension-reviewer.md`: three files in `content/`; order data is allowed only in the downloaded file.
  - `release/SKILL.md`: expect `content/xlsx-writer.js` in the zip.
- [ ] **Step 7: Commit** `feat: export the order list to Excel from the Shopee tab`.

### Task 4: Popup: export button, injection, result line

**Files:**
- Modify: `src/components/Popup.tsx`, `src/components/Popup.css`
- Modify: `src/utils/loading-state.ts` (add `'lastExport'` to `STORAGE_KEYS`)
- Modify: `src/types/shopee.ts` (`export interface ExportResult { ok: boolean; tenFile?: string; soDong?: number; lanXuat?: number; loi?: string }`)

**Interfaces:**
- Consumes: Task 3's options global, the injection files and `lastExport`.
- Produces: `startRun(xuatExcel: boolean)` replaces the body of `handleStartStats`. Injection order on the active tab:
  1. `bridge.js` in ISOLATED
  2. a MAIN `func` with `args: [xuatExcel]` that sets `window.__shopeeStatsExtOptions = { xuatExcel }`
  3. `files: ['content/xlsx-writer.js', 'content/content.js']` in MAIN

  Start, Export and Reset all clear `lastExport`.

- [ ] **Step 1: Implement.**
  - Add the "📥 Xuất Excel" button beside "🔄 Bắt Đầu Lại" in `.stats-header`, and a secondary button under "🚀 Bắt Đầu Thống Kê". Both are disabled while loading and use the same Shopee-tab check.
  - Add the result line under the header:
    - `✅ Đã tạo {tenFile} ({soDong} dòng)`
    - when `lanXuat ≥ 2`, append `Nếu Chrome hỏi "tải nhiều tệp", chọn Cho phép. Không thấy file? Tải lại trang Shopee rồi xuất lại.`
    - on failure: `⚠️ Không tạo được file Excel: {loi}`
- [ ] **Step 2:** `npx tsc --noEmit` is clean, and `npm test` passes.
- [ ] **Step 3: Check in a browser.** Serve `dist/assets` with the mocked-`chrome` page from the scratchpad (as earlier in this project) and check these scenarios:
  - Export click → injected order `ISOLATED:bridge.js`, `MAIN:func(true)`, `MAIN:xlsx-writer.js+content.js`.
  - Start click → `func(false)`.
  - `lastExport` ok, ok with `lanXuat: 2`, and failed → the copy above.

  Screenshot each.
- [ ] **Step 4: Commit** `feat: add Excel export button and result to the popup`.

### Task 5: Chart data helpers and compact money format

**Files:**
- Create: `src/components/charts/chart-data.ts`
- Modify: `src/utils/format.ts`
- Create: `tests/chart-data.test.mjs`

**Interfaces:**
- Produces (both files use only `import type`, so the tests can import them directly):
  - `export interface MonthPoint { year: number; month: number; tongTien: number; donHang: number }` (`month` is 1–12)
  - `last12Months(theoNam: YearBasedStats, endMs: number): MonthPoint[]`: 12 points, oldest first, ending with `endMs`'s local month
  - `monthsOfYear(theoNam: YearBasedStats, year: number): MonthPoint[]`: January to December
  - `yearShare(theoNam: YearBasedStats): Record<string, number>`: each year's `total.tongTien` ÷ the largest; all 0 when the largest is 0
  - `formatCompactVnd(value: number): string`

- [ ] **Step 1: Write the failing tests.** Build `endMs` with `new Date(y, m, d).getTime()` so the tests don't depend on the time zone.
  - `last12Months` ending Dec 2026 → first `{2026,1}`, last `{2026,12}`.
  - Ending Feb 2027 → `{2026,3}` to `{2027,2}`.
  - Missing months, and `{}`, give 12 zero points.
  - `monthsOfYear` with only March data → 12 points, March filled.
  - `yearShare({2026: 1,900,000, 2025: 531,000})` → `{2026: 1, 2025: ≈0.27947}`; all-zero input → zeros.
  - `formatCompactVnd`: `0→'0'`, `950→'950'`, `850000→'850k'`, `1250000→'1.3tr'`, `12000000→'12tr'`.
- [ ] **Step 2:** `npm test` → FAIL (the modules don't exist).
- [ ] **Step 3:** Implement both modules.
- [ ] **Step 4:** `npm test` → all pass. `npx tsc --noEmit` is clean.
- [ ] **Step 5: Commit** `feat: chart data helpers and compact money format`.

### Task 6: Chart components and popup integration

**Files:**
- Create: `src/components/charts/MonthlyColumnChart.tsx`, `src/components/charts/ShareBar.tsx`, `src/components/charts/charts.css`
- Modify: `src/components/Popup.tsx`, `src/components/Popup.css`
- Modify: `STORE_LISTING.md`, `README.md` (feature lists: charts, Excel export, corrected savings; replace the README's v1 file tree with a pointer to `CLAUDE.md`)

**Interfaces:**
- Consumes: Task 5's helpers; `Statistics.thoiDiemChay` (Task 1).
- Produces:
  - `MonthlyColumnChart({ points, ariaLabel, markYears }: { points: MonthPoint[]; ariaLabel: string; markYears?: boolean })`
  - `ShareBar({ share, label }: { share: number; label: string })`

- [ ] **Step 1: Implement**, following the `dataviz` skill (read `marks-and-anatomy.md`, `interaction.md`, `anti-patterns.md` first).
  - **Columns:** ≤ 24px wide, 4px rounded top, square base, gaps between bars. Use a hairline baseline and two hairline gridlines with `formatCompactVnd` ticks.
  - **Labels:** a direct value label on the highest month only, in text color, never orange.
  - **Hit areas:** a transparent full-band hit rect per month, focusable with `tabIndex=0` and an `aria-label` of `Tháng m/yyyy: X đ, N đơn`.
  - **Tooltip:** HTML, value first, then `Tháng m/yyyy · N đơn`. The hovered bar lifts.
  - **Zero months:** draw no bar but keep the hit area.
  - **Axis labels:** month numbers under each bar; with `markYears`, the year under the first bar and under each January.
  - **Sizing:** the SVG scales to its container. No fixed height that cuts off the axis band.
- [ ] **Step 2: Integrate into the popup.**
  - New section `📈 Chi tiêu 12 tháng gần nhất`, with subtitle `đến tháng m/yyyy`, above `⏰ Thống Kê Gần Đây`. Its data is `last12Months(thongKeTheoNam, thoiDiemChay ?? Date.now())`.
  - A `ShareBar` in each year row.
  - `MonthlyColumnChart(monthsOfYear(...))` above the month list when a year is expanded.
- [ ] **Step 3:** `npx tsc --noEmit` is clean, and `npm test` passes.
- [ ] **Step 4: Check in a browser** with the mocked page. Cover these scenarios:
  - 2 years of data
  - sparse months
  - a brand-new account (all zeros)
  - one year only
  - old saved stats without `thoiDiemChay`

  Check each one: hover tooltip; keyboard focus; no horizontal overflow at 500px; labels don't collide; the chart's highest bar agrees with the month list. Screenshot each, then go through `anti-patterns.md`.
- [ ] **Step 5:** Update `STORE_LISTING.md` and `README.md`.
- [ ] **Step 6: Commit** `feat: spending charts in the popup`.

### Task 7: Whole-branch verification

- [ ] **Step 1:** `npm test` passes and `npx tsc --noEmit` is clean.
- [ ] **Step 2:** Run the `extension-reviewer` agent on `master..feature/v2.0.2` and fix any blocking findings, each with a test.
- [ ] **Step 3:** The owner checks on their own account:
  - reload the extension and reopen the Shopee tab;
  - run the stats (check the charts and that the savings figure is plausible);
  - Xuất Excel → the file opens in Excel, the totals agree (SUM of "Số tiền đã trả" = "Tổng chi tiêu");
  - export a second time → the hint shows.
- [ ] **Step 4:** Hand over for `/release` (version is already 2.0.2; the owner updates the Web Store data disclosure).
