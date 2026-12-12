// Runs the BUILT content scripts (dist/content/bridge.js + content.js) against a fake Shopee page.
// `npm test` builds first. The two scripts run in separate node:vm contexts, like Chrome's
// ISOLATED and MAIN worlds, linked by a fake window.postMessage; Shopee's API is a fake XHR.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';

const DIST = new URL('../dist/content/', import.meta.url);
const bridgeSrc = fs.readFileSync(new URL('bridge.js', DIST), 'utf8');
const contentSrc = fs.readFileSync(new URL('content.js', DIST), 'utf8');

const PRICE = 100000; // Shopee API prices are × 100000
const DAY = 86400;
const nowSec = Math.floor(Date.now() / 1000);

/**
 * One order, shaped like Shopee's get_order_list. Each item is [unitPrice, amount, listPrice?, name?, model?]:
 * item_price = order_price = unit price; price_before_discount only when listPrice is given.
 * `ctime` null + shippingShape lets you model orders with no timestamp.
 */
function order(finalTotal, items, ctime, shippingShape = 'full', { orderId, shopName } = {}) {
  const toItem = ([price, amount, listPrice, name, model]) => {
    const it = { item_price: price * PRICE, order_price: price * PRICE, amount };
    if (listPrice !== undefined) it.price_before_discount = listPrice * PRICE;
    if (name !== undefined) it.name = name;
    if (model !== undefined) it.model_name = model;
    return it;
  };
  const card = { product_info: { item_groups: [{ items: items.map(toItem) }] } };
  if (shopName !== undefined) card.shop_info = { shop_name: shopName };
  const o = { info_card: { final_total: finalTotal * PRICE, order_list_cards: [card] } };
  if (orderId !== undefined) o.info_card.order_id = orderId;
  if (shippingShape === 'full') o.shipping = { tracking_info: { ctime } };
  else if (shippingShape === 'no-tracking') o.shipping = {};
  return o; // 'none' => no shipping key at all
}

/** 25 orders over 2 pages: 22 dated (some > 1 year old), 3 without a timestamp. */
function defaultPages() {
  const orders = [];
  for (let i = 0; i < 22; i++) orders.push(order(100 + i, [[120 + i, 1]], nowSec - i * 20 * DAY));
  orders.push(order(500, [[600, 2]], null, 'none'));
  orders.push(order(300, [[350, 1]], null, 'no-tracking'));
  orders.push(order(200, [[250, 3]], null, 'full'));
  return [orders.slice(0, 20), orders.slice(20)];
}

/**
 * A fake tab. Options model Shopee's API:
 *  - pages: array of order arrays, served at offset = index * 20
 *  - nextOffsets: data.next_offset per page (omit to model an API without the field)
 *  - pastEndBody: response for offsets past the last page
 *  - bodyAt: { [offset]: response } overrides
 *  - rawBodyAt: { [offset]: string } raw (possibly non-JSON) response text
 *  - failStatus: every request fails with this HTTP status
 */
