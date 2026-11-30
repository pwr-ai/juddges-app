import { useNavigationGuardStore } from "@/lib/store/navigationGuardStore";

describe("navigationGuardStore", () => {
  beforeEach(() => {
    useNavigationGuardStore.setState({ guard: null });
  });

  it("runs the callback immediately when no guard is registered", () => {
    const fn = jest.fn();
    useNavigationGuardStore.getState().request(fn);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("hands the callback to the registered guard instead of running it", () => {
    const guard = jest.fn();
    const fn = jest.fn();
    useNavigationGuardStore.getState().register(guard);
    useNavigationGuardStore.getState().request(fn);
    expect(fn).not.toHaveBeenCalled();
    expect(guard).toHaveBeenCalledWith(fn);
  });

  it("runs the callback again after the guard is unregistered", () => {
    const guard = jest.fn();
    const fn = jest.fn();
    useNavigationGuardStore.getState().register(guard);
    useNavigationGuardStore.getState().unregister(guard);
    useNavigationGuardStore.getState().request(fn);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("does not unregister a guard that was replaced by another", () => {
    const first = jest.fn();
    const second = jest.fn();
    useNavigationGuardStore.getState().register(first);
    useNavigationGuardStore.getState().register(second);
    useNavigationGuardStore.getState().unregister(first);
    expect(useNavigationGuardStore.getState().guard).toBe(second);
  });
});
