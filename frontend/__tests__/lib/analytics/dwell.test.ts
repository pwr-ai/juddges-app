/**
 * @jest-environment jsdom
 */
import { startDwell } from '@/lib/analytics/dwell';
import { track, flush } from '@/lib/analytics/track';

jest.mock('@/lib/analytics/track', () => ({ track: jest.fn(), flush: jest.fn() }));

const mockTrack = track as jest.MockedFunction<typeof track>;

describe('startDwell', () => {
  beforeEach(() => {
    mockTrack.mockReset();
    (flush as jest.Mock).mockReset();
    jest.useFakeTimers().setSystemTime(0);
  });
  afterEach(() => jest.useRealTimers());

  it('fires judgment_dwell_ended with the elapsed time when stopped (route change)', () => {
    const stop = startDwell('doc-1');
    jest.advanceTimersByTime(7500);
    stop();
    expect(mockTrack).toHaveBeenCalledWith('judgment_dwell_ended', {
      document_id: 'doc-1',
      dwell_ms: 7500,
    });
  });

  it('fires on pagehide and only once overall', () => {
    const stop = startDwell('doc-1');
    jest.advanceTimersByTime(1000);
    window.dispatchEvent(new Event('pagehide'));
    stop();
    window.dispatchEvent(new Event('pagehide'));
    expect(mockTrack).toHaveBeenCalledTimes(1);
    expect(mockTrack).toHaveBeenCalledWith('judgment_dwell_ended', {
      document_id: 'doc-1',
      dwell_ms: 1000,
    });
  });
});
