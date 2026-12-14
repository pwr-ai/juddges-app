/**
 * AC-1 / AC-5 (#539): searchDocumentsMeili surfaces a typed SearchUnavailableError
 * and passes search_mode through.
 */
import * as searchApi from '@/lib/api/search';

function respond(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('searchDocumentsMeili — degraded search', () => {
  beforeEach(() => {
    global.fetch = jest.fn();
  });

  it('AC-5 throws SearchUnavailableError carrying the reason on SEARCH_UNAVAILABLE', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(
      respond(
        { error: 'SEARCH_UNAVAILABLE', code: 'SEARCH_UNAVAILABLE', details: { reason: 'untranslatable_filter' } },
        503,
      ),
    );

    const err = await searchApi.searchDocumentsMeili({ query: 'vat' }).catch((e) => e);

    expect((searchApi as Record<string, unknown>).SearchUnavailableError).toBeDefined();
    expect(err.name).toBe('SearchUnavailableError');
    expect(err.reason).toBe('untranslatable_filter');
  });

  it('AC-5 keeps a plain Error for other failures', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(respond({ error: 'boom' }, 502));

    const err = await searchApi.searchDocumentsMeili({ query: 'vat' }).catch((e) => e);

    expect(err).toBeInstanceOf(Error);
    expect(err.name).not.toBe('SearchUnavailableError');
  });

  it('AC-1 passes search_mode db_fallback through to the result', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(
      respond({ documents: [], search_mode: 'db_fallback' }, 200),
    );

    const result = await searchApi.searchDocumentsMeili({ query: 'vat' });

    expect((result as { search_mode?: string }).search_mode).toBe('db_fallback');
  });
});
