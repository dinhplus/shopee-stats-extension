# Spending charts, Excel export, and the savings fix (v2.0.2)

Status: approved approach (2026-12-12). Ships in 2.0.2 together with the bug fixes already in the
working tree (storage-based popup state, `next_offset` pagination, run guards, undated orders).

## Why

The popup shows totals and lists of numbers. The owner wants to **see** how spending moves over
time at a glance, and to get the **full order list into Excel** to work with it themselves. While
investigating the export, the "Tiết kiệm" (savings) figure turned out to be computed wrongly, so it
is fixed in the same release.

## Goals

1. Charts in the popup, drawn by hand (SVG, no chart library): light, good-looking, practical.
2. "📥 Xuất Excel": a real `.xlsx` with one row per product, built and downloaded **inside the
   Shopee tab**, so order details never pass through extension storage.
3. Correct savings: `Σ(original price × quantity) − amount paid`.

## Non-goals

- No dark mode (the popup has none today).
- No order data persisted anywhere by the extension (storage keeps totals only, as now).
- No new permissions (no `downloads`), no new dependencies.
- Not changing how undated orders or malformed orders are handled (separate, undecided question).

## Anti-goals (would make this a failure even if it "works")

- Order contents (product/shop names, order IDs) ending up in `chrome.storage`, logs, or error
  diagnostics.
- An export whose "Số tiền đã trả" column double counts when summed.
- A file Excel has to "repair" on open, or that shows Vietnamese text garbled.
- Charts that visually disagree with the numbers next to them.

## Constraints

- Content scripts are plain JS copied into `dist/` as-is (see `CLAUDE.md`); `shopee-stats.js` messages
  must keep the `chrome.runtime.sendMessage({ type: '…'` form for build-time patching. Only the three
  existing types (`progress`, `complete`, `error`) are patched; do not add new types.
- MAIN world has no `chrome.*`; ISOLATED world can't see page variables.
- Popup is 500 × 600px (`body` in `Popup.css`). Shopee orange `#ee4d2d` is the brand color
  (validated as a single series: passes on `#ffffff` and on the `#f8f9fa` row background).
- Chrome Web Store: no obfuscation, no remote code. Reading more fields means updating
  `PRIVACY_POLICY.md`; the Web Store dashboard's data disclosure is updated manually by the owner.
- Tests: Node `node:test`, content scripts tested from `dist/` in `node:vm` (see `tests/`).

## Evidence about the API (from the owner's account, counts only)

Field paths (per order `o` in `data.details_list`):

| Export column | Source |
|---|---|
| Mã đơn | `o.info_card.order_id` |
| Ngày giao | `o.shipping.tracking_info.ctime` (seconds; time of the **last shipping update**, usually delivery; the list API has no order-placed time) |
| Shop | `card.shop_info.shop_name` for each `card` in `o.info_card.order_list_cards` |
| Sản phẩm | `item.name` |
| Phân loại | `item.model_name` |
| Số lượng | `item.amount` |
| Đơn giá | `item.item_price` (fallback `item.order_price`) / 100000 |
| Thành tiền | Đơn giá × Số lượng |
| Số tiền đã trả | `o.info_card.final_total` / 100000, **first row of each order only** |

Items: `card.product_info.item_groups[].items[]`. Cards also carry `parcel_cards[]` (per-parcel split);
on 100/100 orders the parcel quantities equal `product_info`'s, so **ignore `parcel_cards`**.

