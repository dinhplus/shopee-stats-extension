// Imports the TypeScript source directly (Node ≥ 22.18 / 23.6 strips types natively).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isLoadingStale, LOADING_STALE_AFTER_MS } from '../src/utils/loading-state.ts';

const now = 1_000_000_000;

test('loading saved by v2.0.1 (no timestamp) is stale', () => {
  assert.equal(isLoadingStale(undefined, now), true);
  assert.equal(isLoadingStale('123', now), true);
});

test('loading updated within the window is live, past it is stale', () => {
  assert.equal(isLoadingStale(now - 1000, now), false);
  assert.equal(isLoadingStale(now - LOADING_STALE_AFTER_MS, now), false);
  assert.equal(isLoadingStale(now - LOADING_STALE_AFTER_MS - 1, now), true);
});
