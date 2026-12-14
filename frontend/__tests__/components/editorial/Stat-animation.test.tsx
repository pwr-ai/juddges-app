import React from 'react';
import { act, render } from '@testing-library/react';
import { Stat } from '@/components/editorial/Stat';

jest.mock('framer-motion', () => ({
  motion: {
    div: ({ children, className }: { children: React.ReactNode; className?: string }) =>
      React.createElement('div', { className }, children),
  },
  useInView: () => true,
}));

function setReducedMotion(matches: boolean) {
  window.matchMedia = jest.fn().mockImplementation((query: string) => ({
    matches,
    media: query,
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
  })) as unknown as typeof window.matchMedia;
}

describe('Stat tween', () => {
  let now = 0;
  let frames: Array<(t: number) => void> = [];

  beforeEach(() => {
    now = 0;
    frames = [];
    jest.spyOn(performance, 'now').mockImplementation(() => now);
    jest.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      frames.push(cb);
      return frames.length;
    });
    jest.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
    setReducedMotion(false);
  });
  afterEach(() => jest.restoreAllMocks());

  function runFrame(t: number) {
    now = t;
    const cbs = frames;
    frames = [];
    act(() => cbs.forEach((cb) => cb(t)));
  }

  it('tweens from 0 up to the final formatted value', () => {
    const { container } = render(<Stat value={2000} label="x" />);
    expect(container.textContent).toContain('2K'); // before first frame: final value
    runFrame(0);
    expect(container.textContent).toContain('0');
    expect(container.textContent).not.toContain('2K');
    runFrame(900);
    expect(container.textContent).not.toContain('2K');
    runFrame(1800);
    expect(container.textContent).toContain('2K');
  });

  it('jumps straight to the final value under reduced motion and schedules no frames', () => {
    setReducedMotion(true);
    const { container } = render(<Stat value={2000} label="x" />);
    expect(container.textContent).toContain('2K');
    expect(frames).toHaveLength(0);
  });

  it('shows the new value immediately when value changes, never a stale frame of the old target', () => {
    const { container, rerender } = render(<Stat value={2000} label="x" />);
    runFrame(0);
    runFrame(900);
    rerender(<Stat value={5000} label="x" />);
    expect(container.textContent).toContain('5K');
    expect(container.textContent).not.toMatch(/\b[01]\b/);
  });

  it('follows value changes when static', () => {
    const { container, rerender } = render(<Stat static value={2000} label="x" />);
    expect(container.textContent).toContain('2K');
    rerender(<Stat static value={7000} label="x" />);
    expect(container.textContent).toContain('7K');
    expect(frames).toHaveLength(0);
  });
});
