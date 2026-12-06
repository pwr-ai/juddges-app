/**
 * AC-2 / AC-5 (#539): streamChatQuestion must not end an errored stream as an
 * empty successful answer, and must expose the backend error code.
 */
import { streamChatQuestion } from '@/lib/api/chat';

function sse(frames: string): Response {
  const enc = new TextEncoder();
  const body = new ReadableStream({
    start(c) {
      c.enqueue(enc.encode(frames));
      c.close();
    },
  });
  return new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
}

describe('streamChatQuestion — error handling', () => {
  beforeEach(() => {
    global.fetch = jest.fn();
  });

  it('AC-2 reports an SSE error event via onError and never calls onComplete', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(
      sse('event: error\ndata: {"status_code":500,"message":"Internal Server Error"}\n\n'),
    );
    const onError = jest.fn();
    const onComplete = jest.fn();

    await streamChatQuestion(
      { question: 'q' } as never,
      { onToken: jest.fn(), onComplete, onError },
    );

    expect(onError).toHaveBeenCalledTimes(1);
    const err = onError.mock.calls[0][0] as Error & { status?: number; code?: string };
    expect(err.status).toBe(500);
    expect(err.code).toBe('STREAM_ERROR');
    expect(onComplete).not.toHaveBeenCalled();
  });

  it('AC-2 copies the backend error code onto the thrown error for non-OK responses', async () => {
    (global.fetch as jest.Mock).mockResolvedValue(
      new Response(JSON.stringify({ detail: { code: 'LLM_RATE_LIMITED', message: 'busy' } }), {
        status: 429,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    const onError = jest.fn();

    await streamChatQuestion(
      { question: 'q' } as never,
      { onToken: jest.fn(), onComplete: jest.fn(), onError },
    );

    const err = onError.mock.calls[0][0] as Error & { status?: number; code?: string };
    expect(err.status).toBe(429);
    expect(err.code).toBe('LLM_RATE_LIMITED');
  });
});
