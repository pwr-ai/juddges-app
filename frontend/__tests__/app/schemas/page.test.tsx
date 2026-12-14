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
