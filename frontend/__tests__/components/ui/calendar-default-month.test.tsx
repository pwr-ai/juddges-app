import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Calendar } from '@/components/ui/calendar';

describe('ui/Calendar defaultMonth sync', () => {
  it('follows a changed defaultMonth prop', () => {
    const { rerender } = render(<Calendar defaultMonth={new Date(2024, 0, 15)} />);
    expect(screen.getByText(/January\s+2024/)).toBeInTheDocument();
    rerender(<Calendar defaultMonth={new Date(2025, 4, 10)} />);
    expect(screen.getByText(/May\s+2025/)).toBeInTheDocument();
  });

  it('keeps the navigated month when defaultMonth is dropped', () => {
    const { rerender } = render(<Calendar defaultMonth={new Date(2024, 0, 15)} />);
    rerender(<Calendar />);
    expect(screen.getByText(/January\s+2024/)).toBeInTheDocument();
  });

  it('re-syncs the year picker view to the displayed month', async () => {
    const user = userEvent.setup();
    const { container, rerender } = render(<Calendar defaultMonth={new Date(2024, 0, 15)} />);
    rerender(<Calendar defaultMonth={new Date(2031, 0, 15)} />);
    await user.click(screen.getByText(/January\s+2031/));
    expect(container.textContent).toContain('2031');
  });
});
