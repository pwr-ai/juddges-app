/**
 * `/chat` welcome page (#605): the response-format dropdown always shows the
 * context's format, and the example-question skeleton clears when the page is
 * left (or a chat starts) while the fetch is still in flight.
 *
 * @jest-environment jsdom
 */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import ChatPage from '@/app/chat/page';

type Format = 'short' | 'detailed' | 'adaptive';

const mockSetResponseFormat = jest.fn();
let mockPathname = '/chat';
let mockChat: Record<string, unknown> = {};
const mockGetExampleQuestions = jest.fn();

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  usePathname: () => mockPathname,
}));
jest.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', email: 'a@b.c' }, loading: false }),
}));
jest.mock('@/contexts/ChatContext', () => ({
  useChatContext: () => mockChat,
}));
jest.mock('@/lib/api', () => ({
  getExampleQuestions: (...args: unknown[]) => mockGetExampleQuestions(...args),
}));
jest.mock('framer-motion', () => ({
  motion: { div: ({ children }: { children?: React.ReactNode }) => <div>{children}</div> },
  AnimatePresence: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
}));
jest.mock('@/lib/styles/components', () => ({
  PageContainer: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  ChatInterface: () => <div data-testid="chat-interface" />,
  LoadingIndicator: () => <div />,
  ChatInput: ({ tools }: { tools: Array<{ value: string; onChange: (v: string) => void }> }) => (
    <div>
      <span data-testid="format">{tools[0].value}</span>
      <button onClick={() => tools[0].onChange('detailed')}>pick-detailed</button>
    </div>
  ),
}));

function setChat(overrides: Record<string, unknown> = {}): void {
  mockChat = {
    chatId: null,
    messages: [],
    resetConversation: jest.fn(),
    handleSendMessage: jest.fn(),
    isLoading: false,
    stopGeneration: jest.fn(),
    responseFormat: 'adaptive' as Format,
    setResponseFormat: mockSetResponseFormat,
    ...overrides,
  };
}

const skeletons = (): number => document.querySelectorAll('.animate-pulse').length;

describe('/chat page state', () => {
  beforeEach(() => {
    mockPathname = '/chat';
    mockSetResponseFormat.mockReset();
    mockGetExampleQuestions.mockReset();
    mockGetExampleQuestions.mockResolvedValue(['Pytanie o VAT?', 'b', 'c', 'd']);
    setChat();
  });

  it('shows the context response format and follows later changes', async () => {
    const view = render(<ChatPage />);
    await act(async () => undefined);
    expect(screen.getByTestId('format')).toHaveTextContent('adaptive');

    setChat({ responseFormat: 'short' });
    view.rerender(<ChatPage />);
    expect(screen.getByTestId('format')).toHaveTextContent('short');
  });

  it('picking a format writes it to the context and shows it once the context has it', async () => {
    const view = render(<ChatPage />);
    await act(async () => undefined);
    fireEvent.click(screen.getByText('pick-detailed'));
    expect(mockSetResponseFormat).toHaveBeenCalledWith('detailed');

    setChat({ responseFormat: 'detailed' });
    view.rerender(<ChatPage />);
    expect(screen.getByTestId('format')).toHaveTextContent('detailed');
  });

  it('shows a skeleton while examples load, then the fetched examples', async () => {
    let resolve: (q: string[]) => void = () => undefined;
    mockGetExampleQuestions.mockReturnValue(new Promise<string[]>((r) => (resolve = r)));
    render(<ChatPage />);
    await act(async () => undefined);
    expect(skeletons()).toBe(4);

    await act(async () => resolve(['Pytanie o VAT?', 'b', 'c', 'd']));
    expect(skeletons()).toBe(0);
    expect(screen.getAllByRole('button').length).toBeGreaterThan(1);
  });

  it('clears the skeleton when a chat starts while examples are still loading', async () => {
    mockGetExampleQuestions.mockReturnValue(new Promise<string[]>(() => undefined));
    const view = render(<ChatPage />);
    await act(async () => undefined);
    expect(skeletons()).toBe(4);

    setChat({ chatId: 'c1', messages: [{ id: 'm1' }], isLoading: true });
    view.rerender(<ChatPage />);
    await act(async () => undefined);
    expect(skeletons()).toBe(0);
  });

  it('does not show a skeleton or fetch when mounted with messages present', async () => {
    setChat({ chatId: 'c1', messages: [{ id: 'm1' }], isLoading: true });
    render(<ChatPage />);
    await act(async () => undefined);
    expect(skeletons()).toBe(0);
    expect(mockGetExampleQuestions).not.toHaveBeenCalled();
  });
});
