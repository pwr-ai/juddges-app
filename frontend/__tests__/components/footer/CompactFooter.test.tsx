import React from 'react';
import { render, screen } from '@testing-library/react';

const mockUseAuth = jest.fn();
jest.mock('@/contexts/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

// Real strings per language so assertions read what a user sees.
let mockLang: 'en' | 'pl' = 'en';
jest.mock('@/contexts/LanguageContext', () => {
  const { en } = jest.requireActual('@/lib/i18n/translations/en');
  const { pl } = jest.requireActual('@/lib/i18n/translations/pl');
  const resolve = (dict: unknown, key: string) =>
    key.split('.').reduce<unknown>((n, part) => (n as Record<string, unknown>)?.[part], dict);
  const t = (key: string) => resolve(mockLang === 'pl' ? pl : en, key) ?? key;
  return { useTranslation: () => ({ t }) };
});

import { CompactFooter } from '@/components/footer/CompactFooter';

const GATED = ['/help'];

describe('CompactFooter', () => {
  it('hides auth-gated links for guests', () => {
    mockUseAuth.mockReturnValue({ user: null, loading: false });
    const { container } = render(<CompactFooter />);

    for (const href of GATED) {
      expect(container.querySelector(`a[href="${href}"]`)).not.toBeInTheDocument();
    }
    expect(container.querySelector('a[href="/about"]')).toBeInTheDocument();
    expect(container.querySelector('a[href="/privacy"]')).toBeInTheDocument();
  });

  // B7: the comparison moved from the gated /dataset-comparison route to a
  // section of the public /use-cases page, so guests get the link too.
  it('links the dataset comparison section for guests', () => {
    mockUseAuth.mockReturnValue({ user: null, loading: false });
    const { container } = render(<CompactFooter />);

    expect(
      container.querySelector('a[href="/use-cases#dataset-comparison"]'),
    ).toBeInTheDocument();
    expect(container.querySelector('a[href="/dataset-comparison"]')).not.toBeInTheDocument();
  });

  // #578: /changelog is on the public route policy, so guests get the link.
  it('links the public changelog for guests', () => {
    mockLang = 'en';
    mockUseAuth.mockReturnValue({ user: null, loading: false });
    const { container } = render(<CompactFooter />);

    expect(container.querySelector('a[href="/changelog"]')).toBeInTheDocument();
  });

  it('shows auth-gated links for a signed-in user', () => {
    mockUseAuth.mockReturnValue({ user: { id: 'u1' }, loading: false });
    const { container } = render(<CompactFooter />);

    for (const href of GATED) {
      expect(container.querySelector(`a[href="${href}"]`)).toBeInTheDocument();
    }
  });

  it('keeps them while auth is loading, so signed-in users see no layout shift', () => {
    mockUseAuth.mockReturnValue({ user: null, loading: true });
    const { container } = render(<CompactFooter />);

    for (const href of GATED) {
      expect(container.querySelector(`a[href="${href}"]`)).toBeInTheDocument();
    }
  });

  it('wraps the link row with >=24px tap targets', () => {
    mockUseAuth.mockReturnValue({ user: { id: 'u1' }, loading: false });
    const { container } = render(<CompactFooter />);
    const link = container.querySelector('a[href="/about"]') as HTMLElement;

    expect(link.parentElement?.className).toContain('flex-wrap');
    expect(link.className).toContain('min-h-6');
  });

  // AC-4: footer links /blog and /onboarding, for everyone
  it('AC-4 links Blog and Getting started for guests', () => {
    mockLang = 'en';
    mockUseAuth.mockReturnValue({ user: null, loading: false });
    const { container } = render(<CompactFooter />);

    expect(container.querySelector('a[href="/blog"]')).toHaveTextContent('Blog');
    expect(container.querySelector('a[href="/onboarding"]')).toHaveTextContent('Getting started');
  });

  it('AC-4 links Blog and Getting started for signed-in users', () => {
    mockLang = 'en';
    mockUseAuth.mockReturnValue({ user: { id: 'u1' }, loading: false });
    const { container } = render(<CompactFooter />);

    expect(container.querySelector('a[href="/blog"]')).toBeInTheDocument();
    expect(container.querySelector('a[href="/onboarding"]')).toBeInTheDocument();
  });

  it('AC-4 localizes footer labels (no mixed EN/PL)', () => {
    mockLang = 'pl';
    mockUseAuth.mockReturnValue({ user: { id: 'u1' }, loading: false });
    render(<CompactFooter />);

    expect(screen.getByRole('link', { name: 'Pierwsze kroki' })).toHaveAttribute('href', '/onboarding');
    expect(screen.getByRole('link', { name: 'Pomoc' })).toHaveAttribute('href', '/help');
    expect(screen.getByRole('link', { name: 'Zespół' })).toHaveAttribute('href', '/team');
    mockLang = 'en';
  });
});
