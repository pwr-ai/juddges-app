/**
 * @jest-environment node
 *
 * AC-2 (#539): the chat BFF preserves the backend's LLM rate-limit / quota
 * error codes instead of flattening them into INTERNAL_ERROR.
 */
import { NextRequest } from 'next/server';

jest.mock('@/lib/supabase/server', () => ({
  createClient: jest.fn(async () => ({
    auth: { getUser: jest.fn().mockResolvedValue({ data: { user: { id: 'u1' } }, error: null }) },
  })),
}));
jest.mock('@/lib/logger', () => ({
  __esModule: true,
  default: {
    child: jest.fn(() => ({ info: jest.fn(), debug: jest.fn(), error: jest.fn(), warn: jest.fn() })),
  },
}));

process.env.BACKEND_API_KEY = 'test-api-key';
global.fetch = jest.fn();

import { POST } from '@/app/api/chat/route';

function backendError(status: number, detail: Record<string, unknown>): void {
  (global.fetch as jest.Mock).mockResolvedValue(
    new Response(JSON.stringify({ detail }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
}

async function call() {
  const res = (await POST(
    new NextRequest('http://localhost:3000/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ question: 'What is VAT?' }),
    }),
  )) as unknown as Response;
  const body = (await res.json()) as { code?: string };
  return { status: res.status, code: body.code };
}

describe('POST /api/chat — OpenAI error relay', () => {
  beforeEach(() => jest.clearAllMocks());

  it('AC-2 maps a backend LLM_QUOTA_EXCEEDED 503 to that code, not INTERNAL_ERROR', async () => {
    backendError(503, { code: 'LLM_QUOTA_EXCEEDED', message: 'AI quota exhausted' });

    const { status, code } = await call();

    expect(status).toBe(503);
    expect(code).toBe('LLM_QUOTA_EXCEEDED');
  });

  it('AC-2 maps a backend LLM_RATE_LIMITED 429 to that code', async () => {
    backendError(429, { code: 'LLM_RATE_LIMITED', message: 'AI busy' });

    const { status, code } = await call();

    expect(status).toBe(429);
    expect(code).toBe('LLM_RATE_LIMITED');
  });
});
