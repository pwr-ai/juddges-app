import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  ExtractedDataFilterPanel,
  type FilterFieldConfig,
} from '@/components/filters/ExtractedDataFilters';

beforeAll(() => {
  global.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

const config: FilterFieldConfig = {
  field: 'court',
  type: 'string',
  filter_type: 'text_search',
  label: 'Court',
  order: 1,
  description: '',
};

function panel(filters: Record<string, string | undefined>, onFilterChange = jest.fn()) {
  return (
    <ExtractedDataFilterPanel filters={filters} onFilterChange={onFilterChange} filterConfigs={[config]} />
  );
}

describe('TextSearchFilter draft sync', () => {
  it('shows the committed value and re-syncs when it changes from outside', () => {
    const { rerender } = render(panel({ court: 'alpha' }));
    expect(screen.getByPlaceholderText(/search court/i)).toHaveValue('alpha');
    rerender(panel({ court: 'beta' }));
    expect(screen.getByPlaceholderText(/search court/i)).toHaveValue('beta');
    rerender(panel({}));
    expect(screen.getByPlaceholderText(/search court/i)).toHaveValue('');
  });

  it('keeps the user draft when the committed value is unchanged', async () => {
    const user = userEvent.setup();
    const { rerender } = render(panel({ court: 'alpha' }));
    await user.type(screen.getByPlaceholderText(/search court/i), 'xyz');
    rerender(panel({ court: 'alpha' }));
    expect(screen.getByPlaceholderText(/search court/i)).toHaveValue('alphaxyz');
  });
});
