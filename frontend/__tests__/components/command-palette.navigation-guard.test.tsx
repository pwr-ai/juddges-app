/**
 * @jest-environment jsdom
 */
import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom";

import { CommandPalette } from "@/components/command-palette";
import { useNavigationGuardStore } from "@/lib/store/navigationGuardStore";

const mockPush = jest.fn();

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
  usePathname: () => "/",
}));

jest.mock("@/contexts/CommandPaletteContext", () => ({
  useCommandPalette: () => ({
    isOpen: true,
    open: jest.fn(),
    close: jest.fn(),
    toggle: jest.fn(),
  }),
}));

jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1" } }),
}));

jest.mock("@/components/ui/command", () => ({
  CommandDialog: ({ children }: any) => <div>{children}</div>,
  CommandEmpty: ({ children }: any) => <div>{children}</div>,
  CommandGroup: ({ children }: any) => <div>{children}</div>,
  CommandInput: () => <input />,
  CommandItem: ({ children, onSelect }: any) => (
    <button onClick={onSelect}>{children}</button>
  ),
  CommandList: ({ children }: any) => <div>{children}</div>,
  CommandSeparator: () => <hr />,
}));

describe("CommandPalette navigation guard", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useNavigationGuardStore.setState({ guard: null });
  });

  it("navigates immediately when no guard is registered", async () => {
    render(<CommandPalette />);
    await userEvent.click(screen.getAllByRole("button")[0]);
    expect(mockPush).toHaveBeenCalledTimes(1);
  });

  it("defers navigation to the guard and runs it on proceed", async () => {
    const guard = jest.fn();
    useNavigationGuardStore.getState().register(guard);
    render(<CommandPalette />);
    await userEvent.click(screen.getAllByRole("button")[0]);
    expect(mockPush).not.toHaveBeenCalled();
    expect(guard).toHaveBeenCalledTimes(1);
    guard.mock.calls[0][0]();
    expect(mockPush).toHaveBeenCalledTimes(1);
  });
});
