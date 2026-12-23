/** @jest-environment jsdom */

import React from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

let mockLocale = 'en';
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn() }),
}));
jest.mock('@/contexts/LanguageContext', () => ({
  useTranslation: () => ({ locale: mockLocale }),
}));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

import BaseSchemaPage from '@/app/schemas/base/page';

const definition = (over: Record<string, unknown> = {}) => ({
  schema_key: 'base',
  default_locale: 'en',
  available_locales: ['en', 'pl'],
  schemas: {
    en: { type: 'object', properties: { a: { type: 'string' } }, required: ['a'] },
    pl: { type: 'object', properties: { b: { type: 'string' } }, required: [] },
  },
  ...over,
});

const okResponse = (body: unknown) => ({ ok: true, json: async () => body });

const isActive = (name: string) =>
  screen.getByRole('button', { name }).getAttribute('aria-pressed') === 'true';

describe('/schemas/base page', () => {
  beforeEach(() => {
    mockLocale = 'en';
  });

  it('fetches the definition once on mount and shows the loader first', async () => {
    const fetchMock = jest.fn().mockResolvedValue(okResponse(definition()));
    global.fetch = fetchMock as unknown as typeof fetch;
    render(<BaseSchemaPage />);
    expect(screen.getByText('Loading base schema')).toBeInTheDocument();
    await screen.findByRole('button', { name: 'English' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('starts on the app locale', async () => {
    mockLocale = 'pl';
    global.fetch = jest.fn().mockResolvedValue(okResponse(definition())) as unknown as typeof fetch;
    render(<BaseSchemaPage />);
    await screen.findByRole('button', { name: 'Polish' });
    expect(isActive('Polish')).toBe(true);
    expect(isActive('English')).toBe(false);
  });

  it('follows app locale changes and lets the user override', async () => {
    global.fetch = jest.fn().mockResolvedValue(okResponse(definition())) as unknown as typeof fetch;
    const { rerender } = render(<BaseSchemaPage />);
    await screen.findByRole('button', { name: 'English' });
    expect(isActive('English')).toBe(true);

    await userEvent.setup().click(screen.getByRole('button', { name: 'Polish' }));
    expect(isActive('Polish')).toBe(true);

    mockLocale = 'pl';
    rerender(<BaseSchemaPage />);
    expect(isActive('Polish')).toBe(true);
    mockLocale = 'en';
    rerender(<BaseSchemaPage />);
    expect(isActive('English')).toBe(true);
  });

  it('falls back to the default locale when the selected one is unavailable', async () => {
    mockLocale = 'pl';
    global.fetch = jest.fn().mockResolvedValue(
      okResponse(
        definition({
          available_locales: ['en'],
          schemas: { en: { type: 'object', properties: {}, required: [] } },
        })
      )
    ) as unknown as typeof fetch;
    render(<BaseSchemaPage />);
    await screen.findByRole('button', { name: 'English' });
    expect(isActive('English')).toBe(true);
    expect(isActive('Polish')).toBe(false);
  });

  it('retry shows the loader again and refetches', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({ ok: false, json: async () => ({}) })
      .mockResolvedValueOnce(okResponse(definition()));
    global.fetch = fetchMock as unknown as typeof fetch;
    render(<BaseSchemaPage />);
    const retry = await screen.findByRole('button', { name: /retry|try again/i });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    let resolve!: (v: unknown) => void;
    fetchMock.mockReset();
    fetchMock.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    await userEvent.setup().click(retry);
    expect(screen.getByText('Loading base schema')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await act(async () => resolve(okResponse(definition())));
    await waitFor(() => expect(screen.getByRole('button', { name: 'English' })).toBeInTheDocument());
  });
});
