/**
 * Components in lib/styles cleared of set-state-in-effect (#605): state that
 * mirrored props is derived, resets happen in the event handler.
 *
 * @jest-environment jsdom
 */

import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';

import { Calendar } from '@/lib/styles/components/calendar';
import {
  EditorialTabs,
  EditorialTabsContent,
  EditorialTabsList,
  EditorialTabsTrigger,
} from '@/lib/styles/components/editorial-tabs';
import { SearchableDropdownButton } from '@/lib/styles/components/searchable-dropdown-button';

beforeAll(() => {
  global.ResizeObserver = class {
    observe = jest.fn();
    unobserve = jest.fn();
    disconnect = jest.fn();
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView = jest.fn();
});

describe('EditorialTabs', () => {
  const tabs = (props: React.ComponentProps<typeof EditorialTabs>) => (
    <EditorialTabs {...props}>
      <EditorialTabsList>
        <EditorialTabsTrigger value="a">A</EditorialTabsTrigger>
        <EditorialTabsTrigger value="b">B</EditorialTabsTrigger>
      </EditorialTabsList>
      <EditorialTabsContent value="a">content-a</EditorialTabsContent>
      <EditorialTabsContent value="b">content-b</EditorialTabsContent>
    </EditorialTabs>
  );

  it('follows the controlled value in the same render', () => {
    const { rerender } = render(tabs({ value: 'a' }));
    expect(screen.getByRole('tab', { name: 'A' })).toHaveAttribute('aria-selected', 'true');
    rerender(tabs({ value: 'b' }));
    expect(screen.getByRole('tab', { name: 'B' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('content-b')).toBeInTheDocument();
  });

  it('tracks selection itself when uncontrolled', () => {
    render(tabs({ defaultValue: 'a' }));
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'B' }));
    expect(screen.getByRole('tab', { name: 'B' })).toHaveAttribute('aria-selected', 'true');
  });
});

describe('SearchableDropdownButton', () => {
  const options = [
    { value: 'x', label: 'Alpha' },
    { value: 'y', label: 'Beta' },
  ];

  const open = () => {
    const trigger = screen.getByRole('button');
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
    fireEvent.keyDown(trigger, { key: 'Enter' });
  };

  it('clears the search query when it closes and reopens', () => {
    render(<SearchableDropdownButton icon={null} label="Pick" options={options} />);
    open();
    const input = screen.getByPlaceholderText('Search...');
    fireEvent.change(input, { target: { value: 'bet' } });
    expect(screen.queryByText('Alpha')).not.toBeInTheDocument();
    fireEvent.keyDown(input, { key: 'Escape' });
    open();
    expect(screen.getByPlaceholderText('Search...')).toHaveValue('');
    expect(screen.getByText('Alpha')).toBeInTheDocument();
  });
});

describe('Calendar', () => {
  it('moves to the new month when the selected date prop changes', () => {
    const { rerender } = render(<Calendar mode="single" selected={new Date(2024, 0, 15)} />);
    expect(document.body.textContent).toMatch(/January\s*2024|Jan\w*\s*2024/);
    rerender(<Calendar mode="single" selected={new Date(2025, 5, 10)} />);
    expect(document.body.textContent).toMatch(/June\s*2025|Jun\w*\s*2025/);
  });

  it('moves to defaultMonth when selection is cleared', () => {
    const { rerender } = render(<Calendar mode="single" selected={new Date(2024, 0, 15)} />);
    rerender(<Calendar mode="single" selected={undefined} defaultMonth={new Date(2023, 2, 1)} />);
    expect(document.body.textContent).toMatch(/March\s*2023|Mar\w*\s*2023/);
  });

  it('does not reset the month when unrelated props rerender', () => {
    const selected = new Date(2024, 0, 15);
    const { rerender } = render(<Calendar mode="single" selected={selected} />);
    fireEvent.click(screen.getByRole('button', { name: 'Next month' }));
    expect(document.body.textContent).toMatch(/February\s*2024|Feb\w*\s*2024/);
    rerender(<Calendar mode="single" selected={selected} className="x" />);
    expect(document.body.textContent).toMatch(/February\s*2024|Feb\w*\s*2024/);
  });
});
