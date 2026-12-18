"use client";

import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "@/lib/utils";

interface CodeSnippetProps {
  /** The exact text copied to the clipboard and shown in the block. */
  code: string;
  /** Names the snippet for assistive tech, e.g. "Claude Code configuration". */
  label: string;
  /** Shown in the header strip, e.g. `bash` or `json`. */
  language?: string;
  className?: string;
}

type CopyState = "idle" | "copied" | "failed";

/**
 * Copyable code block for the /developers quickstarts. The copy button names
 * its snippet ("Copy Claude Code configuration") so several on one page stay
 * distinguishable, and announces the result through a polite live region.
 */
export function CodeSnippet({ code, label, language, className }: CodeSnippetProps) {
  const [state, setState] = useState<CopyState>("idle");

  useEffect(() => {
    if (state === "idle") return;
    const timer = window.setTimeout(() => setState("idle"), 2000);
    return () => window.clearTimeout(timer);
  }, [state]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setState("copied");
    } catch {
      setState("failed");
    }
  };

  return (
    <figure className={cn("border border-pwr-line bg-pwr-panel", className)}>
      <figcaption className="flex items-center justify-between gap-3 border-b border-pwr-line px-4 py-2">
        <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-pwr-grey">
          {language ?? "config"}
        </span>
        <button
          type="button"
          onClick={copy}
          aria-label={`Copy ${label}`}
          className="inline-flex min-h-6 items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.14em] text-pwr-black transition-colors hover:text-pwr-red focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          {state === "copied" ? (
            <Check className="size-3.5" aria-hidden />
          ) : (
            <Copy className="size-3.5" aria-hidden />
          )}
          <span aria-hidden>{state === "copied" ? "Copied" : "Copy"}</span>
        </button>
        <span role="status" aria-live="polite" className="sr-only">
          {state === "copied" ? `${label} copied` : state === "failed" ? "Copy failed; select the text instead" : ""}
        </span>
      </figcaption>
      <pre
        tabIndex={0}
        role="region"
        aria-label={label}
        className="overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring px-4 py-3 font-mono text-[13px] leading-relaxed text-pwr-black">
        <code>{code}</code>
      </pre>
    </figure>
  );
}

export default CodeSnippet;
