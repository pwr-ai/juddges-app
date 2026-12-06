/**
 * AC-2 / AC-5 (#539): actionable chat messages for OpenAI rate limit / quota.
 */
jest.mock('@/lib/supabase/client', () => ({ createClient: jest.fn() }));
jest.mock('@/lib/logger', () => ({
  __esModule: true,
  default: {
    child: jest.fn(() => ({ info: jest.fn(), debug: jest.fn(), error: jest.fn(), warn: jest.fn() })),
  },
}));
jest.mock('@/lib/analytics/track', () => ({ track: jest.fn() }));
jest.mock('@/hooks/useChatAnalytics', () => ({
  trackChatMessageSent: jest.fn(),
  useChatAbandonTracking: jest.fn(),
}));
jest.mock('@/lib/api', () => ({ streamChatQuestion: jest.fn() }));

import * as chatLogic from '@/hooks/useChatLogic';

type Fn = (e: Error, ctx?: 'send' | 'edit' | 'regenerate') => string;

function withCode(message: string, code: string, status?: number): Error {
  return Object.assign(new Error(message), { code, status });
}

function fn(): Fn {
  const f = (chatLogic as Record<string, unknown>).getUserFriendlyErrorMessage;
  expect(typeof f).toBe('function');
  return f as Fn;
}

describe('getUserFriendlyErrorMessage', () => {
  it('AC-2 explains an LLM rate limit as busy, retry later', () => {
    expect(fn()(withCode('x', 'LLM_RATE_LIMITED', 429))).toMatch(/busy right now/i);
  });

  it('AC-2 explains exhausted quota and points to search', () => {
    expect(fn()(withCode('x', 'LLM_QUOTA_EXCEEDED', 503))).toMatch(/usage limit reached/i);
  });

  it('AC-2 keeps the server-provided message for the per-user budget limit', () => {
    const msg = 'You have used your 20 AI requests this hour.';
    expect(fn()(withCode(msg, 'LLM_RATE_LIMIT_EXCEEDED', 429))).toContain(msg);
    expect(fn()(withCode(msg, 'RATE_LIMIT_EXCEEDED', 429))).toContain(msg);
  });

  it('AC-2 leaves the generic 500 copy unchanged', () => {
    expect(fn()(new Error('API error: 500'))).toMatch(/technical difficulties/i);
  });
});
