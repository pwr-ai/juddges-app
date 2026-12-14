import {
  parseHistoryFilters,
  isNlFilterRow,
  isAutocompleteRow,
  buildHistoryRerunHref,
  formatHistoryHitCount,
  dedupeHistory,
  describeHistoryFilters,
  CURATED_PAGE_SIZE,
} from '@/lib/search-history/restore';
import { buildMeilisearchFilter, PAGE_SIZE } from '@/hooks/useSearchResults';
import type { BaseFilters } from '@/lib/store/searchStore';
import {
  FILTER_FIELDS,
  FILTER_FIELD_BY_NAME,
} from '@/lib/extractions/base-schema-filter-config';

// Module-to-be-created: lib/search-history/restore.ts. The import error is the
// expected RED until the implementation lands.

const item = (over: Record<string, unknown> = {}) => ({
  query: 'q',
  created_at: '2026-08-13T10:00:00Z',
  ...over,
});

function sampleValue(control: string): BaseFilters[string] | undefined {
  switch (control) {
    case 'enum_multi':
      return { kind: 'enum_multi', values: ['a', 'b'] };
    case 'tag_array':
      return { kind: 'tag_array', values: ['x'] };
    case 'boolean_tri':
      return { kind: 'boolean_tri', value: true };
    case 'numeric_range':
      return { kind: 'numeric_range', range: { min: 1, max: 5 } };
    case 'date_range':
      return { kind: 'date_range', range: { min: 1600000000, max: 1700000000 } };
    default:
      return undefined; // substring: buildMeilisearchFilter emits no clause
  }
}

const firstOfControl = (c: string) => FILTER_FIELDS.find((f) => f.control === c)!.field;

describe('parseHistoryFilters', () => {
  // AC-2
  it('AC-2: null/empty -> empty result', () => {
    const empty = { languages: [], baseFilters: {}, unparsed: [] };
    expect(parseHistoryFilters(null)).toEqual(empty);
    expect(parseHistoryFilters(undefined)).toEqual(empty);
    expect(parseHistoryFilters('')).toEqual(empty);
  });

  // AC-2
  it('AC-2: round-trips jurisdictions (PL, PL+UK, none)', () => {
    expect(parseHistoryFilters(buildMeilisearchFilter({}, ['pl'])).languages).toEqual(['pl']);
    expect([...parseHistoryFilters(buildMeilisearchFilter({}, ['pl', 'uk'])).languages].sort()).toEqual(['pl', 'uk']);
    expect(parseHistoryFilters(buildMeilisearchFilter({}, [])).languages).toEqual([]);
  });

  // AC-2
  it.each([
    ['enum_multi'],
    ['tag_array'],
    ['boolean_tri'],
    ['numeric_range'],
    ['date_range'],
  ])('AC-2: round-trips %s', (control) => {
    const field = firstOfControl(control);
    const bf: BaseFilters = { [field]: sampleValue(control) };
    const parsed = parseHistoryFilters(buildMeilisearchFilter(bf, ['pl']));
    expect(parsed.baseFilters).toEqual(bf);
    expect(parsed.languages).toEqual(['pl']);
    expect(parsed.unparsed).toEqual([]);
  });

  // AC-2
  it('AC-2: round-trips numeric min-only and max-only', () => {
    const field = firstOfControl('numeric_range');
    for (const range of [{ min: 3 }, { max: 9 }]) {
      const bf: BaseFilters = { [field]: { kind: 'numeric_range', range } };
      expect(parseHistoryFilters(buildMeilisearchFilter(bf, [])).baseFilters).toEqual(bf);
    }
  });

  // AC-2
  it('AC-2: round-trips every FILTER_FIELDS entry', () => {
    for (const cfg of FILTER_FIELDS) {
      const v = sampleValue(cfg.control);
      if (!v) continue;
      const bf: BaseFilters = { [cfg.field]: v };
      const parsed = parseHistoryFilters(buildMeilisearchFilter(bf, ['uk']));
      expect({ field: cfg.field, bf: parsed.baseFilters }).toEqual({ field: cfg.field, bf });
      expect(parsed.unparsed).toEqual([]);
    }
  });

  // AC-2
  it('AC-2: tag values containing ")", " AND " and quotes do not split clauses', () => {
    const field = firstOfControl('tag_array');
    const bf: BaseFilters = {
      [field]: { kind: 'tag_array', values: ['Smith (Ltd) AND Co', 'say "hi"', 'a)b'] },
    };
    const parsed = parseHistoryFilters(buildMeilisearchFilter(bf, ['pl']));
    expect(parsed.baseFilters).toEqual(bf);
    expect(parsed.unparsed).toEqual([]);
  });

  // AC-2
  it('AC-2: truncated (500 char) filter keeps complete clauses, fragment -> unparsed', () => {
    const tag = firstOfControl('tag_array');
    const num = firstOfControl('numeric_range');
    const bf: BaseFilters = {
      [num]: { kind: 'numeric_range', range: { min: 1, max: 2 } },
      [tag]: { kind: 'tag_array', values: Array.from({ length: 60 }, (_, i) => `value-${i}`) },
    };
    const full = buildMeilisearchFilter(bf, ['pl'])!;
    expect(full.length).toBeGreaterThan(500);
    const cut = full.slice(0, 500);
    let parsed!: ReturnType<typeof parseHistoryFilters>;
    expect(() => {
      parsed = parseHistoryFilters(cut);
    }).not.toThrow();
    expect(parsed.languages).toEqual(['pl']);
    expect(parsed.baseFilters[num]).toEqual(bf[num]);
    expect(parsed.baseFilters[tag]).toBeUndefined();
    expect(parsed.unparsed.length).toBeGreaterThan(0);
  });

  // AC-2
  it('AC-2: garbage, NL JSON and unknown base_ field go to unparsed without throwing', () => {
    expect(parseHistoryFilters('%%% nonsense').unparsed.length).toBeGreaterThan(0);
    const nl = parseHistoryFilters('{"base_x": 1}');
    expect(nl.baseFilters).toEqual({});
    expect(nl.unparsed.length).toBeGreaterThan(0);
    const unk = parseHistoryFilters('(base_foo_bar = true)');
    expect(unk.baseFilters).toEqual({});
    expect(unk.unparsed).toHaveLength(1);
  });
});