function makeTab({ pages = defaultPages(), nextOffsets = null, pastEndBody = null, bodyAt = null, rawBodyAt = null, failStatus = null } = {}) {
  const bus = []; // window 'message' listeners across both worlds
  const storage = {};
  const requests = [];

  const makeWorld = (name) => {
    const g = { console: { log() {}, warn() {}, error() {} }, setTimeout, clearTimeout, Promise };
    g.window = g;
    // Inside a vm context `window` is the context's global proxy, not `g`: scripts compare
    // event.source against that proxy, so it is what we must pass as the source.
    let self;
    g.addEventListener = (type, fn) => { if (type === 'message') bus.push({ fn, name, source: () => self }); };
    g.postMessage = (data) => {
      const copy = structuredClone(data);
      setImmediate(() => { for (const l of [...bus]) l.fn({ source: l.source(), data: copy }); });
    };
    vm.createContext(g);
    self = vm.runInContext('window', g);
    return g;
  };

  const isolated = makeWorld('ISOLATED');
  isolated.chrome = {
    runtime: { id: 'test-extension' },
    storage: {
      local: {
        set(obj) { for (const [k, v] of Object.entries(obj)) storage[k] = structuredClone(v); return Promise.resolve(); },
      },
    },
  };

  const main = makeWorld('MAIN');
  main.XMLHttpRequest = class {
    open(_method, url) { this.url = url; requests.push(url); }
    send() {
      setImmediate(() => {
        this.readyState = 4;
        this.status = failStatus ?? 200;
        if (failStatus) { this.responseText = ''; this.onreadystatechange.call(this); return; }
        const offset = Number(new URL(this.url).searchParams.get('offset'));
        const i = offset / 20;
        const pageBody = () => ({
          error: 0, error_msg: '',
          data: { details_list: pages[i], ...(nextOffsets ? { next_offset: nextOffsets[i] } : {}) },
        });
        if (rawBodyAt?.[offset] !== undefined) { this.responseText = rawBodyAt[offset]; this.onreadystatechange.call(this); return; }
        const body = bodyAt?.[offset] ?? (pages[i] ? pageBody() : (pastEndBody ?? { data: { details_list: [] } }));
        this.responseText = JSON.stringify(body);
        this.onreadystatechange.call(this);
      });
    }
  };

  return {
    storage,
    requests,
    bus,
    injectBridge: () => vm.runInContext(bridgeSrc, isolated),
    injectContent: () => vm.runInContext(contentSrc, main),
    /** Resolves once the run has saved a result or an error. */
    async finished(timeoutMs = 2000) {
      const start = Date.now();
      while (!('shopeeStats' in storage) && !('lastError' in storage)) {
        if (Date.now() - start > timeoutMs) throw new Error('run did not finish; storage=' + JSON.stringify(storage));
        await new Promise((r) => setTimeout(r, 5));
      }
    },
  };
}

test('build patched every chrome.runtime call out of the MAIN-world script', () => {
  assert.equal(contentSrc.match(/chrome\.runtime/g), null);
  for (const type of ['SHOPEE_STATS_PROGRESS', 'SHOPEE_STATS_COMPLETE', 'SHOPEE_STATS_ERROR']) {
    assert.ok(contentSrc.includes(`type: '${type}'`), `missing ${type}`);
  }
});

test('results are saved to storage even though the popup is closed', async () => {
  const tab = makeTab();
  tab.storage.isLoading = true; // what the popup writes before injecting
  tab.injectBridge(); tab.injectContent();
  await tab.finished();
  assert.equal(tab.storage.isLoading, false);
  assert.equal(tab.storage.shopeeStats.tongDonHang, 25);
});

test('injecting the bridge twice registers one listener', () => {
  const tab = makeTab();
  tab.injectBridge(); tab.injectBridge();
  assert.equal(tab.bus.filter((l) => l.name === 'ISOLATED').length, 1);
});

test('injecting the content script during a run does not start a second fetch chain', async () => {
  const tab = makeTab();
  tab.injectBridge(); tab.injectContent(); tab.injectContent();
  await tab.finished();
  assert.equal(tab.requests.length, 2);
});

test('per-year totals plus the no-timestamp group add up to the overall totals', async () => {
  const tab = makeTab();
  tab.injectBridge(); tab.injectContent();
  await tab.finished();
  const s = tab.storage.shopeeStats;
  const years = Object.values(s.thongKeTheoNam);
  const sum = (k) => years.reduce((a, y) => a + y.total[k], 0) + s.khongRoThoiGian[k];
  assert.equal(s.khongRoThoiGian.donHang, 3);
  assert.equal(sum('donHang'), s.tongDonHang);
  assert.equal(sum('sanPham'), s.tongSanPhamDaMua);
  assert.ok(Math.abs(sum('tongTien') - s.tongtienhang) < 1e-6);
});

test('a later run on the same tab works after one completed', async () => {
  const tab = makeTab();
  tab.injectBridge(); tab.injectContent();
  await tab.finished();
  delete tab.storage.shopeeStats;
  tab.injectContent();
  await tab.finished();
  assert.equal(tab.requests.length, 4);
});

