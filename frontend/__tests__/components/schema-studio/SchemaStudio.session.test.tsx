/** @jest-environment jsdom */

import React from 'react';
import { act, render, screen } from '@testing-library/react';

const replace = jest.fn();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace, push: jest.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/schemas/new',
}));
jest.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', email: 'a@b.c' }, loading: false }),
}));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock('@/components/schema-studio/SchemaStudioLayout', () => ({
  SchemaStudioLayout: () => <div data-testid="layout" />,
}));
jest.mock('@/components/schemas/SchemaPanelNav', () => ({ SchemaPanelNav: () => null }));
jest.mock('@/components/schema-chat/SchemaDialogs', () => ({ SchemaDialogs: () => null }));
jest.mock('@/hooks/useUnsavedChangesWarning', () => ({ useUnsavedChangesWarning: () => undefined }));
jest.mock('@/hooks/schema-chat/useSchemaNavigationInterception', () => ({
  useSchemaNavigationInterception: () => ({
    showNavigationDialog: false,
    setShowNavigationDialog: () => undefined,
    confirmNavigation: () => undefined,
    cancelNavigation: () => undefined,
  }),
}));
jest.mock('@/hooks/schema-chat/useSchemaPreviewData', () => ({
  useSchemaPreviewData: () => () => ({}),
}));

const loadCalls: Array<{ isInitializing: boolean; sessionId: string }> = [];
const stub = (extra: Record<string, unknown> = {}) =>
  new Proxy(extra, {
    get: (t, k) => {
      if (typeof k !== 'string') return undefined;
      if (k in t) return t[k];
      if (k === 'savedSchemas') return [];
      if (/^(is|show)/.test(k)) return false;
      if (/^(set|handle|cancel|confirm)/.test(k)) return () => undefined;
      return '';
    },
  });
jest.mock('@/hooks/schema-chat/useSchemaLoad', () => ({
  useSchemaLoad: (args: { isInitializing: boolean; sessionId: string }) => {
    loadCalls.push({ isInitializing: args.isInitializing, sessionId: args.sessionId });
    return stub();
  },
}));
jest.mock('@/hooks/schema-chat/useSchemaSave', () => ({ useSchemaSave: () => stub() }));
jest.mock('@/hooks/schema-chat/useSchemaMetadataOps', () => ({ useSchemaMetadataOps: () => stub() }));

import { SchemaStudio as SchemaStudioPage } from '@/components/schema-studio/SchemaStudio';
import { useSchemaEditorStore } from '@/hooks/schema-editor/useSchemaEditorStore';

describe('SchemaStudio session initialisation', () => {
  beforeEach(() => {
    loadCalls.length = 0;
    useSchemaEditorStore.getState().clearSession();
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => [] }) as unknown as typeof fetch;
  });

  it('shows the spinner until the store session is initialised, then the studio', async () => {
    render(<SchemaStudioPage />);
    await act(async () => undefined);

    expect(await screen.findByTestId('layout')).toBeInTheDocument();
    // First render is still initialising.
    expect(loadCalls[0].isInitializing).toBe(true);
    const last = loadCalls[loadCalls.length - 1];
    expect(last.isInitializing).toBe(false);
    expect(last.sessionId).toBeTruthy();
    expect(useSchemaEditorStore.getState().sessionId).toBe(last.sessionId);
  });

  it('uses one session id after init and fetches collections once', async () => {
    render(<SchemaStudioPage />);
    await screen.findByTestId('layout');
    const settled = loadCalls.filter((c) => !c.isInitializing);
    expect(new Set(settled.map((c) => c.sessionId)).size).toBe(1);
    const collectionCalls = (global.fetch as jest.Mock).mock.calls.filter((c) => c[0] === '/api/collections');
    expect(collectionCalls).toHaveLength(1);
  });

  it('gives each mount a fresh session id', async () => {
    const a = render(<SchemaStudioPage />);
    await a.findByTestId('layout');
    const first = useSchemaEditorStore.getState().sessionId;
    a.unmount();
    render(<SchemaStudioPage />);
    await screen.findByTestId('layout');
    expect(useSchemaEditorStore.getState().sessionId).not.toBe(first);
  });

  it('stays mounted when the store session id changes after init', async () => {
    render(<SchemaStudioPage />);
    await screen.findByTestId('layout');

    // e.g. Duplicate Schema / save / load call initializeSession with a new id.
    await act(async () => {
      useSchemaEditorStore.getState().initializeSession('session-other', null);
    });

    expect(screen.getByTestId('layout')).toBeInTheDocument();
    expect(loadCalls[loadCalls.length - 1].isInitializing).toBe(false);
  });
});
