---
name: debug-shopee-api
description: Diagnose and fix a Shopee stats run that errors or produces wrong numbers because Shopee's order API (get_order_list) returned something unexpected, e.g. "Cannot read properties of undefined", the run stopping early, totals that don't add up, or an error the user pasted from the popup's "Chi tiết lỗi". Use before changing how shopee-stats.js parses or paginates responses.
---

# Debugging Shopee API failures

The extension depends on an undocumented Shopee API that changes without notice. Find out what
the API actually returned before changing the parser: a guessed fix can turn a loud crash into
silently wrong statistics, which is worse.

## 1. Get the evidence

Ask the user for the **"Chi tiết lỗi"** JSON under the error in the popup (also logged by the popup
and in the Shopee tab's console). Fields, from `moTaPhanHoi()` in `shopee-stats.js`:

| Field | Meaning |
|---|---|
| `offset`, `limit`, `soDonDaXuLy` | which page failed and how many orders were processed before it |
| `httpStatus`, `laJSON` | transport level: 0 = network error or the 30s timeout |
| `error`, `error_msg` | Shopee's own error code (can be non-zero inside HTTP 200) |
| `topKeys`, `dataKeys`, `next_offset` | the response's shape |

If you need more than that, have the user run a snippet in the console of a logged-in shopee.vn
tab. **Print only field names, counts and codes, never order contents** (names, addresses, items):

```js
for (const off of [0, 20]) {  // adjust to the failing offset
  const r = await fetch(`/api/v4/order/get_order_list?list_type=3&offset=${off}&limit=20`);
  const j = await r.json();
  console.log(off, r.status, JSON.stringify({ error: j.error, error_msg: j.error_msg,
    topKeys: Object.keys(j), dataKeys: Object.keys(j.data || {}),
    count: j.data?.details_list?.length, next_offset: j.data?.next_offset }));
}
```

Don't use browser automation on the user's logged-in Shopee account without asking first.

## 2. Reproduce it in a test first

Add a case to `tests/content-scripts.test.mjs` that serves the real shape through `makeTab()`:
`pages`, `nextOffsets`, `pastEndBody` (the response past the last page), `bodyAt[offset]` for one
specific response, or `failStatus`. Run `npm test` and confirm it fails with the **same message**
the user saw. If it doesn't, your model of the response is wrong: go back to step 1.

## 3. Decide what the response means

Work out which interpretations fit the evidence and what each fix would show the user. Prefer
behaviour that fails loudly over behaviour that might show partial data as if it were complete.
If two readings fit and they need different fixes, get one more piece of evidence before choosing.

## 4. Fix `shopee-stats.js`, not `src/`

`shopee-stats.js` in the repo root is the code that runs (see CLAUDE.md). Keep the
`chrome.runtime.sendMessage({ type: '…'` form so the build can patch it. Keep diagnostics free of
order contents. Then:

1. `npm test`: the new case and all existing ones pass.
2. Update the "Shopee API" section of `CLAUDE.md` with what you learned.
3. Ask the user to rebuild, reload the extension, reopen the Shopee tab and run it once on their account.

## History

- v2.0.1 crashed after exactly 400 orders: the empty page has no `details_list` key, and the code
  ignored `data.next_offset`. Fixed by paginating with `next_offset` and treating a missing list as empty.