Prices (two counts-only checks on the owner's account, 100 then 200 orders):
- `order_price === item_price` on 11/11 items with quantity > 1.
- `item_price` is the **unit** price. On orders containing a quantity > 1, the amount paid was
  closer to Σ(`item_price` × qty) than to Σ `item_price` in 10/17. If `item_price` were a line
  total, that would need paid > goods total, which happened on 1/183 single-quantity orders. The
  line-total reading is therefore ruled out; the other 7/17 are orders with large vouchers.
- `price_before_discount` is the unit list price: ≥ `item_price` on 17/18 multi-quantity items and
  96/115 items overall. It is **sometimes missing or 0** → fall back to `item_price` (never let a
  missing field turn a sum into NaN).
- `final_total === subtotal` on 100/100 orders, and it is **below** Σ prices on 173/183
  single-quantity orders (= on 9, above on 1): it is the amount actually paid, after vouchers.
  Shipping cannot be separated out.

Never read `tracking_info.driver_name` / `driver_phone`, images, or user IDs.

## Approaches considered

**Excel format**
- **Chosen: hand-written `.xlsx`** (ZIP "stored" + SpreadsheetML parts, ~150 lines). Real dates,
  bold frozen header, column widths, autofilter, no dependency.
- CSV + BOM: trivial, but Vietnamese-locale Excel may split columns on `;` vs `,`, and dates are text.
- SpreadsheetML 2003 `.xls`: Excel warns that format and extension don't match on every open.
- A library (SheetJS etc.): heavy, and must be bundled into an unbundled content script.

**Where the file is built** (owner chose option 1 of 3)
- **Chosen: in the Shopee tab (MAIN world)**, downloaded via a Blob + `<a download>` there.
- Through storage to the popup: puts order data in storage (anti-goal), size limits.
- `chrome.downloads`: new permission, re-review, privacy policy change.

**Export flow**
- **Chosen: the button runs a fresh full fetch in export mode**, which also refreshes the stats.
  Nothing order-level outlives the run.
- Keep rows in page memory after a stats run: gone on reload, readable by page scripts, and still
  needs a second trigger path.

**Charts**: SVG in React (owner's choice), single hue, hover tooltips.

## Design

### 1. Savings fix (`shopee-stats.js`)

Per item: `giaGoc = price_before_discount > donGia ? price_before_discount : donGia` (a missing,
null or 0 list price falls back to `donGia`), where `donGia = item_price ?? order_price`. `tienChuaGiam += giaGoc × amount / 100000`. Everything that
uses `tienChuaGiam` (totals, recent periods, years, months, undated group) follows. `tongTienTietKiem
= tongtienhangchuagiam − tongtienhang` is unchanged in form. Stats saved by older versions keep their
old numbers until the next run (acceptable; no migration).

### 2. Excel writer (`public/content/xlsx-writer.js`, new)

Plain JS, no dependencies, injected into the MAIN world **before** `content.js`; defines one global
`window.__shopeeStatsXlsx = { taoXlsx(columns, rows, options) → Uint8Array }`. Must run unchanged in
the browser and in a Node `vm` context (tests).

- ZIP: method 0 (stored), CRC-32 (table-based), local headers + central directory + EOCD.
- Parts: `[Content_Types].xml`, `_rels/.rels`, `xl/workbook.xml` (sheet "Đơn hàng"),
  `xl/_rels/workbook.xml.rels`, `xl/styles.xml`, `xl/worksheets/sheet1.xml`.
- Cells: strings as `inlineStr` (no shared strings); numbers as numbers; dates as Excel serials in
  **local time** (`(ms − tzOffset) / 86400000 + 25569`) with a `dd/mm/yyyy hh:mm` format.
- Styles: bold header; `#,##0` for money and quantities; date format above.
- Sheet: frozen first row, autofilter over the data, explicit column widths.
- XML-escape `& < > " '`; strip characters invalid in XML 1.0 (control chars except tab/newline,
  lone surrogates) from all strings.
- Encoding UTF-8 throughout (Vietnamese must survive).

### 3. Export mode in the content script

- Popup, before injecting: `chrome.scripting.executeScript({ world: 'MAIN', func, args: [mode] })`
  sets `window.__shopeeStatsExtOptions = { xuatExcel: true|false }`; then injects
  `['content/xlsx-writer.js', 'content/content.js']` in MAIN (always both, both modes). `bridge.js`
  as today. `vite.config.ts` copies `xlsx-writer.js` to `dist/content/`.
- `shopee-stats.js` reads the options **once at start** (a run in progress ignores later injections,
  as today). In export mode, the existing per-order loop also pushes rows (same traversal as the
  stats, so the file and the totals agree). Missing optional fields (shop name, product name,
  variant) become empty cells, never a crash.
- At the end of an export run: build the workbook, download `shopee-don-hang-YYYY-MM-DD.xlsx`
  (local date) via Blob + temporary `<a download>`; revoke the object URL afterwards. Then send the
  usual `complete` message with an extra field `xuatExcel: { ok: true, tenFile, soDong }` or
  `{ ok: false, loi }` (message text only; never row data). A failed export still delivers the stats.
- Rows sorted by Ngày giao, newest first (undated last), items of one order kept together.

### 4. Bridge, storage, popup state

- `bridge.js` on `complete`: also saves `lastExport` = the `xuatExcel` object when present.
- `STORAGE_KEYS` gains `lastExport`; Start, Export and Reset clear it.
- Popup:
  - "📥 Xuất Excel" next to "🔄 Bắt Đầu Lại" in the stats header, and as a secondary button under
    "🚀 Bắt Đầu Thống Kê" on the start screen. Same Shopee-tab check, loading/progress UI and
    interrupted-run handling as Start.
  - After an export: a one-line result under the header: `✅ Đã tạo {tenFile} ({soDong} dòng)` or
    `⚠️ Không tạo được file Excel: {loi}`. Wording is "created", not "downloaded": see below.
  - **Download blocking (builder-check finding, decision: accept and say so).** The download is
    started by the page long after the popup click, so it has no user gesture there. Chrome always
    allows the first such download on a page; from the second on the same page load it asks
    "download multiple files", and if the user blocks it the download fails silently (undetectable
    from the script). The content script counts exports on the current page load
    (`window.__shopeeStatsExtSoLanXuat`) and reports it as `lanXuat` in `xuatExcel`; from the second
    export on, the popup adds: `Nếu Chrome hỏi "tải nhiều tệp", chọn Cho phép. Không thấy file?
    Tải lại trang Shopee rồi xuất lại.` Rejected alternatives: a "Tải file" button injected into the
    Shopee page (always works, but adds UI to Shopee's page), `chrome.downloads` (new permission).

### 5. Charts (React + SVG, `src/components/charts/`)

Follow the `dataviz` skill (form, mark specs, hover layer, validator, anti-patterns).

- **"📈 Chi tiêu 12 tháng gần nhất"**, a new section above "Thống Kê Gần Đây": column chart of the
  12 calendar months **ending with the month of the run** (builder-check call: saved stats can be
  weeks old, and "Thống Kê Gần Đây" is also measured from the run, so the chart must agree with it).
  The content script adds `thoiDiemChay` (ms, optional in `Statistics`) to the completion payload;
  stats saved by older versions fall back to the current month. Built from `thongKeTheoNam[y].months[m]`
  (months with no data = 0). One series in `#ee4d2d`, no legend. Tooltip on hover/focus:
  `Tháng m/yyyy · X đ · N đơn`. Direct value label only on the highest month. Month ticks under each
  bar; the year shown under the first bar and under each January.
- **Year rows**: a thin horizontal bar in each "Theo Năm" row, length ∝ that year's spending ÷ the
  largest year's, keeping the rows' current order and numbers.
- **Expanded year**: the same column chart with Jan–Dec of that year above the existing month list
  (the list stays as the exact-numbers view).
- Undated orders are not charted (they have no time); their row stays as is.
- Charts must not change the popup's width; SVGs scale with the container.

### 6. Docs

`PRIVACY_POLICY.md` (export reads product/shop names, variants and order IDs only to build a file
on the user's device when they click "Xuất Excel"; nothing stored or sent; date updated),
`STORE_LISTING.md` and `README.md` feature lists, `CLAUDE.md` (writer file, export flow, `lastExport`,
price-field facts, privacy rule now allows order data **only** in the downloaded file), the
`extension-reviewer` agent and `/release` skill (three files in `content/`).

## Testing

- Content-script tests (`tests/content-scripts.test.mjs`): fixture orders gain the real fields
  (`order_id`, `shop_info`, `name`, `model_name`, `item_price`, `price_before_discount`); new cases
  for the savings formula (quantity > 1, missing/zero list price), export mode (fake `document`,
  `Blob`, `URL` in the MAIN context capture the download; unzip the stored ZIP in the test, verify
  CRCs with `zlib.crc32`, check cells, one-paid-amount-per-order, undated rows), export failure
  still saving stats, and storage never containing names/IDs.
- Writer unit tests (`tests/xlsx-writer.test.mjs`): escaping, invalid-char stripping, date serials
  with a time zone, column letters, ZIP structure.
- Real Excel: open a generated file in Microsoft Excel on the dev machine (no repair prompt,
  Vietnamese intact, dates/numbers formatted, header frozen).
- Popup: build, then the mocked-`chrome` page in a browser; screenshots of the charts with real-ish
  data, hover tooltip, empty months, a single year.
- Final run by the owner on their account: stats + export.

## Left to the builder

Exact column widths, chart dimensions/spacing within the dataviz mark specs, tooltip styling,
internal function names, and test fixture details.
