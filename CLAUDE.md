# Shopee Thống Kê Chi Tiêu — Chrome extension

Manifest V3 extension, published on the Chrome Web Store, that reads the logged-in user's
completed Shopee.vn orders and shows spending statistics in a popup. Popup: React 19 +
TypeScript + Vite. Content scripts: plain JavaScript. All user-facing text is Vietnamese.

## Commands

- `npm test`: builds, then runs `tests/*.test.mjs` (needs Node ≥ 22.18 / 23.6, which imports `.ts` directly)
- `npm run build`: `tsc` + `vite build` → `dist/`, which is the folder Chrome loads
- `npm run type-check`
- `./package-extension.sh`: build + `shopee-stats-extension.zip` for the Web Store (see `/release`)

Manual check in Chrome: `chrome://extensions` → reload the extension → **close and reopen** the
Shopee tab (an old tab keeps the previously injected scripts and their state) → run from the popup.

## What actually runs

| Source | Built to | Runs in | Role |
|---|---|---|---|
| `src/pages/popup/`, `src/components/Popup.tsx` | `dist/assets/` | extension page | UI; injects both scripts; renders only from `chrome.storage.local` |
| `public/content/bridge.js` | `dist/content/bridge.js` | ISOLATED world | relays page messages into `chrome.storage.local` |
| `public/content/xlsx-writer.js` | `dist/content/xlsx-writer.js` | MAIN world | dependency-free `.xlsx` builder (`window.__shopeeStatsXlsx.taoXlsx`), injected before content.js |
| `shopee-stats.js` (repo root) | `dist/content/content.js` | MAIN world | fetches orders with the page's cookies, computes stats, `window.postMessage`; in export mode also builds and downloads the Excel file |

Flow: popup writes `isLoading` → injects bridge (ISOLATED) then content (MAIN) → content pages
through the API, posting `SHOPEE_STATS_PROGRESS` / `_COMPLETE` / `_ERROR` → bridge saves them to
storage → popup re-renders on `storage.onChanged`. The popup never receives results directly: it
closes whenever the user clicks away, so the bridge, which lives as long as the tab, owns the writing.

**Build-time patching** (`closeBundle` in `vite.config.ts`): `shopee-stats.js` is copied with regex
replacements `chrome.runtime.sendMessage({` → `window.postMessage({` and
`type: 'progress' | 'complete' | 'error'` → `type: 'SHOPEE_STATS_…'`. In `shopee-stats.js`, write
messages in exactly that form (single quotes, `sendMessage({` on one line). Anything else is not
patched and throws in the MAIN world, where `chrome.runtime` does not exist. A test checks `dist/`.

**Never built (leftovers from the v2 refactor):** `src/content/*.ts`,
`src/services/shopee-stats.service.ts`, `src/utils/console-reporter.ts`. They are type-checked but
not shipped: editing them changes nothing at runtime. Don't confuse `src/content/bridge.ts` with
`public/content/bridge.js`.

Both scripts guard against being injected twice into the same tab (`window.__shopeeStatsBridgeLoaded`,
`window.__shopeeStatsExtRunning`); the run guard is released on every terminal path.

## Storage protocol

**Excel export:** the popup sets `window.__shopeeStatsExtOptions = { xuatExcel: true }` in the MAIN world,
then injects `xlsx-writer.js` + `content.js`. The run collects one row per product in memory, builds the
file at the end and downloads it from the Shopee page (Blob + `<a download>`, no `downloads`
permission). Only `{ ok, tenFile, soDong, lanXuat }` (or `{ ok: false, loi }`) travels on, as the
`complete` message's sibling field `xuatExcel` → `lastExport` in storage. From the second export on
the same page load Chrome may ask "download multiple files"; a block is undetectable, so the popup says
"Đã tạo" (created) and shows a hint when `lanXuat ≥ 2`.

Keys are `STORAGE_KEYS` in `src/utils/loading-state.ts`. `bridge.js` writes the same keys but is plain
JS, so keep the two in sync by hand. A `loading` state with no `loadingUpdatedAt` update for 60s is
treated as interrupted (tab closed or reloaded); each request times out after 30s, so a live run
always updates sooner. Stats saved by older versions lack newer fields (e.g. `khongRoThoiGian`):
keep new `Statistics` fields optional in `src/types/shopee.ts`.

## Shopee API (`/api/v4/order/get_order_list?list_type=3`): known behaviour

- Prices are × 100000. `item_price` (= `order_price`) is the **unit** price; `price_before_discount`
  is the unit list price and is sometimes missing or 0 (fall back to the unit price). `final_total`
  (= `subtotal`) is the amount actually paid, after vouchers; shipping can't be separated out.
  (Counts-only checks on a real account, 2026-12-12; see the design spec.)
- Items: `order_list_cards[].product_info.item_groups[].items[]`. `parcel_cards[]` repeat the same
  items split by parcel: ignore them.
- Paginate with `data.next_offset` (-1 = end). An empty page has **no** `details_list` key at all.
- API errors can arrive as HTTP 200 with `error != 0`: report them, never treat them as "0 orders".
- Order time is `shipping.tracking_info.ctime`, which can be missing; those orders count in the
  totals and in the `khongRoThoiGian` group, not in any month/year.
- "Tiết kiệm" = Σ(list price × quantity) − Σ `final_total`: what the user paid less than list price
  (product discounts + vouchers, net of any shipping paid).

When a run fails or the numbers look wrong, use the `debug-shopee-api` skill.

## Rules

- **Privacy:** logs, error diagnostics and storage must never contain order contents (product/shop
  names, variants, order IDs). The single exception is the Excel file the user explicitly exports. Offsets,
  counts, status codes and field names only. Careful: a `JSON.parse` error message quotes the
  response text, so never pass it on. No network requests except to shopee.vn; no analytics.
- **Chrome Web Store policy:** no obfuscation (minification is fine), no remote code. Changing
  `permissions` / `host_permissions` means updating `PRIVACY_POLICY.md`.
- Version lives in `public/manifest.json`, `package.json` and `package-lock.json`; bump all three
  together (`/release`).
- Naming: Vietnamese for domain values (`tongDonHang`, `thongKeTheoNam`, `khongRoThoiGian`, …),
  English for types and technical names. Path alias `@/` → `src/`.
- After changing anything that touches `shopee-stats.js`, `public/content/`, `vite.config.ts` or the
  manifest, run the `extension-reviewer` agent.

## Testing

`tests/content-scripts.test.mjs` runs the **built** `dist/content/*.js` in two `node:vm` contexts
(MAIN + ISOLATED) with a fake XHR and a fake `chrome.storage`. To reproduce an API problem, add a
case with `makeTab({ pages, nextOffsets, pastEndBody, bodyAt, failStatus })`. Gotcha: inside a vm
context, `window` is the context's global proxy, and `event.source` must be that object.
The popup has no automated tests. Check it in Chrome, or serve `dist/` with a page that defines a
mock `chrome` object before loading the popup bundle.
