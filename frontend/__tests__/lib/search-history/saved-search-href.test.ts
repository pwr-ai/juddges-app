/**
 * Characterization of the saved-search replay URL. The logic moved verbatim
 * from the removed /saved-searches page (executeSearch) into
 * buildSavedSearchHref; these expectations were the URLs that page pushed, so
 * a behaviour change on the pinned-search links of /history fails here.
 */
import {
  buildHistoryRerunHref,
  buildSavedSearchHref,
  historyLanguages,
  parseHistoryFilters,
  savedSearchKey,
  savedSearchKeyOf,
} from '@/lib/search-history/restore';
import type { SavedSearch } from '@/types/saved-search';

const saved = (over: Partial<SavedSearch> = {}): SavedSearch => ({
  id: 's1',
  user_id: 'u1',
  name: 'Pinned one',
  description: null,
  folder: null,
  query: 'tax appeal',
  search_config: {},
  languages: ['pl'],
  search_mode: 'thinking',
  is_shared: false,
  shared_with: [],
  last_used_at: null,
  use_count: 0,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  ...over,
});

const params = (href: string) => {
  expect(href.startsWith('/search?')).toBe(true);
  return new URLSearchParams(href.split('?')[1]);
};

describe('buildSavedSearchHref', () => {
  it('replays a history pin on the curated engine with its extracted filters', () => {
    const baseFilters = { some_field: { kind: 'boolean_tri' as const, value: true } };
    const href = buildSavedSearchHref(saved({ search_config: { baseFilters } }));
    expect(href).toBe(
      '/search?engine=curated&q=tax+appeal&mode=thinking&lang=pl&extracted=' +
        encodeURIComponent(JSON.stringify(baseFilters)).replace(/%20/g, '+'),
    );
    expect(JSON.parse(params(href).get('extracted')!)).toEqual(baseFilters);
  });

  it('omits extracted when there are no base filters', () => {
    const sp = params(buildSavedSearchHref(saved({ search_config: { baseFilters: {} } })));
    expect(sp.has('extracted')).toBe(false);
  });

  it('keeps the legacy SaveSearchDialog filters as URL params, in the old order', () => {
    const href = buildSavedSearchHref(
      saved({
        query: 'umowa',
        languages: ['pl', 'uk'],
        search_mode: 'rabbit',
        search_config: {
          filters: {
            keywords: ['a', 'b'],
            legalConcepts: ['c'],
            issuingBodies: ['d'],
            dateFrom: '2020-01-01',
            dateTo: '2021-01-01',
            jurisdictions: ['PL'],
            courtLevels: ['appeal'],
            legalDomains: ['tax'],
            customMetadata: { x: ['y'] },
          },
        },
      }),
    );
    expect(href).toBe(
      '/search?engine=curated&q=umowa&mode=rabbit&lang=pl%2Cuk&keywords=a%2Cb&legalConcepts=c' +
        '&issuingBodies=d&dateFrom=2020-01-01&dateTo=2021-01-01&jurisdictions=PL' +
        '&courtLevels=appeal&legalDomains=tax',
    );
  });

  it('tolerates a row with no languages or config', () => {
    const sp = params(
      buildSavedSearchHref(saved({ languages: undefined as unknown as string[], search_config: undefined as never })),
    );
    expect(sp.get('engine')).toBe('curated');
    expect(sp.has('lang')).toBe(false);
  });

  it('a pin made from a history row replays to the same /search state as the row', () => {
    const row = { query: 'tax appeal', filters: '(jurisdiction = "PL")', created_at: '2026-08-13T10:00:00Z' };
    const parsed = parseHistoryFilters(row.filters);
    const fromPin = params(
      buildSavedSearchHref(
        saved({ languages: historyLanguages(parsed), search_config: { baseFilters: parsed.baseFilters } }),
      ),
    );
    const fromRow = params(buildHistoryRerunHref(row));
    for (const key of ['engine', 'q', 'lang']) expect(fromPin.get(key)).toBe(fromRow.get(key));
  });
});

describe('savedSearchKeyOf', () => {
  it('matches the key of the history row it was pinned from', () => {
    const parsed = parseHistoryFilters('(jurisdiction = "PL")');
    expect(savedSearchKeyOf(saved())).toBe(
      savedSearchKey('tax appeal', historyLanguages(parsed), parsed.baseFilters),
    );
  });
});
