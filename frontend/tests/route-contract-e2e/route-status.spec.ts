import {
  expect,
  test,
  type APIRequestContext,
  type APIResponse,
  type BrowserContext,
  type Page,
  type Response,
} from '@playwright/test';

const APP_BASE_URL = 'http://127.0.0.1:3006';
const ADAPTER_BASE_URL = 'http://127.0.0.1:4311';
const USER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_USER_ID = '22222222-2222-4222-8222-222222222222';
const SCHEMA_DETAIL_SELECT =
  'id,name,description,type,category,text,dates,status,is_verified,created_at,updated_at,user_id';

const IDS = {
  chat: {
    known: '10000000-0000-4000-8000-000000000001',
    missing: '10000000-0000-4000-8000-000000000002',
    hidden: '10000000-0000-4000-8000-000000000003',
  },
  collection: {
    known: 'known-collection',
    missing: 'missing-collection',
    hidden: 'hidden-collection',
  },
  document: {
    known: 'known-document',
    missing: 'missing-document',
    hidden: 'hidden-document',
  },
  schema: {
    known: '20000000-0000-4000-8000-000000000001',
    missing: '20000000-0000-4000-8000-000000000002',
    hidden: '20000000-0000-4000-8000-000000000003',
  },
  extraction: {
    known: '30000000-0000-4000-8000-000000000001',
    missing: '30000000-0000-4000-8000-000000000002',
    hidden: '30000000-0000-4000-8000-000000000003',
    invalid: '30000000-0000-4000-8000-000000000004',
    rateLimited: '30000000-0000-4000-8000-000000000005',
    unavailable: '30000000-0000-4000-8000-000000000006',
  },
} as const;

type SessionMode = 'valid' | 'invalid' | 'outage';

interface AdapterRequest {
  method: string;
  path: string;
  query: Record<string, string | string[]>;
  unexpected?: boolean;
}

async function resetAdapter(request: APIRequestContext): Promise<void> {
  const response = await request.post(`${ADAPTER_BASE_URL}/__route-contract/reset`);
  expect(response.status()).toBe(204);
}

async function adapterRequests(
  request: APIRequestContext,
): Promise<AdapterRequest[]> {
  const response = await request.get(
    `${ADAPTER_BASE_URL}/__route-contract/requests`,
  );
  expect(response.status()).toBe(200);
  const payload = (await response.json()) as { requests: AdapterRequest[] };
  return payload.requests;
}

function domainRequests(requests: AdapterRequest[]): AdapterRequest[] {
  return requests.filter(({ path }) => path !== '/auth/v1/user');
}

async function setSyntheticSession(
  context: BrowserContext,
  mode: SessionMode,
): Promise<void> {
  const expiresAt = Math.floor(Date.now() / 1000) + 3_600;
  const session = {
    access_token: `route-contract-${mode}`,
    refresh_token: `route-contract-${mode}-refresh`,
    expires_in: 3_600,
    expires_at: expiresAt,
    token_type: 'bearer',
    user: {
      id: USER_ID,
      aud: 'authenticated',
      role: 'authenticated',
      email: 'route-contract@example.test',
      app_metadata: {},
      user_metadata: {},
      created_at: '2026-08-06T00:00:00.000Z',
    },
  };
  const encoded = Buffer.from(JSON.stringify(session)).toString('base64url');

  await context.clearCookies();
  await context.addCookies([
    {
      name: 'sb-127-auth-token',
      value: `base64-${encoded}`,
      url: APP_BASE_URL,
      expires: expiresAt,
      httpOnly: false,
      secure: false,
      sameSite: 'Lax',
    },
  ]);
}

async function expectWireStatus(
  request: APIRequestContext,
  method: string,
  path: string,
  status: number,
): Promise<APIResponse> {
  const response = await request.fetch(path, {
    method,
    maxRedirects: 0,
  });
  expect(response.status()).toBe(status);
  return response;
}

async function navigate(
  context: BrowserContext,
  path: string,
  status: number,
): Promise<string> {
  const page: Page = await context.newPage();
  const response = await page.goto(path, { waitUntil: 'commit' });
  expect(response, `missing main-resource response for ${path}`).not.toBeNull();
  expect(response?.status()).toBe(status);
  expect(page.url()).toBe(`${APP_BASE_URL}${path}`);
  const body = await response!.text();
  await page.close();
  return body;
}

