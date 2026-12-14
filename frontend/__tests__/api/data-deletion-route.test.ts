/**
 * @jest-environment node
 */

jest.mock('@/app/api/utils/backend-url', () => ({
  getBackendUrl: () => 'http://backend.test',
}));

jest.mock('@/lib/supabase/server', () => ({
  createClient: jest.fn(),
}));

jest.mock('@/lib/logger', () => {
  const log = { error: jest.fn(), info: jest.fn(), warn: jest.fn(), child: jest.fn() };
  log.child.mockReturnValue(log);
  return { __esModule: true, default: log, logger: log };
});

import { NextRequest } from 'next/server';

import { GET as adminList } from '@/app/api/admin/data-deletion-requests/route';
import { POST as adminProcess } from '@/app/api/admin/data-deletion-requests/[requestId]/process/route';
import { GET as subjectList, POST as subjectSubmit } from '@/app/api/legal/data-deletion/route';
import { createClient } from '@/lib/supabase/server';

const mockedCreateClient = createClient as jest.MockedFunction<typeof createClient>;

function signedIn(accessToken = 'user-jwt') {
  mockedCreateClient.mockResolvedValue({
    auth: {
      getUser: async () => ({ data: { user: { id: 'user-123' } }, error: null }),
      getSession: async () => ({ data: { session: { access_token: accessToken } } }),
    },
  } as unknown as Awaited<ReturnType<typeof createClient>>);
}

function signedOut() {
  mockedCreateClient.mockResolvedValue({
    auth: {
      getUser: async () => ({ data: { user: null }, error: new Error('no session') }),
      getSession: async () => ({ data: { session: null } }),
    },
  } as unknown as Awaited<ReturnType<typeof createClient>>);
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

describe('data deletion BFF routes', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.BACKEND_API_KEY = 'test-api-key';
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  describe('subject: /api/legal/data-deletion', () => {
    it('GET rejects a signed-out caller without calling the backend', async () => {
      signedOut();
      global.fetch = jest.fn() as typeof global.fetch;

      const response = await subjectList();

      expect(response.status).toBe(401);
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it('GET lists own requests with the user JWT and the backend key', async () => {
      signedIn();
      global.fetch = jest.fn(async () => json({ requests: [] })) as typeof global.fetch;

      const response = await subjectList();

      expect(response.status).toBe(200);
      const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
      expect(url).toBe('http://backend.test/api/legal/data-deletion-requests');
      expect(init.headers['Authorization']).toBe('Bearer user-jwt');
      expect(init.headers['X-API-Key']).toBe('test-api-key');
    });

    it('POST forwards the request body to the submit endpoint', async () => {
      signedIn();
      global.fetch = jest.fn(async () => json({ status: 'success', request_id: 'r1' })) as typeof global.fetch;
      const body = JSON.stringify({ request_type: 'anonymization', data_types: ['audit_logs'] });

      const response = await subjectSubmit(
        new Request('http://localhost/api/legal/data-deletion', { method: 'POST', body }),
      );

      expect(response.status).toBe(200);
      const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
      expect(url).toBe('http://backend.test/api/legal/data-deletion');
      expect(init.method).toBe('POST');
      expect(init.body).toBe(body);
    });

    it('POST rejects a signed-out caller', async () => {
      signedOut();
      global.fetch = jest.fn() as typeof global.fetch;

      const response = await subjectSubmit(
        new Request('http://localhost/api/legal/data-deletion', { method: 'POST', body: '{}' }),
      );

      expect(response.status).toBe(401);
      expect(global.fetch).not.toHaveBeenCalled();
    });
  });

  describe('operator: /api/admin/data-deletion-requests', () => {
    it('GET forwards the status filter to the admin endpoint', async () => {
      signedIn();
      global.fetch = jest.fn(async () => json({ requests: [], total: 0 })) as typeof global.fetch;

      const response = await adminList(
        new NextRequest('http://localhost/api/admin/data-deletion-requests?status=failed'),
      );

      expect(response.status).toBe(200);
      const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
      expect(url).toBe('http://backend.test/api/admin/data-deletion-requests?status=failed');
      expect(init.method).toBe('GET');
    });

    it('process POSTs to the per-request endpoint (the admin proxy is not GET-only)', async () => {
      signedIn();
      global.fetch = jest.fn(async () => json({ status: 'success' })) as typeof global.fetch;

      const response = await adminProcess(
        new NextRequest('http://localhost/api/admin/data-deletion-requests/abc/process', {
          method: 'POST',
        }),
        { params: Promise.resolve({ requestId: 'abc' }) },
      );

      expect(response.status).toBe(200);
      const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
      expect(url).toBe('http://backend.test/api/admin/data-deletion-requests/abc/process');
      expect(init.method).toBe('POST');
      expect(init.headers['Authorization']).toBe('Bearer user-jwt');
    });

    it('process encodes the request id so it cannot escape the path', async () => {
      signedIn();
      global.fetch = jest.fn(async () => json({ status: 'success' })) as typeof global.fetch;

      await adminProcess(
        new NextRequest('http://localhost/api/admin/data-deletion-requests/x/process', {
          method: 'POST',
        }),
        { params: Promise.resolve({ requestId: '../users' }) },
      );

      const [url] = (global.fetch as jest.Mock).mock.calls[0];
      expect(url).toBe('http://backend.test/api/admin/data-deletion-requests/..%2Fusers/process');
    });
  });
});
