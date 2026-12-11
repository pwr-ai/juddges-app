import React from 'react';
import { act, render } from '@testing-library/react';
import { SidebarProvider, useSidebar } from '@/components/ui/sidebar';

jest.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => false }));

type Ctx = ReturnType<typeof useSidebar>;

function Probe({ onCtx }: { onCtx: (ctx: Ctx) => void }) {
  onCtx(useSidebar());
  return null;
}

function mount(props: { defaultOpen?: boolean } = {}) {
  let ctx!: Ctx;
  const utils = render(
    <SidebarProvider {...props}>
      <Probe onCtx={(c) => (ctx = c)} />
    </SidebarProvider>,
  );
  return { ...utils, get: () => ctx };
}

function cookie(name: string): string | undefined {
  return document.cookie
    .split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${name}=`))
    ?.split('=')[1];
}

function clearCookies() {
  for (const name of ['sidebar_state', 'sidebar_icon_mode']) {
    document.cookie = `${name}=; path=/; max-age=0`;
  }
}

describe('SidebarProvider icon mode / open sync', () => {
  beforeEach(clearCookies);

  it('reads icon mode from the cookie and collapses the sidebar', () => {
    document.cookie = 'sidebar_icon_mode=true; path=/';
    const { get } = mount();
    expect(get().iconMode).toBe(true);
    expect(get().open).toBe(false);
    expect(get().state).toBe('collapsed');
  });

  it('stays expanded by default when icon mode is off', () => {
    const { get } = mount();
    expect(get().iconMode).toBe(false);
    expect(get().state).toBe('expanded');
  });

  it('toggleSidebar cannot collapse a defaultOpen sidebar when icon mode is off, and the cookie ends at true', () => {
    const { get } = mount({ defaultOpen: true });
    act(() => get().toggleSidebar());
    expect(get().state).toBe('expanded');
    expect(cookie('sidebar_state')).toBe('true');
  });

  it('toggleSidebar still toggles freely when defaultOpen is false and icon mode is off', () => {
    const { get } = mount({ defaultOpen: false });
    expect(get().state).toBe('collapsed');
    act(() => get().toggleSidebar());
    expect(get().state).toBe('expanded');
    expect(cookie('sidebar_state')).toBe('true');
  });

  it('toggleIconMode writes the cookie, updates iconMode and collapses/expands', () => {
    const { get } = mount({ defaultOpen: true });
    act(() => get().toggleIconMode());
    expect(cookie('sidebar_icon_mode')).toBe('true');
    expect(get().iconMode).toBe(true);
    expect(get().state).toBe('collapsed');

    act(() => get().toggleIconMode());
    expect(cookie('sidebar_icon_mode')).toBe('false');
    expect(get().iconMode).toBe(false);
    expect(get().state).toBe('expanded');
  });
});
