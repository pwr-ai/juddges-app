import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mockPush = jest.fn();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: jest.fn(), prefetch: jest.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/schemas',
}));
jest.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', email: 'a@b.c' }, loading: false }),
}));
jest.mock('@/contexts/LanguageContext', () => {
  const { en } = jest.requireActual('@/lib/i18n/translations/en');
  const t = (key: string) =>
    key.split('.').reduce<unknown>((n, part) => (n as Record<string, unknown>)?.[part], en) ?? key;
  return { useTranslation: () => ({ t }) };
});

import SchemasPage from '@/app/schemas/page';

describe('/schemas create entry point', () => {
  beforeEach(() => {
    mockPush.mockClear();
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => [],
    }) as unknown as typeof fetch;
  });

  // AC-5: one entry point offering a choice instead of a direct push
  it('AC-5 opens the chooser instead of navigating straight to /schema-chat', async () => {
    render(<SchemasPage />);
    const buttons = await screen.findAllByRole('button', { name: /add schema/i });
    await userEvent.setup().click(buttons[0]);

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    await waitFor(() => expect(mockPush).not.toHaveBeenCalledWith('/schema-chat'));
  });
});

describe('/schemas list behaviour', () => {
  const makeSchemas = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      id: `s${i}`,
      name: `Schema ${i}`,
      description: '',
      text: { type: 'object', properties: {} },
      status: 'published',
      is_verified: false,
      user_id: 'u1',
      created_at: '2024-01-01T00:00:00Z',
      updated_at: `2024-01-${String((i % 28) + 1).padStart(2, '0')}T00:00:00Z`,
    }));

  it('fetches schemas and stats once on mount', async () => {
    const fetchMock = jest.fn(async (url: string) => ({
      ok: true,
      json: async () => (url === '/api/schemas' ? makeSchemas(2) : {}),
    }));
    global.fetch = fetchMock as unknown as typeof fetch;
    render(<SchemasPage />);
    await screen.findAllByRole('button', { name: /add schema/i });
    expect(fetchMock.mock.calls.map((c) => c[0]).sort()).toEqual(['/api/schemas', '/api/schemas/stats']);
  });

  it('resets to page 1 when the tab changes', async () => {
    global.fetch = jest.fn(async (url: string) => ({
      ok: true,
      json: async () => (url === '/api/schemas' ? makeSchemas(20) : {}),
    })) as unknown as typeof fetch;
    render(<SchemasPage />);
    const user = userEvent.setup();
    const next = await screen.findByRole('button', { name: 'Next page' });
    expect(screen.getByRole('button', { name: 'Previous page' })).toBeDisabled();
    await user.click(next);
    expect(screen.getByRole('button', { name: 'Previous page' })).not.toBeDisabled();

    await user.click(screen.getByRole('tab', { name: 'My Schemas' }));
    expect(screen.getByRole('button', { name: 'Previous page' })).toBeDisabled();
  });

  it('retry shows the loader and refetches schemas', async () => {
    let fail = true;
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const fetchMock = jest.fn(async (url: string) => {
      if (url === '/api/schemas') {
        if (fail) return { ok: false, json: async () => ({}) };
        await gate;
        return { ok: true, json: async () => makeSchemas(1) };
      }
      return { ok: true, json: async () => ({}) };
    });
    global.fetch = fetchMock as unknown as typeof fetch;
    render(<SchemasPage />);
    const retry = await screen.findByRole('button', { name: /retry|try again/i });
    fail = false;
    await userEvent.setup().click(retry);
    expect(screen.getByText('Loading schemas...')).toBeInTheDocument();
    release();
    await waitFor(() => expect(screen.queryByText('Loading schemas...')).not.toBeInTheDocument());
    expect(fetchMock.mock.calls.filter((c) => c[0] === '/api/schemas')).toHaveLength(2);
  });
});
