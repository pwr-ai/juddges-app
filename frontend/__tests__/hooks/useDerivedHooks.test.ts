import { act, renderHook, waitFor } from "@testing-library/react";

const mockUseAuth = jest.fn();
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => mockUseAuth(),
}));
jest.mock("@/lib/api/health", () => ({
  getDetailedStatus: jest.fn(),
}));

import useCurrentUserImage from "@/hooks/use-current-user-image";
import useCurrentUserName from "@/hooks/use-current-user-name";
import { useIsMobile } from "@/hooks/use-mobile";
import { useSystemStatus } from "@/hooks/useSystemStatus";
import { getDetailedStatus } from "@/lib/api/health";

describe("current user hooks", () => {
  it("derive name and avatar from the email on the first render", () => {
    mockUseAuth.mockReturnValue({ user: { email: "a@b.pl" } });
    expect(renderHook(() => useCurrentUserName()).result.current).toBe("a@b.pl");
    expect(renderHook(() => useCurrentUserImage()).result.current).toBe(
      "https://api.dicebear.com/7.x/identicon/svg?seed=a%40b.pl",
    );
  });

  it("return null without a user", () => {
    mockUseAuth.mockReturnValue({ user: null });
    expect(renderHook(() => useCurrentUserName()).result.current).toBeNull();
    expect(renderHook(() => useCurrentUserImage()).result.current).toBeNull();
  });
});

describe("useIsMobile", () => {
  it("tracks the viewport width through matchMedia change events", () => {
    let listener: (() => void) | undefined;
    window.matchMedia = jest.fn().mockImplementation(() => ({
      addEventListener: (_: string, cb: () => void) => {
        listener = cb;
      },
      removeEventListener: jest.fn(),
    }));
    Object.defineProperty(window, "innerWidth", { value: 1024, configurable: true, writable: true });
    const { result } = renderHook(() => useIsMobile());
    expect(result.current).toBe(false);
    act(() => {
      (window as any).innerWidth = 500;
      listener?.();
    });
    expect(result.current).toBe(true);
  });
});

describe("useSystemStatus", () => {
  const statusMock = getDetailedStatus as jest.Mock;
  beforeEach(() => statusMock.mockReset());

  it("starts loading, then exposes status", async () => {
    statusMock.mockResolvedValue({ ok: true });
    const { result } = renderHook(() => useSystemStatus({ pollInterval: 0 }));
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.status).toEqual({ ok: true });
    expect(result.current.error).toBeNull();
  });

  it("surfaces errors and refetch re-enters loading", async () => {
    statusMock.mockRejectedValueOnce(new Error("boom"));
    const { result } = renderHook(() => useSystemStatus({ pollInterval: 0 }));
    await waitFor(() => expect(result.current.error?.message).toBe("boom"));
    statusMock.mockResolvedValueOnce({ ok: true });
    act(() => {
      result.current.refetch();
    });
    expect(result.current.loading).toBe(true);
    expect(result.current.error).toBeNull();
    await waitFor(() => expect(result.current.status).toEqual({ ok: true }));
  });

  it("does not fetch when disabled", () => {
    renderHook(() => useSystemStatus({ enabled: false }));
    expect(statusMock).not.toHaveBeenCalled();
  });
});
