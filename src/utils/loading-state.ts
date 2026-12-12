/**
 * Keys in chrome.storage.local shared by the popup and the bridge content script.
 * The bridge writes run progress/results here so they survive the popup closing.
 */
export const STORAGE_KEYS = [
  'shopeeStats',
  'isLoading',
  'loadingProgress',
  'loadingUpdatedAt',
  'lastError',
  'lastErrorDetails',
  'lastExport',
] as const;

/**
 * A run reports progress after every page (each request times out after 30s), so no
 * update for this long means the run died: the Shopee tab was closed or reloaded.
 */
export const LOADING_STALE_AFTER_MS = 60_000;

/**
 * Whether a saved "loading" state is left over from a run that is no longer alive.
 * A missing timestamp is stale too: versions ≤ 2.0.1 saved `isLoading` without one.
 */
export function isLoadingStale(loadingUpdatedAt: unknown, now: number): boolean {
  return typeof loadingUpdatedAt !== 'number' || now - loadingUpdatedAt > LOADING_STALE_AFTER_MS;
}
