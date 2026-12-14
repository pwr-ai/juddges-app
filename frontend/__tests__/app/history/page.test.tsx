import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import SearchHistoryPage from '@/app/history/page';
import * as searchHistoryApi from '@/lib/api/search-history';
import { useAuth } from '@/contexts/AuthContext';

// Stable like the real router: a fresh object per render would re-run the
// page's fetch effect on every render.
const mockRouter = { push: jest.fn() };
jest.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
}));

jest.mock('@/contexts/AuthContext', () => ({
  useAuth: jest.fn(),
}));

jest.mock('@/lib/api/search-history', () => ({
  getUserSearchHistory: jest.fn(),
  clearUserSearchHistory: jest.fn(),
  HISTORY_DISPLAY_LIMIT: 50,
}));

const mockCreateSearch = jest.fn();
const mockFetchSearches = jest.fn();
let mockSavedSearches: unknown[] = [];
jest.mock('@/lib/store/savedSearchStore', () => {
  const state = () => ({
    searches: mockSavedSearches,
    createSearch: mockCreateSearch,
    fetchSearches: mockFetchSearches,
  });
  const useSavedSearchStore = (selector?: (s: unknown) => unknown) =>
    selector ? selector(state()) : state();
  useSavedSearchStore.getState = state;
  return { useSavedSearchStore };
});

const USER = { id: 'user-1', email: 'test@example.com' };
const ADMIN = { ...USER, app_metadata: { is_admin: true } };
const asUser = (user: unknown) =>
  (useAuth as jest.Mock).mockReturnValue({ user, loading: false });
const mockHistory = (rows: unknown[]) =>
  (searchHistoryApi.getUserSearchHistory as jest.Mock).mockResolvedValue(rows);
const row = (over: Record<string, unknown> = {}) => ({
  query: 'tax appeal',
  hit_count: 4,
  topic_hits_count: null,
  processing_ms: 10,
  filters: '(jurisdiction = "PL")',
  created_at: '2026-08-13T10:00:00Z',
  ...over,
});

