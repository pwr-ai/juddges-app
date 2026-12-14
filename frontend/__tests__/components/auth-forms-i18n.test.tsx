/**
 * @jest-environment jsdom
 *
 * The auth forms must render every user-visible string through the `auth.*`
 * i18n namespace: under the Polish locale no English copy may remain.
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LanguageProvider } from '@/contexts/LanguageContext';
import { SignUpForm } from '@/components/sign-up-form';
import { LoginFormEnhanced } from '@/components/login-form-enhanced';
import { ForgotPasswordForm } from '@/components/forgot-password-form';
import { UpdatePasswordForm } from '@/components/update-password-form';

const mockSignIn = jest.fn();
const mockReset = jest.fn();
const mockUpdateUser = jest.fn();

jest.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    auth: {
      signInWithPassword: (...args: unknown[]) => mockSignIn(...args),
      resetPasswordForEmail: (...args: unknown[]) => mockReset(...args),
      updateUser: (...args: unknown[]) => mockUpdateUser(...args),
    },
  }),
}));

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), refresh: jest.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

function renderPl(ui: React.ReactElement) {
  return render(<LanguageProvider initialLocale="pl">{ui}</LanguageProvider>);
}

// Radix Checkbox (login form) measures itself with ResizeObserver.
beforeAll(() => {
  global.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

describe('auth forms under the pl locale', () => {
  afterEach(() => jest.resetAllMocks());

  it('sign-up form is fully Polish, including the password-mismatch error', async () => {
    const user = userEvent.setup();
    renderPl(<SignUpForm />);

    expect(screen.getByRole('heading', { name: 'Zarejestruj się' })).toBeInTheDocument();
    expect(screen.getByText('Utwórz nowe konto')).toBeInTheDocument();
    expect(screen.getByLabelText('Kod zaproszenia')).toBeInTheDocument();
    expect(screen.getByLabelText('Hasło')).toBeInTheDocument();
    expect(screen.getByLabelText('Powtórz hasło')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Zaloguj się' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Regulamin' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Polityka prywatności' })).toBeInTheDocument();

    await user.type(screen.getByLabelText('Kod zaproszenia'), 'PILOT-2026');
    await user.type(screen.getByLabelText('Email'), 'a@example.org');
    await user.type(screen.getByLabelText('Hasło'), 'correct horse battery');
    await user.type(screen.getByLabelText('Powtórz hasło'), 'different horse battery');
    await user.click(screen.getByRole('button', { name: 'Zarejestruj się' }));

    expect(
      await screen.findByText(
        'Hasła nie są zgodne — wpisz je ponownie, aby oba pola były identyczne.'
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(/sign up|password|invite code/i)).not.toBeInTheDocument();
  });

  it('sign-up form reports a too-short password in Polish', async () => {
    const user = userEvent.setup();
    renderPl(<SignUpForm />);
    await user.type(screen.getByLabelText('Hasło'), 'krotkie');
    await user.tab();
    expect(
      await screen.findByText('Hasło musi mieć co najmniej 12 znaków')
    ).toBeInTheDocument();
  });

  it('login form is fully Polish, including the bad-credentials error', async () => {
    const user = userEvent.setup();
    mockSignIn.mockResolvedValue({
      error: Object.assign(new Error('Invalid login credentials'), {
        code: 'invalid_credentials',
      }),
      data: {},
    });
    renderPl(<LoginFormEnhanced />);

    expect(screen.getByText('Witaj ponownie')).toBeInTheDocument();
    expect(screen.getByLabelText('Adres email')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Nie pamiętasz hasła?' })).toBeInTheDocument();
    expect(screen.getByLabelText('Zapamiętaj mnie na 30 dni')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Zarejestruj się' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Polityka prywatności' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Regulamin' })).toBeInTheDocument();
    expect(screen.getByText('Zgodność z RODO')).toBeInTheDocument();

    await user.click(screen.getByLabelText('Hasło'));
    await user.tab();
    expect(await screen.findByText('Hasło jest wymagane')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Adres email'), 'a@example.org');
    await user.type(screen.getByLabelText('Hasło'), 'whatever');
    await user.click(screen.getByRole('button', { name: 'Zaloguj się' }));
    expect(await screen.findByText('Nieprawidłowy email lub hasło')).toBeInTheDocument();
    expect(screen.queryByText(/sign in|welcome back|forgot password/i)).not.toBeInTheDocument();
  });

  it('forgot-password form is fully Polish', async () => {
    const user = userEvent.setup();
    renderPl(<ForgotPasswordForm />);

    expect(screen.getByText('Zresetuj hasło')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Zaloguj się' })).toBeInTheDocument();
    await user.type(screen.getByLabelText('Email'), 'nie-email');
    await user.tab();
    expect(await screen.findByText('Podaj prawidłowy adres email')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Wyślij link resetujący' })).toBeInTheDocument();
  });

  it('forgot-password success state is Polish', async () => {
    const user = userEvent.setup();
    mockReset.mockResolvedValue({ error: null });
    renderPl(<ForgotPasswordForm />);
    await user.type(screen.getByLabelText('Email'), 'a@example.org');
    await user.click(screen.getByRole('button', { name: 'Wyślij link resetujący' }));
    expect(await screen.findByText('Sprawdź swoją skrzynkę')).toBeInTheDocument();
  });

  it('update-password form is fully Polish', async () => {
    const user = userEvent.setup();
    renderPl(<UpdatePasswordForm />);

    expect(screen.getByText('Zresetuj hasło')).toBeInTheDocument();
    expect(screen.getByLabelText('Nowe hasło')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Zapisz nowe hasło' })).toBeInTheDocument();
    await user.type(screen.getByLabelText('Nowe hasło'), 'abc');
    await user.tab();
    expect(
      await screen.findByText('Hasło musi mieć co najmniej 6 znaków')
    ).toBeInTheDocument();
  });
});
