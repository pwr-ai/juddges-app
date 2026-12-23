/**
 * @jest-environment node
 */

jest.mock('@/app/api/utils/backend-url', () => ({
  getBackendUrl: () => 'http://backend.test',
}));

jest.mock('@/lib/supabase/server', () => ({
  createClient: jest.fn(),
}));

jest.mock('@/lib/logger', () => ({
  logger: { error: jest.fn() },
}));

import { GET } from '@/app/api/mcp-usage/route';
import { createClient } from '@/lib/supabase/server';

const mockedCreateClient = createClient as jest.MockedFunction<typeof createClient>;

function session(user: { id: string } | null, accessToken: string | null = 'user-jwt') {
  mockedCreateClient.mockResolvedValue({
    auth: {
      getUser: async () => ({ data: { user }, error: user ? null : new Error('no session') }),
      getSession: async () => ({
        data: { session: accessToken ? { access_token: accessToken } : null },
      }),
    },
  } as unknown as Awaited<ReturnType<typeof createClient>>);
}

describe('/api/mcp-usage', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.BACKEND_API_KEY = 'test-api-key';
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  it('rejects a signed-out caller without calling the backend', async () => {
    session(null);
    global.fetch = jest.fn() as typeof global.fetch;
    expect((await GET()).status).toBe(401);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('rejects a caller without an access token', async () => {
    session({ id: 'user-123' }, null);
    global.fetch = jest.fn() as typeof global.fetch;
    expect((await GET()).status).toBe(401);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('forwards the user JWT and the backend key and passes the body through', async () => {
    session({ id: 'user-123' });
    global.fetch = jest.fn(
      async () =>
        new Response(JSON.stringify({ plan: { code: 'free' } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
    ) as typeof global.fetch;

    const response = await GET();

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ plan: { code: 'free' } });
    const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
    expect(url).toBe('http://backend.test/mcp/usage');
    expect((init.headers as Record<string, string>)['Authorization']).toBe('Bearer user-jwt');
    expect((init.headers as Record<string, string>)['X-API-Key']).toBe('test-api-key');
  });

  it('preserves the backend status on failure', async () => {
    session({ id: 'user-123' });
    global.fetch = jest.fn(async () => new Response('{}', { status: 503 })) as typeof global.fetch;
    expect((await GET()).status).toBe(503);
  });
});
