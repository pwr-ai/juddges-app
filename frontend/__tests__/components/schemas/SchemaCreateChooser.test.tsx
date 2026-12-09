import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

jest.mock('@/contexts/LanguageContext', () => {
  const { en } = jest.requireActual('@/lib/i18n/translations/en');
  const t = (key: string) =>
    key.split('.').reduce<unknown>((n, part) => (n as Record<string, unknown>)?.[part], en) ?? key;
  return { useTranslation: () => ({ t }) };
});

// SchemaCreateChooser is created by #536; the import fails until then.
import { SchemaCreateChooser } from '@/components/schemas/SchemaCreateChooser';

describe('SchemaCreateChooser', () => {
  // AC-5
  it('AC-5 renders no dialog while closed', () => {
    render(<SchemaCreateChooser open={false} onOpenChange={jest.fn()} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('AC-5 shows both creation paths when open', () => {
    render(<SchemaCreateChooser open onOpenChange={jest.fn()} />);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('How do you want to build it?')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Visual Studio/ })).toHaveAttribute('href', '/schema-chat');
    expect(screen.getByRole('link', { name: /AI Assistant/ })).toHaveAttribute(
      'href',
      '/schema-chat?mode=assistant',
    );
  });

  it('AC-5 offers the base schema as a secondary link', () => {
    render(<SchemaCreateChooser open onOpenChange={jest.fn()} />);
    expect(screen.getByRole('link', { name: 'Or start from the base schema' })).toHaveAttribute(
      'href',
      '/schemas/base',
    );
  });

  it('AC-5 closes on Escape', async () => {
    const onOpenChange = jest.fn();
    render(<SchemaCreateChooser open onOpenChange={onOpenChange} />);
    await userEvent.setup().keyboard('{Escape}');
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