describe('SearchHistoryPage Component', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSavedSearches = [];
    mockFetchSearches.mockResolvedValue(undefined);
  });

  it('renders loading state initially', () => {
    (useAuth as jest.Mock).mockReturnValue({
      user: null,
      loading: true,
    });

    render(<SearchHistoryPage />);
    expect(screen.queryByText('Search History')).not.toBeInTheDocument();
  });

  it('renders history items when loaded', async () => {
    (useAuth as jest.Mock).mockReturnValue({
      user: { id: 'user-1', email: 'test@example.com' },
      loading: false,
    });

    (searchHistoryApi.getUserSearchHistory as jest.Mock).mockResolvedValue([
      {
        query: 'vat deduction ruling',
        hit_count: 5,
        topic_hits_count: null,
        processing_ms: 28,
        filters: null,
        created_at: '2026-08-13T10:00:00Z',
      },
    ]);

    render(<SearchHistoryPage />);

    await waitFor(() => {
      expect(screen.getByText('Search History')).toBeInTheDocument();
      expect(screen.getByText('vat deduction ruling')).toBeInTheDocument();
      expect(screen.getByText('5 results')).toBeInTheDocument();
      expect(screen.getByText('28 ms')).toBeInTheDocument();
    });
  });

  it('filters history items based on search input', async () => {
    (useAuth as jest.Mock).mockReturnValue({
      user: { id: 'user-1', email: 'test@example.com' },
      loading: false,
    });

    (searchHistoryApi.getUserSearchHistory as jest.Mock).mockResolvedValue([
      { query: 'alpha query', created_at: '2026-08-13T10:00:00Z' },
      { query: 'beta search', created_at: '2026-08-13T11:00:00Z' },
    ]);

    render(<SearchHistoryPage />);

    await waitFor(() => {
      expect(screen.getByText('alpha query')).toBeInTheDocument();
      expect(screen.getByText('beta search')).toBeInTheDocument();
    });

    const filterInput = screen.getByPlaceholderText('Filter history queries...');
    fireEvent.change(filterInput, { target: { value: 'alpha' } });

    await waitFor(() => {
      expect(screen.getByText('alpha query')).toBeInTheDocument();
      expect(screen.queryByText('beta search')).not.toBeInTheDocument();
    });
  });

  // AC-1
  it('AC-1: fetches 30 days / 500 rows, caps display at 50', async () => {
    asUser(USER);
    mockHistory(Array.from({ length: 60 }, (_, i) => row({ query: `distinct ${i}`, filters: null })));
    render(<SearchHistoryPage />);
    await waitFor(() => expect(screen.getByText('distinct 0')).toBeInTheDocument());
    expect(searchHistoryApi.getUserSearchHistory).toHaveBeenCalledWith(30, 500);
    expect(screen.getByText('distinct 49')).toBeInTheDocument();
    expect(screen.queryByText('distinct 50')).not.toBeInTheDocument();
  });

  // AC-1
  it('AC-1: collapses duplicate rows', async () => {
    asUser(USER);
    mockHistory([row({ query: 'dup' }), row({ query: ' DUP ' }), row({ query: 'solo' })]);
    render(<SearchHistoryPage />);
    await waitFor(() => expect(screen.getByText('solo')).toBeInTheDocument());
    expect(screen.getAllByText(/^\s*dup\s*$/i)).toHaveLength(1);
  });

  // AC-1
  it('AC-1: hides autocomplete rows (topic_hits_count not null)', async () => {
    asUser(USER);
    mockHistory([row({ query: 'kept' }), row({ query: 'typing pre', topic_hits_count: 2 })]);
    render(<SearchHistoryPage />);
    await waitFor(() => expect(screen.getByText('kept')).toBeInTheDocument());
    expect(screen.queryByText('typing pre')).not.toBeInTheDocument();
  });

  // AC-2
  it('AC-2: re-run link keeps engine + jurisdiction; shows chip not raw filter', async () => {
    asUser(USER);
    mockHistory([row()]);
    render(<SearchHistoryPage />);
    await waitFor(() => expect(screen.getByText('tax appeal')).toBeInTheDocument());
    const links = screen.getAllByRole('link').filter((a) => a.getAttribute('href')?.startsWith('/search?'));
    expect(links.length).toBeGreaterThan(0);
    for (const a of links) {
      const href = a.getAttribute('href')!;
      expect(href).toContain('engine=curated');
      expect(href).toContain('lang=pl');
    }
    expect(screen.getByRole('link', { name: /open in search/i })).toBeInTheDocument();
    expect(screen.getByText('Jurisdiction: PL')).toBeInTheDocument();
    expect(screen.queryByText('(jurisdiction = "PL")')).not.toBeInTheDocument();
  });

  // AC-2
  it('AC-2: NL-filter row has label, no result count, no /search link', async () => {
    asUser(USER);
    mockHistory([row({ query: 'nl q', hit_count: 0, filters: '{"base_x": true}' })]);
    render(<SearchHistoryPage />);
    await waitFor(() => expect(screen.getByText('nl q')).toBeInTheDocument());
    expect(screen.getByText('Natural-language filter')).toBeInTheDocument();
    expect(screen.queryByText('0 results')).not.toBeInTheDocument();
    expect(
      screen.queryAllByRole('link').filter((a) => a.getAttribute('href')?.startsWith('/search?'))
    ).toHaveLength(0);
  });

  // AC-3
  it('AC-3: pin button absent for non-admin and NL rows, present for admin', async () => {
    asUser(USER);
    mockHistory([row()]);
    const { unmount } = render(<SearchHistoryPage />);
    await waitFor(() => expect(screen.getByText('tax appeal')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /pin/i })).not.toBeInTheDocument();
    unmount();

    asUser(ADMIN);
    mockHistory([row(), row({ query: 'nl q', hit_count: 0, filters: '{"a":1}' })]);
    render(<SearchHistoryPage />);
    await waitFor(() => expect(screen.getByText('nl q')).toBeInTheDocument());
    expect(screen.getAllByRole('button', { name: /^Pin ".*" to Saved Searches$/ })).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Pin "tax appeal" to Saved Searches' })).toBeInTheDocument();
  });

  // AC-3
  it('AC-3: pin click calls createSearch then row shows Pinned', async () => {
    asUser(ADMIN);
    mockHistory([row()]);
    mockCreateSearch.mockResolvedValue({ id: 's1' });
    render(<SearchHistoryPage />);
    const btn = await screen.findByRole('button', { name: 'Pin "tax appeal" to Saved Searches' });
    fireEvent.click(btn);
    await waitFor(() => expect(mockCreateSearch).toHaveBeenCalledTimes(1));
    const arg = mockCreateSearch.mock.calls[0][0];
    expect(arg.query).toBe('tax appeal');
    expect(arg.languages).toEqual(['pl']);
    expect(arg.search_config.baseFilters).toEqual({});
    expect(await screen.findByText('Pinned')).toBeInTheDocument();
  });

  // AC-3
  it('AC-3: foreign shared saved search does not mark row pinned', async () => {
    asUser(ADMIN);
    mockHistory([row()]);
    mockSavedSearches = [
      { id: 's9', user_id: 'someone-else', query: 'tax appeal', languages: ['pl'], search_config: { baseFilters: {} } },
    ];
    render(<SearchHistoryPage />);
    await screen.findByRole('button', { name: 'Pin "tax appeal" to Saved Searches' });
    expect(screen.queryByText('Pinned')).not.toBeInTheDocument();
  });

  // AC-3
  it('AC-3: own saved search with different baseFilters does not mark row pinned', async () => {
    asUser(ADMIN);
    mockHistory([row()]);
    mockSavedSearches = [
      {
        id: 's2',
        user_id: 'user-1',
        query: 'tax appeal',
        languages: ['pl'],
        search_config: { baseFilters: { some_field: { kind: 'boolean_tri', value: true } } },
      },
    ];
    render(<SearchHistoryPage />);
    await screen.findByRole('button', { name: 'Pin "tax appeal" to Saved Searches' });
    expect(screen.queryByText('Pinned')).not.toBeInTheDocument();
  });

  // AC-3
  it('AC-3: own matching saved search marks row Pinned', async () => {
    asUser(ADMIN);
    mockHistory([row()]);
    mockSavedSearches = [
      { id: 's3', user_id: 'user-1', query: 'tax appeal', languages: ['pl'], search_config: { baseFilters: {} } },
    ];
    render(<SearchHistoryPage />);
    expect(await screen.findByText('Pinned')).toBeInTheDocument();
  });

  // AC-4
  it('AC-4: rejected clear shows error and keeps rows', async () => {
    asUser(USER);
    mockHistory([row({ query: 'keep me' })]);
    (searchHistoryApi.clearUserSearchHistory as jest.Mock).mockRejectedValue(
      new Error('Failed to clear search history: boom')
    );
    render(<SearchHistoryPage />);
    await screen.findByText('keep me');
    fireEvent.click(screen.getByRole('button', { name: /clear history/i }));
    fireEvent.click(screen.getByRole('button', { name: /confirm delete/i }));
    expect(await screen.findByText(/failed to clear search history/i)).toBeInTheDocument();
    expect(screen.getByText('keep me')).toBeInTheDocument();
  });
});
