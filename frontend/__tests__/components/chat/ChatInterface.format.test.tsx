/**
 * The response-format dropdown value is derived from the chat context
 * (no mirrored local state) - #605.
 *
 * @jest-environment jsdom
 */

import React from 'react';
import { render } from '@testing-library/react';

import { ChatInterface } from '@/lib/styles/components/chat/chat-interface';

let mockFormat = 'adaptive';
const mockSetResponseFormat = jest.fn();
const mockToolsSeen: any[] = [];

jest.mock('@/contexts/ChatContext', () => ({
  useChatContext: () => ({
    messages: [],
    isLoading: false,
    fragments: [],
    messagesEndRef: { current: null },
    handleSendMessage: jest.fn(),
    stopGeneration: jest.fn(),
    responseFormat: mockFormat,
    setResponseFormat: mockSetResponseFormat,
    handleRegenerateMessage: jest.fn(),
    handleEditMessage: jest.fn(),
    chatId: null,
    isLoadingChat: false,
    forkChat: jest.fn(),
  }),
}));

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn() }),
  usePathname: () => '/chat',
}));

jest.mock('@/lib/styles/components/chat/chat-input', () => ({
  ChatInput: ({ tools }: { tools: any[] }) => {
    mockToolsSeen.push(tools[0]);
    return null;
  },
}));

describe('ChatInterface response format', () => {
  beforeEach(() => {
    mockToolsSeen.length = 0;
    mockFormat = 'adaptive';
  });

  it('shows the context value on the first render and follows later changes', () => {
    mockFormat = 'short';
    const { rerender } = render(<ChatInterface />);
    expect(mockToolsSeen[0].value).toBe('short');
    mockFormat = 'detailed';
    mockToolsSeen.length = 0;
    rerender(<ChatInterface />);
    // every render after the change already shows the new value (no stale pass)
    expect(mockToolsSeen.length).toBeGreaterThan(0);
    expect(mockToolsSeen.map((t) => t.value)).toEqual(mockToolsSeen.map(() => 'detailed'));
  });

  it('writes selection through to the context', () => {
    render(<ChatInterface />);
    mockToolsSeen[0].onChange('short');
    expect(mockSetResponseFormat).toHaveBeenCalledWith('short');
  });
});
