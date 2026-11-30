import { act, renderHook } from "@testing-library/react";

import { useNavigationGuardStore } from "@/lib/store/navigationGuardStore";
import { useSchemaNavigationInterception } from "@/hooks/schema-chat/useSchemaNavigationInterception";

function makeRouter() {
  return {
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
  };
}

function mount(isDirty: boolean, router = makeRouter()) {
  const hook = renderHook(
    (props: { isDirty: boolean }) =>
      useSchemaNavigationInterception({
        isDirty: props.isDirty,
        router,
        pathname: "/schema-chat",
      }),
    { initialProps: { isDirty } }
  );
  return { router, ...hook };
}

function addLink(href: string): HTMLAnchorElement {
  const a = document.createElement("a");
  a.setAttribute("href", href);
  a.textContent = "link";
  document.body.appendChild(a);
  return a;
}

describe("useSchemaNavigationInterception", () => {
  beforeEach(() => {
    useNavigationGuardStore.setState({ guard: null });
  });

  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("never mutates the shared router object", () => {
    const router = Object.freeze(makeRouter());
    const { push, replace, back } = router;
    const { rerender, unmount } = mount(true, router);
    rerender({ isDirty: false });
    rerender({ isDirty: true });
    unmount();
    expect(router.push).toBe(push);
    expect(router.replace).toBe(replace);
    expect(router.back).toBe(back);
  });

  it("guardedPush opens the dialog instead of navigating when dirty", () => {
    const { result, router } = mount(true);
    act(() => result.current.guardedPush("/documents"));
    expect(router.push).not.toHaveBeenCalled();
    expect(result.current.showNavigationDialog).toBe(true);
    expect(result.current.pendingNavigationUrl).toBe("/documents");
  });

  it("guardedPush, guardedReplace and guardedBack pass through when clean", () => {
    const { result, router } = mount(false);
    act(() => {
      result.current.guardedPush("/a", { scroll: false });
      result.current.guardedReplace("/b");
      result.current.guardedBack();
    });
    expect(router.push).toHaveBeenCalledWith("/a", { scroll: false });
    expect(router.replace).toHaveBeenCalledWith("/b", undefined);
    expect(router.back).toHaveBeenCalled();
    expect(result.current.showNavigationDialog).toBe(false);
  });

  it("guardedBack opens the dialog when dirty and confirm goes back", () => {
    const { result, router } = mount(true);
    act(() => result.current.guardedBack());
    expect(router.back).not.toHaveBeenCalled();
    expect(result.current.showNavigationDialog).toBe(true);
    act(() => result.current.confirmNavigation());
    expect(router.back).toHaveBeenCalledTimes(1);
    expect(result.current.showNavigationDialog).toBe(false);
  });

  it("guardedReplace confirm replaces rather than pushes", () => {
    const { result, router } = mount(true);
    act(() => result.current.guardedReplace("/elsewhere"));
    expect(result.current.showNavigationDialog).toBe(true);
    act(() => result.current.confirmNavigation());
    expect(router.replace).toHaveBeenCalledWith("/elsewhere", undefined);
    expect(router.push).not.toHaveBeenCalled();
  });

  it("opens the dialog and blocks a link click when dirty", () => {
    const { result } = mount(true);
    const link = addLink("/documents");
    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    act(() => {
      link.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(true);
    expect(result.current.showNavigationDialog).toBe(true);
    expect(result.current.pendingNavigationUrl).toBe("/documents");
  });

  it("lets link clicks through when clean", () => {
    const { result } = mount(false);
    const link = addLink("/documents");
    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    act(() => {
      link.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(false);
    expect(result.current.showNavigationDialog).toBe(false);
  });

  it("confirm after a link click pushes the pending url", () => {
    const { result, router } = mount(true);
    act(() => {
      addLink("/documents").dispatchEvent(
        new MouseEvent("click", { bubbles: true, cancelable: true })
      );
    });
    act(() => result.current.confirmNavigation());
    expect(router.push).toHaveBeenCalledWith("/documents");
    expect(result.current.showNavigationDialog).toBe(false);
    expect(result.current.pendingNavigationUrl).toBeNull();
  });

  it("cancel stays on the page", () => {
    const { result, router } = mount(true);
    act(() => result.current.guardedPush("/documents"));
    act(() => result.current.cancelNavigation());
    expect(router.push).not.toHaveBeenCalled();
    expect(result.current.showNavigationDialog).toBe(false);
    expect(result.current.pendingNavigationUrl).toBeNull();
  });

  it("registers a guard in the store only while dirty", () => {
    const { rerender, unmount } = mount(true);
    expect(useNavigationGuardStore.getState().guard).not.toBeNull();
    rerender({ isDirty: false });
    expect(useNavigationGuardStore.getState().guard).toBeNull();
    rerender({ isDirty: true });
    expect(useNavigationGuardStore.getState().guard).not.toBeNull();
    unmount();
    expect(useNavigationGuardStore.getState().guard).toBeNull();
  });

  it("opens the dialog for a store request and confirm runs its callback", () => {
    const { result } = mount(true);
    const proceed = jest.fn();
    act(() => useNavigationGuardStore.getState().request(proceed));
    expect(proceed).not.toHaveBeenCalled();
    expect(result.current.showNavigationDialog).toBe(true);
    act(() => result.current.confirmNavigation());
    expect(proceed).toHaveBeenCalledTimes(1);
    expect(result.current.showNavigationDialog).toBe(false);
  });

  it("cancel drops a store request without running it", () => {
    const { result } = mount(true);
    const proceed = jest.fn();
    act(() => useNavigationGuardStore.getState().request(proceed));
    act(() => result.current.cancelNavigation());
    expect(proceed).not.toHaveBeenCalled();
    expect(result.current.showNavigationDialog).toBe(false);
  });

  it("does not register a beforeunload handler (page owns it)", () => {
    mount(true);
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });
});
