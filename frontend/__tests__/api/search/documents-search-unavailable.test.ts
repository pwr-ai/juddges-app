/**
 * @jest-environment node
 *
 * AC-1 / AC-5 (#539): the BFF relays the backend's typed SEARCH_UNAVAILABLE 503
 * so the UI can show a friendly message instead of a generic failure.
 */
import { NextRequest } from 'next/server';

jest.mock('@/lib/supabase/server', () => ({
  createClient: jest.fn(async () => ({
    auth: { getSession: async () => ({ data: { session: null } }) },
  })),
}));
jest.mock('@/lib/logger', () => ({
  __esModule: true,
  default: {
    child: jest.fn(() => ({ info: jest.fn(), debug: jest.fn(), error: jest.fn(), warn: jest.fn() })),
  },
}));

global.fetch = jest.fn();

import { GET } from '@/app/api/search/documents/route';

function upstream(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function call(): Promise<Response> {
  return GET(
    new NextRequest('http://localhost:3000/api/search/documents?q=vat'),
  ) as unknown as Promise<Response>;
}

describe('GET /api/search/documents — SEARCH_UNAVAILABLE relay', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.API_BASE_URL = 'http://backend.test';
    process.env.BACKEND_API_KEY = 'test-api-key';
  });

  it('AC-1 relays a typed 503 as {error: SEARCH_UNAVAILABLE, code, message}', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(
      upstream(
        {
          detail: {
            error: 'SearchUnavailableError',
            code: 'SEARCH_UNAVAILABLE',
            message: 'Search is temporarily unavailable.',
            details: { reason: 'untranslatable_filter' },
          },
        },
        503,
      ),
    );

    const res = await call();
    const body = await res.json();

    expect(res.status).toBe(503);
    expect(body.error).toBe('SEARCH_UNAVAILABLE');
    expect(body.code).toBe('SEARCH_UNAVAILABLE');
    expect(body.message).toBe('Search is temporarily unavailable.');
    expect(body.details?.reason).toBe('untranslatable_filter');
  });

  it('AC-1 leaves other 5xx responses flattened as before', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(upstream({ detail: 'Document search failed' }, 502));

    const res = await call();
    const body = await res.json();

    expect(res.status).toBe(502);
    expect(body.error).toBe('Document search failed');
  });
});
