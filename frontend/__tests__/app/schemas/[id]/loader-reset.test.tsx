/** @jest-environment jsdom */

import React from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';

jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock('@/app/schemas/[id]/client', () => ({
  __esModule: true,
  default: ({ initialSchema }: { initialSchema: { id: string } }) => (
    <div data-testid="detail">{initialSchema.id}</div>
  ),
}));
jest.mock('@/lib/schemas/detail-transport', () => ({
  normalizeExtractionSchema: (p: unknown) => p,
}));

import SchemaDetailLoader from '@/app/schemas/[id]/loader';

interface Deferred {
  url: string;
  resolve: (v: unknown) => void;
}

describe('SchemaDetailLoader', () => {
  let pending: Deferred[];
  beforeEach(() => {
    pending = [];
    global.fetch = jest.fn((url: string) => {
      return new Promise((resolve) => pending.push({ url, resolve }));
    }) as unknown as typeof fetch;
  });

  const ok = (id: string) => ({ ok: true, status: 200, json: async () => ({ id }) });

  it('shows the loader, then the schema', async () => {
    render(<SchemaDetailLoader schemaId="a" />);
    expect(screen.getByRole('status', { name: 'Loading schema' })).toBeInTheDocument();
    expect(global.fetch).toHaveBeenCalledTimes(1);
    await act(async () => pending[0].resolve(ok('a')));
    expect(await screen.findByTestId('detail')).toHaveTextContent('a');
  });

  it('resets to the loader and refetches when schemaId changes', async () => {
    const { rerender } = render(<SchemaDetailLoader schemaId="a" />);
    await act(async () => pending[0].resolve(ok('a')));
    await screen.findByTestId('detail');

    rerender(<SchemaDetailLoader schemaId="b" />);
    expect(screen.queryByTestId('detail')).not.toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Loading schema' })).toBeInTheDocument();
    expect(global.fetch).toHaveBeenCalledTimes(2);
    expect(pending[1].url).toContain('/api/schemas/b');

    await act(async () => pending[1].resolve(ok('b')));
    expect(await screen.findByTestId('detail')).toHaveTextContent('b');
  });

  it('clears a failure when schemaId changes', async () => {
    const { rerender } = render(<SchemaDetailLoader schemaId="a" />);
    await act(async () => pending[0].resolve({ ok: false, status: 404, json: async () => ({}) }));
    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());

    rerender(<SchemaDetailLoader schemaId="b" />);
    expect(screen.getByRole('status', { name: 'Loading schema' })).toBeInTheDocument();
  });

  it('ignores a late response for a previous schemaId', async () => {
    const { rerender } = render(<SchemaDetailLoader schemaId="a" />);
    rerender(<SchemaDetailLoader schemaId="b" />);
    await act(async () => pending[0].resolve(ok('a')));
    expect(screen.queryByTestId('detail')).not.toBeInTheDocument();
    await act(async () => pending[1].resolve(ok('b')));
    expect(await screen.findByTestId('detail')).toHaveTextContent('b');
  });
});
