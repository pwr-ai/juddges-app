"use client";

import React from "react";
import { Pin } from "lucide-react";
import { cn } from "@/lib/utils";

interface PinToggleProps {
  /** Query (or saved-search name) the toggle acts on; completes the accessible name. */
  label: string;
  pressed: boolean;
  busy?: boolean;
  onToggle: () => void;
}

/**
 * Pin/unpin toggle for a search. A single button whose state is carried by
 * `aria-pressed`: the accessible name is "Pin search “…”" in both states
 * (the ARIA toggle-button pattern forbids swapping the label) and contains the
 * visible word "Pin" (WCAG 2.5.3, label in name). Pressed is shown visually by
 * the filled accent style, not by a different word.
 */
export function PinToggle({ label, pressed, busy = false, onToggle }: PinToggleProps): React.JSX.Element {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-busy={busy || undefined}
      disabled={busy}
      onClick={onToggle}
      title={pressed ? "Unpin this search" : "Pin this search to the top"}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
        pressed
          ? "border-primary bg-primary text-primary-foreground hover:bg-primary/90"
          : "border-input text-foreground hover:bg-muted"
      )}
    >
      <Pin className={cn("size-4", pressed && "fill-current")} aria-hidden />
      <span>Pin</span>
      <span className="sr-only">{` search “${label}”`}</span>
    </button>
  );
}
