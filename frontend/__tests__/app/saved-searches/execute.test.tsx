import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import SavedSearchesPage from '@/app/saved-searches/page';

const push = jest.fn();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
}));

const saved = {
  id: 's1',
  user_id: 'u1',
  name: 'Pinned one',
  description: null,
  folder: null,
  query: 'tax appeal',
  search_config: {
    baseFilters: { some_field: { kind: 'boolean_tri', value: true } },
  },
  languages: ['pl'],
  search_mode: 'thinking',
  is_shared: false,
  shared_with: [],
  last_used_at: null,
  use_count: 0,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

jest.mock('@/lib/store/savedSearchStore', () => {
  const state = () => ({
    searches: [saved],
    isLoading: false,
    error: null,
    folders: [],
    fetchSearches: jest.fn(),
    deleteSearch: jest.fn(),
    recordUsage: jest.fn(),
    updateSearch: jest.fn(),
  });
  const useSavedSearchStore = Object.assign(() => state(), { getState: state });
  return { useSavedSearchStore };
});

jest.mock('@/lib/store/searchStore', () => {
  const state = () => ({
    setQuery: jest.fn(),
    setSearchType: jest.fn(),
    setSelectedLanguages: jest.fn(),
  });
  return { useSearchStore: Object.assign(() => state(), { getState: state }) };
});

describe('saved searches replay', () => {
  // AC-3
  it('AC-3: baseFilters of a pinned search become the extracted URL param', async () => {
    render(<SavedSearchesPage />);
    fireEvent.click((await screen.findAllByRole('button', { name: /run/i }))[0]);
    await waitFor(() => expect(push).toHaveBeenCalled());
    const url = push.mock.calls[0][0] as string;
    const sp = new URLSearchParams(url.split('?')[1]);
    expect(JSON.parse(sp.get('extracted')!)).toEqual(saved.search_config.baseFilters);
  });
});