function expectOneCall(
  requests: AdapterRequest[],
  path: string,
  query: Record<string, string> = {},
): void {
  expect(domainRequests(requests)).toEqual([
    { method: 'GET', path, query },
  ]);
}

test.describe.serial('production route status contract', () => {
  test.beforeEach(async ({ context, request }) => {
    await context.clearCookies();
    await resetAdapter(request);
  });

  test.afterEach(async ({ request }) => {
    const requests = await adapterRequests(request);
    expect(requests.filter(({ unexpected }) => unexpected)).toEqual([]);
  });

  test('serves every known dynamic detail page through authenticated browser navigation', async ({
    browser,
    request,
  }) => {
    const navigationContext = await browser.newContext({
      baseURL: APP_BASE_URL,
      javaScriptEnabled: false,
      serviceWorkers: 'block',
    });
    await setSyntheticSession(navigationContext, 'valid');
    const cases = [
      {
        pagePath: `/chat/${IDS.chat.known}`,
        marker: IDS.chat.known,
        adapterPath: '/rest/v1/chats',
        query: {
          select: 'id',
          id: `eq.${IDS.chat.known}`,
          user_id: `eq.${USER_ID}`,
        },
      },
      {
        pagePath: `/collections/${IDS.collection.known}`,
        marker: 'Route contract collection',
        adapterPath: `/collections/${IDS.collection.known}`,
        query: { limit: '20' },
      },
      {
        pagePath: `/documents/${IDS.document.known}`,
        marker: 'Route contract judgment',
        adapterPath: `/documents/${IDS.document.known}/metadata`,
        query: {},
      },
      {
        pagePath: `/schemas/${IDS.schema.known}`,
        marker: IDS.schema.known,
        adapterPath: '/rest/v1/extraction_schemas',
        query: {
          select: SCHEMA_DETAIL_SELECT,
          id: `eq.${IDS.schema.known}`,
          limit: '1',
        },
      },
      {
        pagePath: `/extractions/${IDS.extraction.known}`,
        marker: IDS.extraction.known,
        adapterPath: `/extractions/${IDS.extraction.known}`,
        query: { include_results: 'false' },
      },
    ] as const;

    try {
      for (const routeCase of cases) {
        await resetAdapter(request);
        const body = await navigate(
          navigationContext,
          routeCase.pagePath,
          200,
        );
        expect(body).toContain(routeCase.marker);
        expectOneCall(
          await adapterRequests(request),
          routeCase.adapterPath,
          routeCase.query,
        );
      }
    } finally {
      await navigationContext.close();
    }
  });

  test('returns route-owned 404s for missing and hidden dynamic resources', async ({
    context,
    request,
  }) => {
    await setSyntheticSession(context, 'valid');
    const cases = [
      {
        paths: [`/chat/${IDS.chat.missing}`, `/chat/${IDS.chat.hidden}`],
        adapterPath: '/rest/v1/chats',
        queryKey: 'id',
        ids: [IDS.chat.missing, IDS.chat.hidden],
      },
      {
        paths: [
          `/collections/${IDS.collection.missing}`,
          `/collections/${IDS.collection.hidden}`,
        ],
        adapterPath: '/collections/',
        ids: [IDS.collection.missing, IDS.collection.hidden],
      },
      {
        paths: [
          `/documents/${IDS.document.missing}`,
          `/documents/${IDS.document.hidden}`,
        ],
        adapterPath: '/documents/',
        ids: [IDS.document.missing, IDS.document.hidden],
      },
      {
        paths: [
          `/schemas/${IDS.schema.missing}`,
          `/schemas/${IDS.schema.hidden}`,
        ],
        adapterPath: '/rest/v1/extraction_schemas',
        queryKey: 'id',
        ids: [IDS.schema.missing, IDS.schema.hidden],
      },
      {
        paths: [
          `/extractions/${IDS.extraction.missing}`,
          `/extractions/${IDS.extraction.hidden}`,
        ],
        adapterPath: '/extractions/',
        ids: [IDS.extraction.missing, IDS.extraction.hidden],
      },
    ] as const;

    for (const routeCase of cases) {
      for (const [index, path] of routeCase.paths.entries()) {
        await resetAdapter(request);
        await navigate(context, path, 404);
        const id = routeCase.ids[index];
        const requests = await adapterRequests(request);
        if (routeCase.adapterPath === '/rest/v1/chats') {
          expectOneCall(requests, routeCase.adapterPath, {
            select: 'id',
            id: `eq.${id}`,
            user_id: `eq.${USER_ID}`,
          });
        } else if (routeCase.adapterPath === '/rest/v1/extraction_schemas') {
          expectOneCall(requests, routeCase.adapterPath, {
            select: SCHEMA_DETAIL_SELECT,
            id: `eq.${id}`,
            limit: '1',
          });
        } else {
          const suffix = routeCase.adapterPath.startsWith('/documents/')
            ? `${id}/metadata`
            : id;
          expectOneCall(
            requests,
            `${routeCase.adapterPath}${suffix}`,
            routeCase.adapterPath === '/collections/'
              ? { limit: '20' }
              : routeCase.adapterPath === '/extractions/'
                ? { include_results: 'false' }
                : {},
          );
        }
      }
    }
  });

  test('preserves exact extraction upstream failures with one adapter read each', async ({
    context,
    request,
  }) => {
    await setSyntheticSession(context, 'valid');
    const statuses = [
      [IDS.extraction.missing, 404],
      [IDS.extraction.invalid, 422],
      [IDS.extraction.rateLimited, 429],
      [IDS.extraction.unavailable, 503],
    ] as const;

    for (const [id, status] of statuses) {
      await resetAdapter(request);
      const body = await navigate(context, `/extractions/${id}`, status);
      expect(body).toContain(`Extraction service ${status}`);
      expectOneCall(await adapterRequests(request), `/extractions/${id}`, {
        include_results: 'false',
      });
    }
  });

  test('hydrates fixture content for client-rendered known pages', async ({
    context,
  }) => {
    await setSyntheticSession(context, 'valid');
    const cases = [
      {
        pagePath: `/chat/${IDS.chat.known}`,
        marker: 'Route contract chat message',
      },
      {
        pagePath: `/schemas/${IDS.schema.known}`,
        marker: 'Route contract schema',
      },
      {
        pagePath: `/extractions/${IDS.extraction.known}`,
        marker: 'Route contract extraction schema',
      },
    ] as const;

    for (const routeCase of cases) {
      const page = await context.newPage();
      const response = await page.goto(routeCase.pagePath);
      expect(response?.status()).toBe(200);
      if (routeCase.pagePath.startsWith('/extractions/')) {
        // The job now shows its schema in both the title and the metadata.
        await expect(page.getByRole('heading', { level: 1, name: routeCase.marker, exact: true })).toBeVisible();
        await expect(page.locator('dl').getByText(routeCase.marker, { exact: true })).toBeVisible();
      } else {
        await expect(page.getByText(routeCase.marker, { exact: true })).toBeVisible();
      }
      await page.close();
    }
  });

  test('renders page-identity 404 Not Found UI for missing schema ID (#483)', async ({
    context,
  }) => {
    await setSyntheticSession(context, 'valid');
    const page = await context.newPage();
    const response = await page.goto(`/schemas/${IDS.schema.missing}`);
    expect(response?.status()).toBe(404);
    await expect(
      page.getByText('Page Not Found', { exact: false }),
    ).toBeVisible();
    await page.close();
  });

  test('serves the static base schema page instead of the schema-ID 404', async ({
    context,
  }) => {
    // `/schemas/base` shares the `/schemas/<segment>` shape with the detail
    // route; the detail preflight used to treat `base` as a malformed ID.
    await setSyntheticSession(context, 'valid');
    const page = await context.newPage();
    const response = await page.goto('/schemas/base');
    expect(response?.status()).toBe(200);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Base schema', exact: true }),
    ).toBeVisible();
    await page.getByRole('tab', { name: 'JSON' }).click();
    const language = page.getByRole('group', { name: 'Schema language' });
    await language.getByRole('button', { name: 'English' }).click();
    await expect(page.getByText(/Route contract base schema EN/)).toBeVisible();
    await language.getByRole('button', { name: 'Polish' }).click();
    await expect(page.getByText(/Route contract base schema PL/)).toBeVisible();
    await page.close();
  });

  test('polls the extraction detail page without dropping schema metadata', async ({
    context,
  }) => {
    // #524: the detail page painted `schema_name` from the SSR snapshot, the first
    // poll answered with it nulled, and the row disappeared for good. The existing
    // marker assertion in the hydration test above only caught this when it
    // happened to read the DOM after that response — 1 in 10 on main, 8 in 9 once
    // an unrelated change shifted client-bundle timing.
    //
    // The wire is asserted rather than the DOM, deliberately. `toBeVisible()`
    // resolves the instant the element is present, so an assertion placed "after
    // the response" can still pass before React has applied the update — a check
    // that reports success for a page about to blank the field. The response body
    // has no such window. (The client-side merge that also protects this is
    // covered deterministically by the unit tests for
    // `mergeExtractionJobUpdate`.)
    await setSyntheticSession(context, 'valid');
    const page = await context.newPage();

    // The body is taken from an intercepting route, not from the observed
    // `Response`. The page's first poll is routinely aborted: the polling effect
    // in `ExtractionJobClient` calls `requestController.abort()` in its cleanup,
    // and that effect re-runs once on mount, so poll #1 is cancelled ~40 ms
    // before poll #2 answers. An aborted request's body is never retrievable
    // over CDP, so reading the first observed response failed whenever that read
    // lost the race, leaving the assertion with `undefined` (#545, #567).
    //
    // `route.fetch()` performs the request from Playwright itself, so the body
    // belongs to the test and survives the page aborting its own copy. That
    // removes the dependency on Chromium's response-body retention entirely.
    const isPoll = (response: Response): boolean =>
      response.url().includes('/api/extractions?job_id=') &&
      response.request().method() === 'GET';

    let polledBody: string | undefined;
    await page.route(
      (url) =>
        url.pathname === '/api/extractions' &&
        url.searchParams.get('job_id') === IDS.extraction.known,
      async (route) => {
        let upstream: APIResponse;
        try {
          upstream = await route.fetch();
        } catch {
          // The page aborted this poll before it could be replayed. Poll #2
          // carries the same body, so there is nothing to capture here.
          await route.abort().catch(() => undefined);
          return;
        }
        const body = await upstream.text();
        // Only the first poll is the one under test; later polls pass through.
        polledBody ??= body;
        try {
          await route.fulfill({ response: upstream, body });
        } catch {
          // The page aborted this poll while the handler was fulfilling it —
          // the abort described above. The body is already captured.
        }
      },
    );

    // `waitForResponse` still owns the waiting: it carries the suite timeout and
    // produces a readable error if no poll ever completes. The route handler
    // above only supplies the body.
    const pollResponse = page.waitForResponse(isPoll);
    const response = await page.goto(`/extractions/${IDS.extraction.known}`);
    expect(response?.status()).toBe(200);

    const polled = await pollResponse;
    expect(polled.status()).toBe(200);

    // The route handler stores the body before `fulfill` delivers it, so by the
    // time the response above is observed the capture has already happened.
    if (polledBody === undefined) {
      throw new Error('No poll was intercepted, so no response body was captured.');
    }
    // The stub serves no extraction_jobs row, so the BFF cannot resolve the name
    // from Supabase. It must return what the upstream response already carried
    // instead of answering null.
    expect(JSON.parse(polledBody)).toMatchObject({
      job_id: IDS.extraction.known,
      schema_name: 'Route contract extraction schema',
    });

    // No DOM assertion follows on purpose. There is no signal here that marks the
    // poll update as applied — `networkidle` never settles on this page — so any
    // "still visible" check would either race the re-render or amount to a sleep.
    // The visible marker is asserted by the hydration test above; what this test
    // owns is the response that used to blank it.
    await page.close();
  });

  test('models a hidden chat row behind the ownership filter', async ({
    request,
  }) => {
    const query = new URLSearchParams({
      select: 'id',
      id: `eq.${IDS.chat.hidden}`,
      user_id: `eq.${OTHER_USER_ID}`,
    });
    const response = await request.get(
      `${ADAPTER_BASE_URL}/rest/v1/chats?${query.toString()}`,
    );
    expect(response.status()).toBe(200);
    expect(await response.json()).toEqual([{ id: IDS.chat.hidden }]);

    expectOneCall(await adapterRequests(request), '/rest/v1/chats', {
      select: 'id',
      id: `eq.${IDS.chat.hidden}`,
      user_id: `eq.${OTHER_USER_ID}`,
    });
  });

  test('keeps an authenticated unknown route as a plain 404 with no domain read', async ({
    context,
    request,
  }) => {
    await setSyntheticSession(context, 'valid');
    await navigate(context, '/__route-contract-missing', 404);
    expect(domainRequests(await adapterRequests(request))).toEqual([]);
  });

  test('rejects unsupported extraction detail methods without a domain read', async ({
    context,
    request,
  }) => {
    await setSyntheticSession(context, 'valid');

    for (const method of ['POST', 'DELETE']) {
      const response = await expectWireStatus(
        context.request,
        method,
        `/extractions/${IDS.extraction.known}`,
        405,
      );
      expect(response.headers()['allow']).toBe('GET, HEAD');
    }

    expect(domainRequests(await adapterRequests(request))).toEqual([]);
  });

  test('redirects an anonymous page and returns exact anonymous BFF responses', async ({
    context,
    request,
  }) => {
    const pagePath = `/extractions/${IDS.extraction.known}`;
    const pageResponse = await expectWireStatus(
      context.request,
      'GET',
      pagePath,
      307,
    );
    const location = new URL(
      pageResponse.headers()['location'],
      APP_BASE_URL,
    );
    expect(`${location.pathname}${location.search}`).toBe(
      `/auth/login?next=${encodeURIComponent(pagePath)}`,
    );

    const bffPath = `/api/extractions?job_id=${IDS.extraction.known}`;
    const bff = await expectWireStatus(context.request, 'GET', bffPath, 401);
    expect(bff.headers()['content-type']).toContain('application/json');
    expect(await bff.json()).toMatchObject({ code: 'UNAUTHORIZED' });
    const bffHead = await expectWireStatus(
      context.request,
      'HEAD',
      bffPath,
      401,
    );
    expect(await bffHead.text()).toBe('');

    expect(domainRequests(await adapterRequests(request))).toEqual([]);
  });

  test('treats an invalid synthetic session as anonymous for pages and BFF reads', async ({
    context,
    request,
  }) => {
    await setSyntheticSession(context, 'invalid');
    const pagePath = `/extractions/${IDS.extraction.known}`;
    const pageResponse = await expectWireStatus(
      context.request,
      'GET',
      pagePath,
      307,
    );
    const location = new URL(
      pageResponse.headers()['location'],
      APP_BASE_URL,
    );
    expect(`${location.pathname}${location.search}`).toBe(
      `/auth/login?next=${encodeURIComponent(pagePath)}`,
    );

    const bff = await expectWireStatus(
      context.request,
      'GET',
      `/api/extractions?job_id=${IDS.extraction.known}`,
      401,
    );
    expect(await bff.json()).toMatchObject({ code: 'UNAUTHORIZED' });

    const requests = await adapterRequests(request);
    expect(requests.some(({ path }) => path === '/auth/v1/user')).toBe(true);
    expect(domainRequests(requests)).toEqual([]);
  });

  test('serves the public judgment surface through an auth outage', async ({
    context,
    request,
  }) => {
    await setSyntheticSession(context, 'outage');
    // Issue #510 — the judgment page carries no identity, so an auth-service
    // outage must not take it down. A missing judgment is a domain 404, not an
    // auth 503; the outage no longer short-circuits before the domain read.
    const pageBody = await navigate(
      context,
      `/documents/${IDS.document.missing}`,
      404,
    );
    expect(pageBody).toContain('Document not found');

    const bff = await expectWireStatus(
      context.request,
      'GET',
      `/api/documents/${IDS.document.missing}/metadata`,
      404,
    );
    expect(bff.headers()['content-type']).toContain('application/json');
    expect(await bff.json()).toMatchObject({ code: 'DOCUMENT_NOT_FOUND' });

    const requests = await adapterRequests(request);
    expect(requests.some(({ path }) => path === '/auth/v1/user')).toBe(true);
    expect(domainRequests(requests).map(({ path }) => path)).toContain(
      `/documents/${IDS.document.missing}/metadata`,
    );
  });

  test('serves search and judgments to a signed-out visitor', async ({
    browser,
    request,
  }) => {
    // Issue #510 — the headline guarantee: no session at all, and the corpus is
    // still readable. Previously both of these returned 307 to /auth/login.
    const anonymous = await browser.newContext({
      baseURL: APP_BASE_URL,
      javaScriptEnabled: false,
      serviceWorkers: 'block',
    });
    try {
      await expectWireStatus(anonymous.request, 'GET', '/search', 200);
      const judgment = await navigate(
        anonymous,
        `/documents/${IDS.document.known}`,
        200,
      );
      expect(judgment).toContain('Route contract judgment');
      await expectWireStatus(
        anonymous.request,
        'GET',
        `/api/documents/${IDS.document.known}/metadata`,
        200,
      );

      // The gated neighbours are unaffected by opening the exact `/search` path.
      await expectWireStatus(anonymous.request, 'GET', '/search/extractions', 307);
      await expectWireStatus(anonymous.request, 'GET', '/collections', 307);
      await expectWireStatus(anonymous.request, 'GET', '/history', 307);
      await expectWireStatus(anonymous.request, 'GET', '/reasoning-lines', 307);
      // The v2 (Weaviate) test engine is for signed-in users only (#867): the
      // middleware rejects a guest before the BFF route (whose own 401 is
      // unit-tested) runs, so the backend never sees the request. /api/* gets a
      // JSON 401, not a 307 to /auth/login: fetch would replay the POST against
      // the login page and loop on nested `?next=`.
      const v2 = await expectWireStatus(anonymous.request, 'POST', '/api/search/v2', 401);
      expect(await v2.json()).toEqual({ error: 'Authentication required' });
      expect(v2.headers()['location']).toBeUndefined();
      // Its detail page and BFF (#867) are gated the same way, unlike the
      // public curated judgment page above.
      const fullPage = await expectWireStatus(
        anonymous.request,
        'GET',
        '/judgments/full/%2Fdoc%2F39FBE5DB09',
        307,
      );
      expect(fullPage.headers()['location']).toContain('/auth/login');
      await expectWireStatus(
        anonymous.request,
        'GET',
        '/api/search/v2/judgments/%2Fdoc%2F39FBE5DB09',
        401,
      );

      const domainPaths = domainRequests(await adapterRequests(request)).map(
        ({ path }) => path,
      );
      expect(domainPaths).toContain(`/documents/${IDS.document.known}/metadata`);
      expect(domainPaths).not.toContain('/search/v2');
      expect(
        domainPaths.some((path) => path.startsWith('/search/v2/judgments')),
      ).toBe(false);
    } finally {
      await anonymous.close();
    }
  });

  test('keeps gated surfaces gated during an auth outage', async ({
    context,
    request,
  }) => {
    await setSyntheticSession(context, 'outage');
    // Opening judgments (issue #510) must not soften anything identity-bearing:
    // an auth outage still refuses the extraction detail page and its BFF.
    await expectWireStatus(
      context.request,
      'GET',
      `/extractions/${IDS.extraction.known}`,
      307,
    );
    await expectWireStatus(
      context.request,
      'GET',
      `/api/extractions?job_id=${IDS.extraction.known}`,
      401,
    );

    expect(domainRequests(await adapterRequests(request))).toEqual([]);
  });

  test('redacts non-contract query fields from adapter diagnostics', async ({
    request,
  }) => {
    const response = await request.get(
      `${ADAPTER_BASE_URL}/rest/v1/chats?select=id&id=eq.${IDS.chat.missing}` +
        `&user_id=eq.${USER_ID}&access_token=must-not-leak`,
    );
    expect(response.status()).toBe(200);

    const requests = await adapterRequests(request);
    expect(requests).toEqual([
      {
        method: 'GET',
        path: '/rest/v1/chats',
        query: {
          select: 'id',
          id: `eq.${IDS.chat.missing}`,
          user_id: `eq.${USER_ID}`,
          access_token: '[redacted]',
        },
      },
    ]);
  });
});
