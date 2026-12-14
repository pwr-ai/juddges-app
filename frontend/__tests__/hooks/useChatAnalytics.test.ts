/**
 * @jest-environment jsdom
 */
import { renderHook } from '@testing-library/react';
import {
  trackChatMessageSent,
  useChatAbandonTracking,
} from '@/hooks/useChatAnalytics';
import { track, flush } from '@/lib/analytics/track';

jest.mock('@/lib/analytics/track', () => ({ track: jest.fn(), flush: jest.fn() }));

const mockTrack = track as jest.MockedFunction<typeof track>;

beforeEach(() => {
  mockTrack.mockReset();
  (flush as jest.Mock).mockReset();
});

describe('trackChatMessageSent', () => {
  it('fires chat_started before chat_message_sent for the first message', () => {
    trackChatMessageSent(true, 12);
    expect(mockTrack.mock.calls).toEqual([
      ['chat_started'],
      ['chat_message_sent', { message_length: 12 }],
    ]);
  });

  it('fires only chat_message_sent for follow-ups', () => {
    trackChatMessageSent(false, 5);
    expect(mockTrack.mock.calls).toEqual([
      ['chat_message_sent', { message_length: 5 }],
    ]);
  });
});

describe('useChatAbandonTracking', () => {
  it('fires chat_abandoned_midstream on unmount while a response is streaming', () => {
    const { unmount } = renderHook(() => useChatAbandonTracking(true));
    unmount();
    expect(mockTrack).toHaveBeenCalledWith(
      'chat_abandoned_midstream',
      expect.objectContaining({ elapsed_ms: expect.any(Number) })
    );
  });

  it('fires on pagehide while streaming', () => {
    renderHook(() => useChatAbandonTracking(true));
    window.dispatchEvent(new Event('pagehide'));
    expect(mockTrack).toHaveBeenCalledWith(
      'chat_abandoned_midstream',
      expect.any(Object)
    );
  });

  it('does not fire when the response finished before unmount', () => {
    const { rerender, unmount } = renderHook(
      ({ s }) => useChatAbandonTracking(s),
      { initialProps: { s: true } }
    );
    rerender({ s: false });
    unmount();
    window.dispatchEvent(new Event('pagehide'));
    expect(mockTrack).not.toHaveBeenCalled();
  });
});
