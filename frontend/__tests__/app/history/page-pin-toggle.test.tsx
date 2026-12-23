/**
 * Pin toggle on /history against the real saved-search store (only fetch is
 * faked): pinning moves a search into the "Pinned searches" section above the
 * history and presses the toggle; pressing it again unpins and removes it.
 */
import React from 'react';
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import SearchHistoryPage from '@/app/history/page';
import { getUserSearchHistory } from '@/lib/api/search-history';
import { useAuth } from '@/contexts/AuthContext';
import { useSavedSearchStore } from '@/lib/store/savedSearchStore';

const mockRouter = { push: jest.fn() };
jest.mock('next/navigation', () => ({ useRouter: () => mockRouter }));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: jest.fn() }));
jest.mock('@/lib/api/search-history', () => ({
  getUserSearchHistory: jest.fn(),
  clearUserSearchHistory: jest.fn(),
  HISTORY_DISPLAY_LIMIT: 50,
}));

const USER_ID = 'user-1';
const created = {
  id: 'new-pin',
  user_id: USER_ID,
  name: 'tax appeal',
  description: null,
  folder: null,
  query: 'tax appeal',
  search_config: { baseFilters: {} },
  languages: ['pl'],
  search_mode: 'thinking',
  is_shared: false,
  shared_with: [],
  last_used_at: null,
  use_count: 0,
  created_at: '2026-08-13T10:00:00Z',
  updated_at: '2026-08-13T10:00:00Z',
};

type Call = { url: string; method: string; body?: unknown };
let calls: Call[];
let deleteOk: boolean;
let listed: unknown[];

function fakeFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = String(input);
  const method = init?.method ?? 'GET';
  calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
  const json = (status: number, body: unknown) =>
    Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) } as Response);
  if (url.startsWith('/api/saved-searches') && method === 'GET') return json(200, listed);
  if (url === '/api/saved-searches' && method === 'POST') return json(201, created);
  if (url.startsWith('/api/saved-searches?id=') && method === 'DELETE')
    return deleteOk ? json(200, { success: true }) : json(500, { error: 'boom' });
  if (url === '/api/saved-searches' && method === 'PATCH') return json(200, created);
  return json(404, {});
}

describe('/history pin toggle (real store)', () => {
  beforeEach(() => {
    calls = [];
    deleteOk = true;
    listed = [];
    global.fetch = jest.fn(fakeFetch) as unknown as typeof fetch;
    useSavedSearchStore.setState({ searches: [], folders: [], error: null, isLoading: false });
    (useAuth as jest.Mock).mockReturnValue({ user: { id: USER_ID }, loading: false });
    (getUserSearchHistory as jest.Mock).mockResolvedValue([
      {
        query: 'tax appeal',
        hit_count: 3,
        topic_hits_count: null,
        processing_ms: 9,
        filters: '(jurisdiction = "PL")',
        created_at: '2026-08-13T10:00:00Z',
      },
    ]);
  });

  it('pins, lists the pin at the top, then unpins', async () => {
    render(<SearchHistoryPage />);
    const toggle = await screen.findByRole('button', { name: 'Pin search “tax appeal”' });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByRole('region', { name: 'Pinned searches' })).not.toBeInTheDocument();

    await act(async () => {
      fireEvent.click(toggle);
    });
    const post = calls.find((c) => c.method === 'POST');
    expect(post?.body).toMatchObject({
      name: 'tax appeal',
      query: 'tax appeal',
      languages: ['pl'],
      search_config: { baseFilters: {} },
    });

    const pinned = await screen.findByRole('region', { name: 'Pinned searches' });
    expect(within(pinned).getByRole('link', { name: 'tax appeal' })).toHaveAttribute(
      'href',
      '/search?engine=curated&q=tax+appeal&mode=thinking&lang=pl',
    );
    for (const btn of screen.getAllByRole('button', { name: 'Pin search “tax appeal”' })) {
      expect(btn).toHaveAttribute('aria-pressed', 'true');
    }

    // Unpin from the pinned card.
    await act(async () => {
      fireEvent.click(within(pinned).getByRole('button', { name: 'Pin search “tax appeal”' }));
    });
    expect(calls.some((c) => c.method === 'DELETE' && c.url === '/api/saved-searches?id=new-pin')).toBe(true);
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Pinned searches' })).not.toBeInTheDocument(),
    );
    expect(screen.getByRole('button', { name: 'Pin search “tax appeal”' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('keeps the pin and reports an error when unpinning fails', async () => {
    listed = [created];
    deleteOk = false;
    render(<SearchHistoryPage />);
    const pinned = await screen.findByRole('region', { name: 'Pinned searches' });
    await act(async () => {
      fireEvent.click(within(pinned).getByRole('button', { name: 'Pin search “tax appeal”' }));
    });
    expect(await screen.findByText('Failed to unpin search.')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Pinned searches' })).toBeInTheDocument();
  });

  it('records usage when a pinned search is opened', async () => {
    listed = [created];
    render(<SearchHistoryPage />);
    const pinned = await screen.findByRole('region', { name: 'Pinned searches' });
    fireEvent.click(within(pinned).getByRole('link', { name: 'tax appeal' }));
    await waitFor(() =>
      expect(calls.some((c) => c.method === 'PATCH' && (c.body as { id: string }).id === 'new-pin')).toBe(true),
    );
  });
});
