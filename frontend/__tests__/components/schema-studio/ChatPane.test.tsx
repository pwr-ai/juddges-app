import React from 'react';
import { render } from '@testing-library/react';

jest.mock('@/components/schema-studio/ExtractionInstructionsPanel', () => ({
  ExtractionInstructionsPanel: () => <div data-testid="instructions" />,
}));

import { ChatPane } from '@/components/schema-studio/ChatPane';

describe('ChatPane autoFocusChat', () => {
  // AC-5: AI Assistant option lands with the chat input focused
  it('AC-5 focuses the chat textarea on mount when autoFocusChat is set', () => {
    const { container } = render(<ChatPane sessionId="s1" {...({ autoFocusChat: true } as object)} />);
    const textarea = container.querySelector('textarea');
    expect(textarea).not.toBeNull();
    expect(document.activeElement).toBe(textarea);
  });

  it('AC-5 does not steal focus without autoFocusChat', () => {
    const { container } = render(<ChatPane sessionId="s1" />);
    const textarea = container.querySelector('textarea');
    expect(textarea).not.toBeNull();
    expect(document.activeElement).not.toBe(textarea);
  });
});
