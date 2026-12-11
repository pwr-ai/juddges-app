import { renderHook } from "@testing-library/react";
import { useIsMobile } from "@/hooks/use-mobile";

describe("useIsMobile subscription", () => {
  it("removes the matchMedia listener on unmount", () => {
    const add = jest.fn();
    const remove = jest.fn();
    window.matchMedia = jest.fn().mockImplementation(() => ({
      addEventListener: add,
      removeEventListener: remove,
    }));
    const { unmount } = renderHook(() => useIsMobile());
    expect(add).toHaveBeenCalledWith("change", expect.any(Function));
    expect(remove).not.toHaveBeenCalled();
    unmount();
    expect(remove).toHaveBeenCalledWith("change", add.mock.calls[0][1]);
  });
});
