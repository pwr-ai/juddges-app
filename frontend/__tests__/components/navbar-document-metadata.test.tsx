import React from 'react';
import { act, render, screen } from '@testing-library/react';
import { Navbar } from '@/components/navbar';

let mockParams: { id?: string } = { id: 'A' };
let mockUser: { id: string } | null = { id: 'u1' };

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), refresh: jest.fn(), back: jest.fn() }),
  usePathname: () => '/documents/' + (mockParams.id ?? ''),
  useParams: () => mockParams,
  useSearchParams: () => new URLSearchParams(),
}));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: mockUser }) }));
jest.mock('@/contexts/LanguageContext', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('@/contexts/CollectionDetailContext', () => ({
  useCollectionDetail: () => ({ collectionDetail: null, setCollectionDetail: jest.fn() }),
}));
jest.mock('@/components/ui/sidebar', () => ({ SidebarTrigger: () => null }));
jest.mock('@/lib/styles/components/save-to-collection-popover', () => ({ SaveToCollectionPopover: () => null }));
jest.mock('sonner', () => ({ toast: { error: jest.fn(), success: jest.fn() } }));

type Deferred = { resolve: (v: unknown) => void };
const pending: Record<string, Deferred> = {};

function respond(id: string, data: unknown) {
  return act(async () => {
    pending[id].resolve({ ok: true, json: () => Promise.resolve(data) });
  });
}

describe('Navbar document metadata', () => {
  beforeEach(() => {
    mockParams = { id: 'A' };
    mockUser = { id: 'u1' };
    global.fetch = jest.fn((url: string) => {
      const m = /\/api\/documents\/([^/]+)\/metadata/.exec(url);
      return new Promise((resolve) => {
        if (m) pending[m[1]] = { resolve };
        else resolve({ ok: false, json: () => Promise.resolve({}) });
      });
    }) as unknown as typeof fetch;
  });

  it('shows metadata once the fetch resolves', async () => {
    render(<Navbar />);
    expect(screen.queryByText('NR-A')).toBeNull();
    await respond('A', { document_id: 'A', document_number: 'NR-A' });
    expect(screen.getByText('NR-A')).toBeInTheDocument();
  });

  it('drops the previous document metadata immediately on navigation and ignores a late response for it', async () => {
    const { rerender } = render(<Navbar />);
    await respond('A', { document_id: 'A', document_number: 'NR-A' });
    expect(screen.getByText('NR-A')).toBeInTheDocument();

    mockParams = { id: 'B' };
    rerender(<Navbar />);
    expect(screen.queryByText('NR-A')).toBeNull();

    await respond('B', { document_id: 'B', document_number: 'NR-B' });
    expect(screen.getByText('NR-B')).toBeInTheDocument();
  });

  it('ignores a late response for a document that is no longer current', async () => {
    const { rerender } = render(<Navbar />);
    mockParams = { id: 'B' };
    rerender(<Navbar />);
    await respond('A', { document_id: 'A', document_number: 'NR-A' });
    expect(screen.queryByText('NR-A')).toBeNull();
    await respond('B', { document_id: 'B', document_number: 'NR-B' });
    expect(screen.getByText('NR-B')).toBeInTheDocument();
  });

  it('clears metadata when the user signs out', async () => {
    const { rerender } = render(<Navbar />);
    await respond('A', { document_id: 'A', document_number: 'NR-A' });
    mockUser = null;
    rerender(<Navbar />);
    expect(screen.queryByText('NR-A')).toBeNull();
  });
});
