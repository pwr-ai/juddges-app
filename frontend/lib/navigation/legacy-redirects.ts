/**
 * Permanent redirects for routes folded into other pages (prune plan,
 * Batch B, items B7 and B9). `next.config.ts` serves them from `redirects()`, which
 * runs before middleware, so the auth gate applies to the destination, not
 * to the retired URL.
 *
 * Next passes the request's query string through to the destination and
 * merges it with the destination's own query, so `/statistics?foo=1` lands
 * on `/search/extractions?view=stats&foo=1`.
 *
 * Keep this file free of path aliases: `next.config.ts` imports it before
 * the TypeScript path mapping is in effect.
 */
export interface LegacyRedirect {
  source: string;
  destination: string;
  permanent: true;
}

export const LEGACY_REDIRECTS: readonly LegacyRedirect[] = [
  {
    // The corpus-wide statistics page; its successor is the statistics view
    // of the extracted-data search, which charts the same corpus by field.
    source: '/statistics',
    destination: '/search/extractions?view=stats',
    permanent: true,
  },
  {
    // The static UK vs PL comparison now lives as a section of /use-cases.
    source: '/dataset-comparison',
    destination: '/use-cases#dataset-comparison',
    permanent: true,
  },
  {
    // Saved searches are pinned on /history now (prune plan B9, #228); the
    // saved_searches table and /api/saved-searches stay as its backing store.
    source: '/saved-searches',
    destination: '/history',
    permanent: true,
  },
];
