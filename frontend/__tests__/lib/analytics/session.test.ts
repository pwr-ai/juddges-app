/**
 * @jest-environment jsdom
 */
import { startSessionTracking } from '@/lib/analytics/session';
import { track, flush } from '@/lib/analytics/track';

jest.mock('@/lib/analytics/track', () => ({ track: jest.fn(), flush: jest.fn() }));

const mockTrack = track as jest.MockedFunction<typeof track>;
const mockFlush = flush as jest.MockedFunction<typeof flush>;

describe('startSessionTracking', () => {
  const stops: Array<() => void> = [];
  beforeEach(() => {
    mockTrack.mockReset();
    mockFlush.mockReset();
    window.sessionStorage.clear();
    window.localStorage.clear();
    jest.useFakeTimers().setSystemTime(new Date('2026-11-30T10:00:00Z'));
  });
  afterEach(() => {
    stops.splice(0).forEach((stop) => stop());
    jest.useRealTimers();
  });

  it('first ever session fires session_started only', () => {
    const stop = startSessionTracking();
    expect(mockTrack.mock.calls.map((c) => c[0])).toEqual(['session_started']);
    stop();
  });

  it('does not fire session_started twice within one tab session', () => {
    startSessionTracking()();
    mockTrack.mockReset();
    startSessionTracking()();
    expect(mockTrack).not.toHaveBeenCalled();
  });

  it('fires return_session_started when last session was on an earlier day', () => {
    window.localStorage.setItem('juddges-last-session-day', '2026-11-28');
    startSessionTracking()();
    expect(mockTrack.mock.calls.map((c) => c[0])).toEqual([
      'session_started',
      'return_session_started',
    ]);
    expect(mockTrack).toHaveBeenLastCalledWith('return_session_started', {
      days_since_last: 2,
    });
  });

  it('does not fire return_session_started for a same-day revisit', () => {
    window.localStorage.setItem('juddges-last-session-day', '2026-11-30');
    startSessionTracking()();
    expect(mockTrack.mock.calls.map((c) => c[0])).toEqual(['session_started']);
  });

  it('fires session_ended with duration on pagehide and flushes after it', () => {
    stops.push(startSessionTracking());
    mockTrack.mockReset();
    jest.advanceTimersByTime(4000);
    window.dispatchEvent(new Event('pagehide'));
    expect(mockTrack).toHaveBeenCalledWith('session_ended', { duration_ms: 4000 });
    expect(mockFlush).toHaveBeenCalled();
  });

  it('measures duration from the tab-session start, across page loads', () => {
    startSessionTracking()(); // first page load at t=0
    jest.advanceTimersByTime(10000);
    stops.push(startSessionTracking()); // reload in the same tab
    mockTrack.mockReset();
    jest.advanceTimersByTime(5000);
    window.dispatchEvent(new Event('pagehide'));
    expect(mockTrack.mock.calls).toEqual([['session_ended', { duration_ms: 15000 }]]);
  });
});
