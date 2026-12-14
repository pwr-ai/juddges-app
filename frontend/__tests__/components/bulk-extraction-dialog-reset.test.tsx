import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BulkExtractionDialog } from '@/components/BulkExtractionDialog';
import type { ExtractionSchema } from '@/types/extraction_schemas';

jest.mock('@/lib/api', () => ({ submitBulkExtraction: jest.fn() }));
jest.mock('sonner', () => ({ toast: { error: jest.fn(), success: jest.fn() } }));

const schema = (id: string, name: string) =>
  ({ id, name, status: 'published', is_verified: false, description: null }) as unknown as ExtractionSchema;

const schemas = [schema('s1', 'alpha_schema'), schema('s2', 'beta_schema')];

function dialog(isOpen: boolean) {
  return (
    <BulkExtractionDialog
      isOpen={isOpen}
      onClose={jest.fn()}
      schemas={schemas}
      collectionId="c1"
      collectionName="Col"
      documentIds={['d1']}
      documentCount={1}
      language="pl"
    />
  );
}

const checkboxes = () => screen.getAllByRole('checkbox').filter((c) => c.getAttribute('aria-checked') !== null);

describe('BulkExtractionDialog reset on open', () => {
  it('clears the schema selection when reopened', async () => {
    const user = userEvent.setup();
    const { rerender } = render(dialog(true));
    await user.click(screen.getByText('Alpha schema'));
    expect(checkboxes().some((c) => c.getAttribute('aria-checked') === 'true')).toBe(true);

    rerender(dialog(false));
    rerender(dialog(true));
    expect(checkboxes().every((c) => c.getAttribute('aria-checked') === 'false')).toBe(true);
  });

  it('does not reset while staying open and parent re-renders', async () => {
    const user = userEvent.setup();
    const { rerender } = render(dialog(true));
    await user.click(screen.getByText('Alpha schema'));
    rerender(dialog(true));
    expect(checkboxes().some((c) => c.getAttribute('aria-checked') === 'true')).toBe(true);
  });
});
