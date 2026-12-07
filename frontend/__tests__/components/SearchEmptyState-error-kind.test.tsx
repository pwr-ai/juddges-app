/**
 * @jest-environment jsdom
 */

// Issue #539 — SearchEmptyState degraded-search copy keyed on errorKind.

import { render, screen } from '@testing-library/react';
import { SearchEmptyState } from '@/lib/styles/components/search/SearchEmptyState';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn() }),
}));

const base = { error: true, query: 'q', lastSearchMode: null, onBack: jest.fn() } as const;

describe('SearchEmptyState errorKind (#539)', () => {
  it('AC-1: search_unavailable shows the degraded copy', () => {
    render(<SearchEmptyState {...base} errorKind="search_unavailable" />);
    expect(screen.getByText('Search is temporarily degraded')).toBeInTheDocument();
    expect(screen.getByText(/try removing filters or retry in a minute/i)).toBeInTheDocument();
  });

  it('AC-1: search_unavailable:untranslatable_filter shows the filter-specific copy', () => {
    render(<SearchEmptyState {...base} errorKind="search_unavailable:untranslatable_filter" />);
    expect(screen.getByText(/cannot apply some of your filters/i)).toBeInTheDocument();
  });

  it('AC-1: search_unavailable:backend_unavailable uses the generic degraded copy', () => {
    render(<SearchEmptyState {...base} errorKind="search_unavailable:backend_unavailable" />);
    expect(screen.getByText('Search is temporarily degraded')).toBeInTheDocument();
    expect(screen.queryByText(/cannot apply some of your filters/i)).not.toBeInTheDocument();
  });

  it('AC-1: search_error keeps the generic error copy', () => {
    render(<SearchEmptyState {...base} errorKind="search_error" />);
    expect(screen.getByText('Search Error')).toBeInTheDocument();
  });

  it('AC-1: no errorKind keeps the generic error copy', () => {
    render(<SearchEmptyState {...base} />);
    expect(screen.getByText('Search Error')).toBeInTheDocument();
  });
});
