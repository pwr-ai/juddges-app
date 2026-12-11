import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import CollectionDocumentsTable from '@/components/collection-documents-table';
import type { SearchDocument } from '@/types/search';

jest.mock('sonner', () => ({ toast: { error: jest.fn(), success: jest.fn() } }));
jest.mock('@/lib/analytics/track', () => ({ track: jest.fn() }));

const docs = [{ document_id: 'd1', title: 'T' }] as unknown as SearchDocument[];
const KEY = (name: string) => `collection-export-preset:${name}`;

async function checkedPreset(): Promise<string | undefined> {
  await userEvent.setup().click(screen.getByRole('button', { name: /export/i }));
  return screen.getAllByRole('menuitemradio').find((i) => i.getAttribute('aria-checked') === 'true')?.textContent ?? undefined;
}

describe('CollectionDocumentsTable preset persistence', () => {
  beforeEach(() => window.localStorage.clear());

  it('reads the stored preset for the collection', async () => {
    window.localStorage.setItem(KEY('A'), 'research');
    render(<CollectionDocumentsTable documents={docs} collectionName="A" />);
    expect(await checkedPreset()).toMatch(/research/i);
  });

  it('shows the default preset (not the previous collection\'s) when switching to a collection with none stored', async () => {
    window.localStorage.setItem(KEY('A'), 'research');
    const { rerender } = render(<CollectionDocumentsTable documents={docs} collectionName="A" />);
    rerender(<CollectionDocumentsTable documents={docs} collectionName="B" />);
    expect(await checkedPreset()).toMatch(/default|standard/i);
  });

  it('persists a chosen preset to localStorage and reflects it', async () => {
    const user = userEvent.setup();
    render(<CollectionDocumentsTable documents={docs} collectionName="A" />);
    await user.click(screen.getByRole('button', { name: /export/i }));
    const radios = screen.getAllByRole('menuitemradio');
    await user.click(radios[radios.length - 1]);
    const stored = window.localStorage.getItem(KEY('A'));
    expect(stored).not.toBeNull();
    expect(stored).not.toBe('default');
  });
});