test('an HTTP error is saved with diagnostics and the run can be retried', async () => {
  const tab = makeTab({ failStatus: 403 });
  tab.storage.isLoading = true;
  tab.injectBridge(); tab.injectContent();
  await tab.finished();
  assert.equal(tab.storage.isLoading, false);
  assert.match(tab.storage.lastError, /Không thể lấy dữ liệu/);
  assert.equal(tab.storage.lastErrorDetails.httpStatus, 403);
  assert.equal(tab.storage.lastErrorDetails.offset, 0);
  delete tab.storage.lastError;
  tab.injectContent();
  await tab.finished();
  assert.equal(tab.requests.length, 2);
});

// Real response seen at offset 400 for an account with exactly 400 completed orders (v2.0.1 crashed here).
test('a page past the end with no details_list ends the run cleanly', async () => {
  const forty = Array.from({ length: 40 }, (_, i) => order(100, [[110, 1]], nowSec - i * DAY));
  const tab = makeTab({
    pages: [forty.slice(0, 20), forty.slice(20)],
    nextOffsets: [20, 40],
    pastEndBody: { error: 0, error_msg: '', data: { next_offset: -1, translation_status: 0 } },
  });
  tab.injectBridge(); tab.injectContent();
  await tab.finished();
  assert.equal(tab.storage.lastError, undefined);
  assert.equal(tab.storage.shopeeStats.tongDonHang, 40);
});

test('pagination follows data.next_offset past a short page', async () => {
  const mk = (n, base) => Array.from({ length: n }, (_, i) => order(50, [[60, 1]], nowSec - (base + i) * DAY));
  const tab = makeTab({ pages: [mk(20, 0), mk(15, 20), mk(10, 40)], nextOffsets: [20, 40, -1] });
  tab.injectBridge(); tab.injectContent();
  await tab.finished();
  assert.equal(tab.storage.shopeeStats.tongDonHang, 45);
  assert.equal(tab.requests.length, 3);
});

test('an API error inside HTTP 200 is reported, not shown as empty stats', async () => {
  const tab = makeTab({ bodyAt: { 0: { error: 19, error_msg: 'not login', data: null } } });
  tab.injectBridge(); tab.injectContent();
  await tab.finished();
  assert.equal(tab.storage.shopeeStats, undefined);
  assert.match(tab.storage.lastError, /19: not login/);
  assert.equal(tab.storage.lastErrorDetails.error, 19);
});

// V8's JSON.parse error message quotes the text around the bad token; that text is order data.
test('an unparseable response does not leak response text into storage', async () => {
  const tab = makeTab({ rawBodyAt: { 0: '{"data":{"details_list":[{"name":"Ao khoac SECRET_ITEM","x": @ }]}}' } });
  tab.injectBridge(); tab.injectContent();
  await tab.finished();
  assert.ok(tab.storage.lastError, 'error is reported');
  assert.doesNotMatch(JSON.stringify(tab.storage), /SECRET|khoac|TEM/);
  assert.equal(tab.storage.lastErrorDetails.laJSON, false);
});

test('savings use list price × quantity minus amount paid', async () => {
  const tab = makeTab({ pages: [[order(250, [[100, 2, 150]], nowSec)]] });
  tab.injectBridge(); tab.injectContent();
  await tab.finished();
  assert.equal(tab.storage.shopeeStats.tongtienhangchuagiam, 300);
  assert.equal(tab.storage.shopeeStats.tongTienTietKiem, 50);
});

test('missing or zero list price falls back to the unit price', async () => {
  const tab = makeTab({ pages: [[order(340, [[100, 1], [80, 3, 0]], nowSec)]] });
  tab.injectBridge(); tab.injectContent();
  await tab.finished();
  assert.equal(tab.storage.shopeeStats.tongtienhangchuagiam, 340);
  assert.equal(tab.storage.shopeeStats.tongTienTietKiem, 0);
});

test('completion records the run time', async () => {
  const tab = makeTab();
  tab.injectBridge(); tab.injectContent();
  await tab.finished();
  const t = tab.storage.shopeeStats.thoiDiemChay;
  assert.equal(typeof t, 'number');
  assert.ok(Math.abs(Date.now() - t) < 5000);
});
