/**
 * `/search` page state sync (#605): the engine is resolved once and then
 * frozen, the typing header restarts when its text changes, and clearing the
 * query after a search resets the search flag and the store results once.
 *
 * @jest-environment jsdom
 */
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { LanguageProvider } from '@/contexts/LanguageContext';
import SearchPage from '@/app/search/page';
import { TypingHeader } from '@/components/search/TypingHeader';

const mockReplace = jest.fn();
let mockSearchParams = new URLSearchParams();
let mockAuth: { user: { id: string } | null; loading: boolean } | null = null;
const mockSearchUrlParamsHook = jest.fn();

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), replace: mockReplace, prefetch: jest.fn() }),
  usePathname: () => '/search',
  useSearchParams: () => mockSearchParams,
}));

jest.mock('@/contexts/AuthContext', () => ({
  useOptionalAuth: () => mockAuth,
}));

jest.mock('@/hooks/useSearchUrlParams', () => ({
  useSearchUrlParams: (...args: unknown[]) => mockSearchUrlParamsHook(...args),
}));

jest.mock('@/hooks/useSearchResults', () => ({
  useSearchResults: () => ({
    search: jest.fn(),
    loadMore: jest.fn(),
    isLoadingMore: false,
    paginationMetadata: null,
    cachedEstimatedTotal: null,
    convertMetadataToSearchDocument: jest.fn((m: unknown) => m),
    fullDocumentsMapRef: { current: new Map() },
  }),
}));

jest.mock('framer-motion', () => ({
  motion: {
    div: ({ children, ...props }: { children?: React.ReactNode }) => <div {...props}>{children}</div>,
    span: ({ children, ...props }: { children?: React.ReactNode }) => <span {...props}>{children}</span>,
  },
  AnimatePresence: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
}));

// Mock search store
function createDefaultSearchStore(): Record<string, any> {
  return {
    query: '',
    setQuery: jest.fn(),
    selectedLanguages: new Set(['pl']),
    setSelectedLanguages: jest.fn(),
    isSearching: false,
    setIsSearching: jest.fn(),
    error: null as string | null,
    setError: jest.fn(),
    showSaveAllPopover: false,
    setShowSaveAllPopover: jest.fn(),
    selectedDoc: null,
    selectedChunks: [],
    searchType: 'thinking',
    setSearchType: jest.fn(),
    searchMode: 'text',
    setSearchMode: jest.fn(),
    baseFilters: {},
    setBaseFilter: jest.fn(),
    setBaseFilters: jest.fn(),
    resetBaseFilters: jest.fn(),
    isDialogOpen: false,
    filters: {
      keywords: new Set(),
      legalConcepts: new Set(),
      issuingBodies: new Set(),
      languages: new Set(),
      jurisdictions: new Set(),
      courtLevels: new Set(),
      legalDomains: new Set(),
      customMetadata: {},
      dateFrom: null,
      dateTo: null,
    },
    filterVersion: 0,
    toggleFilter: jest.fn(),
    setDateFilter: jest.fn(),
    toggleCustomMetadataFilter: jest.fn(),
    clearCustomMetadataFilter: jest.fn(),
    resetFilters: jest.fn(),
    getActiveFilterCount: jest.fn(() => 0),
    closeDocumentDialog: jest.fn(),
    searchMetadata: [] as any[],
    chunksCache: {},
    loadingChunks: new Set<string>(),
    setSearchMetadata: jest.fn(),
    clearChunksCache: jest.fn(),
    toggleDocumentSelection: jest.fn(),
    selectAllDocuments: jest.fn(),
    clearSelection: jest.fn(),
    getSelectedDocumentCount: jest.fn(() => 0),
    currentPage: 1,
    setCurrentPage: jest.fn(),
    pageSize: 10,
    setPageSize: jest.fn(),
    selectedDocumentIds: new Set<string>(),
    getFilteredMetadata: jest.fn(() => [] as any[]),
    getFilteredMetadataCount: jest.fn(() => 0),
    getAvailableFiltersFromMetadata: jest.fn(() => ({
      keywords: [],
      legalConcepts: [],
      issuingBodies: [],
      languages: [],
      jurisdictions: [],
      courtLevels: [],
      legalDomains: [],
      customMetadataKeys: [],
    })),
  };
}

const mockSearchStore: Record<string, any> = createDefaultSearchStore();

jest.mock('@/lib/store/searchStore', () => {
  const useSearchStore = (selector: any) => {
    if (typeof selector === 'function') {
      return selector(mockSearchStore);
    }
    return mockSearchStore;
  };

  useSearchStore.getState = () => mockSearchStore;

  return { useSearchStore };
});

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <LanguageProvider initialLocale="en">
      <QueryClientProvider client={client}>
        <SearchPage />
      </QueryClientProvider>
    </LanguageProvider>
  );
}


const fullRadio = () => screen.getByRole('radio', { name: /Polish native/ });
const curatedRadio = () => screen.getByRole('radio', { name: /Comparative/ });