describe('row classification', () => {
  // AC-1
  it('AC-1: isAutocompleteRow true when topic_hits_count is a number (incl. 0)', () => {
    expect(isAutocompleteRow(item({ topic_hits_count: 0 }))).toBe(true);
    expect(isAutocompleteRow(item({ topic_hits_count: 3 }))).toBe(true);
    expect(isAutocompleteRow(item({ topic_hits_count: null }))).toBe(false);
    expect(isAutocompleteRow(item())).toBe(false);
  });

  // AC-1
  it('AC-1: isNlFilterRow true for JSON filters only', () => {
    expect(isNlFilterRow(item({ filters: '{"base_x": 1}' }))).toBe(true);
    expect(isNlFilterRow(item({ filters: '  {"a":1}' }))).toBe(true);
    expect(isNlFilterRow(item({ filters: '(jurisdiction = "PL")' }))).toBe(false);
    expect(isNlFilterRow(item({ filters: null }))).toBe(false);
  });
});

describe('formatHistoryHitCount', () => {
  // AC-1
  it('AC-1: honest labels for page-capped counts', () => {
    expect(formatHistoryHitCount(10)).toBe('10+ results');
    expect(formatHistoryHitCount(3)).toBe('3 results');
    expect(formatHistoryHitCount(1)).toBe('1 result');
    expect(formatHistoryHitCount(0)).toBe('0 results');
    expect(formatHistoryHitCount(null)).toBeNull();
    expect(formatHistoryHitCount(undefined)).toBeNull();
  });

  // AC-1
  it('AC-1: CURATED_PAGE_SIZE matches the search hook PAGE_SIZE', () => {
    expect(CURATED_PAGE_SIZE).toBe(PAGE_SIZE);
  });
});

describe('buildHistoryRerunHref', () => {
  // AC-2
  it('AC-2: emits engine, q, lang and extracted (decoded == parsed)', () => {
    const field = firstOfControl('boolean_tri');
    const bf: BaseFilters = { [field]: { kind: 'boolean_tri', value: false } };
    const href = buildHistoryRerunHref(
      item({ query: 'vat ruling', filters: buildMeilisearchFilter(bf, ['pl']) }) as never
    );
    expect(href.startsWith('/search?')).toBe(true);
    const sp = new URLSearchParams(href.split('?')[1]);
    expect(sp.get('engine')).toBe('curated');
    expect(sp.get('q')).toBe('vat ruling');
    expect(sp.get('lang')).toBe('pl');
    expect(JSON.parse(sp.get('extracted')!)).toEqual(bf);
    expect(href).toContain('vat%20ruling');
  });

  // AC-2
  it('AC-2: row without filters still emits lang=pl,uk and extracted={}', () => {
    const href = buildHistoryRerunHref(item({ filters: null }) as never);
    const sp = new URLSearchParams(href.split('?')[1]);
    expect(sp.get('lang')).toBe('pl,uk');
    expect(sp.get('extracted')).toBe('{}');
  });
});

describe('dedupeHistory', () => {
  // AC-1
  it('AC-1: keeps first of case/whitespace-equal query+filters, order preserved', () => {
    const out = dedupeHistory([
      item({ query: 'Tax', created_at: '3' }),
      item({ query: ' tax ', created_at: '2' }),
      item({ query: 'other', created_at: '1' }),
    ] as never);
    expect(out.map((i) => i.created_at)).toEqual(['3', '1']);
  });

  // AC-1
  it('AC-1: same query with different filters kept', () => {
    const out = dedupeHistory([
      item({ query: 'tax', filters: '(jurisdiction = "PL")' }),
      item({ query: 'tax', filters: '(jurisdiction = "UK")' }),
    ] as never);
    expect(out).toHaveLength(2);
  });

  // AC-1
  it('AC-1: caps at 50 by default', () => {
    const many = Array.from({ length: 80 }, (_, i) => item({ query: `q${i}` }));
    expect(dedupeHistory(many as never)).toHaveLength(50);
  });
});

describe('describeHistoryFilters', () => {
  // AC-1
  it('AC-1: chips for jurisdiction, field label and unparsed count', () => {
    const field = firstOfControl('boolean_tri');
    const parsed = parseHistoryFilters(
      `${buildMeilisearchFilter({ [field]: { kind: 'boolean_tri', value: true } }, ['pl'])} AND (garbage`
    );
    const chips = describeHistoryFilters(parsed);
    expect(chips).toContain('Jurisdiction: PL');
    expect(chips).toContain(FILTER_FIELD_BY_NAME[field].label);
    expect(chips).toContain('+1 other');
  });
});