describe('/search state sync', () => {
  beforeAll(() => {
    class MockIntersectionObserver {
      observe = jest.fn();
      unobserve = jest.fn();
      disconnect = jest.fn();
    }
    Object.defineProperty(window, 'IntersectionObserver', {
      writable: true,
      value: MockIntersectionObserver,
    });
  });

  beforeEach(() => {
    Object.assign(mockSearchStore, createDefaultSearchStore());
    mockSearchParams = new URLSearchParams();
    mockAuth = { user: { id: 'user-1' }, loading: false };
    mockReplace.mockClear();
    mockSearchUrlParamsHook.mockReset();
    mockSearchUrlParamsHook.mockReturnValue({
      updateUrlParams: jest.fn(),
      updatingUrlRef: { current: false },
    });
  });

  it('freezes the engine once resolved: later URL/filter changes do not flip it', async () => {
    mockSearchParams = new URLSearchParams('engine=full');
    const view = renderPage();
    await waitFor(() => expect(fullRadio()).toHaveAttribute('aria-checked', 'true'));

    // Curated-only state appears later: engine stays, only the hint shows.
    mockSearchParams = new URLSearchParams('engine=curated&lang=uk');
    mockSearchStore.selectedLanguages = new Set(['uk']);
    view.rerender(
      <LanguageProvider initialLocale="en">
        <QueryClientProvider client={new QueryClient()}>
          <SearchPage />
        </QueryClientProvider>
      </LanguageProvider>
    );
    expect(fullRadio()).toHaveAttribute('aria-checked', 'true');
  });

  it('resolves the engine after the session loads, with no engine shown before', async () => {
    mockAuth = { user: null, loading: true };
    const view = renderPage();
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();

    mockAuth = { user: { id: 'user-1' }, loading: false };
    view.rerender(
      <LanguageProvider initialLocale="en">
        <QueryClientProvider client={new QueryClient()}>
          <SearchPage />
        </QueryClientProvider>
      </LanguageProvider>
    );
    await waitFor(() => expect(fullRadio()).toHaveAttribute('aria-checked', 'true'));
  });

  it('keeps a manual engine switch after it was chosen', async () => {
    renderPage();
    await waitFor(() => expect(fullRadio()).toHaveAttribute('aria-checked', 'true'));
    fireEvent.click(curatedRadio());
    expect(curatedRadio()).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(fullRadio());
    expect(fullRadio()).toHaveAttribute('aria-checked', 'true');
  });

  describe('typing header', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it('types out its text and does not restart on re-render', async () => {
      mockSearchParams = new URLSearchParams('engine=curated');
      const view = renderPage();
      await waitFor(() => expect(curatedRadio()).toBeInTheDocument());
      const heading = () => screen.getByRole('heading', { level: 1 });
      expect(heading().textContent).toBe('');
      act(() => {
        jest.advanceTimersByTime(50 * 6);
      });
      expect(heading().textContent).toBe('Search');
      view.rerender(
        <LanguageProvider initialLocale="en">
          <QueryClientProvider client={new QueryClient()}>
            <SearchPage />
          </QueryClientProvider>
        </LanguageProvider>
      );
      expect(heading().textContent).toBe('Search');
      act(() => {
        jest.advanceTimersByTime(50 * 100);
      });
      expect(heading().textContent).toBe('Search legal documents with JuDDGES');
    });
  });

  describe('TypingHeader text change', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it('restarts from the start and ends on the new full text', () => {
      const view = render(<TypingHeader text="First title" speed={50} />);
      const heading = () => screen.getByRole('heading', { level: 1 });
      act(() => {
        jest.advanceTimersByTime(50 * 5);
      });
      expect(heading().textContent).toBe('First');

      view.rerender(<TypingHeader text="Second title" speed={50} />);
      expect(heading().textContent).toBe('');
      act(() => {
        jest.advanceTimersByTime(50 * 3);
      });
      expect(heading().textContent).toBe('Sec');
      act(() => {
        jest.advanceTimersByTime(50 * 50);
      });
      expect(heading().textContent).toBe('Second title');
    });
  });

  it('clearing the query after a search resets results and error once', async () => {
    mockSearchParams = new URLSearchParams('engine=curated');
    mockSearchStore.query = 'zachowek';
    const view = renderPage();
    await waitFor(() => expect(curatedRadio()).toBeInTheDocument());
    const rerender = () =>
      view.rerender(
        <LanguageProvider initialLocale="en">
          <QueryClientProvider client={new QueryClient()}>
            <SearchPage />
          </QueryClientProvider>
        </LanguageProvider>
      );

    // Nothing searched yet: clearing the query touches nothing.
    mockSearchStore.query = '';
    rerender();
    expect(mockSearchStore.setSearchMetadata).not.toHaveBeenCalled();

    // Perform a search (Enter in the box), then clear the query.
    mockSearchStore.query = 'zachowek';
    rerender();
    await act(async () => {
      fireEvent.submit(screen.getByDisplayValue('zachowek').closest('form') as HTMLFormElement);
    });
    mockSearchStore.setSearchMetadata.mockClear();
    mockSearchStore.setError.mockClear();

    mockSearchStore.query = '';
    rerender();
    await waitFor(() => expect(mockSearchStore.setSearchMetadata).toHaveBeenCalledTimes(1));
    expect(mockSearchStore.setSearchMetadata).toHaveBeenCalledWith([], 0, false);
    expect(mockSearchStore.setError).toHaveBeenCalledWith(null);

    // The flag was reset: typing again and clearing again does nothing more.
    mockSearchStore.setSearchMetadata.mockClear();
    mockSearchStore.query = 'abc';
    rerender();
    mockSearchStore.query = '';
    rerender();
    expect(mockSearchStore.setSearchMetadata).not.toHaveBeenCalled();
  });
});
