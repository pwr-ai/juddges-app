import React from "react";
import { cn } from "@/lib/utils";

interface EyebrowProps extends React.HTMLAttributes<HTMLSpanElement> {
  /** Kept for API compatibility; the eyebrow no longer draws a rule. */
  noRule?: boolean;
  /** Tone — neutral ink-soft (default) or oxblood for emphasis. */
  tone?: "default" | "oxblood" | "gold";
  /** Render as <p> instead of <span> for block-level use. */
  as?: "span" | "p" | "div";
}

/**
 * Eyebrow — quiet sentence-case label above a headline. Used as a section
 * label or category marker.
 *
 * @example
 *   <Eyebrow>About the Project</Eyebrow>
 *   <Eyebrow tone="oxblood">Database</Eyebrow>
 */
export function Eyebrow({
  noRule = false,
  tone = "default",
  as: Tag = "span",
  className,
  children,
  ...props
}: EyebrowProps) {
  const toneClass =
    tone === "oxblood"
      ? "text-[color:var(--ink-soft)]"
      : tone === "gold"
        ? "text-[color:var(--gold-text)]"
        : "text-[color:var(--ink-soft)]";

  return (
    <Tag
      className={cn(
        "editorial-eyebrow",
        toneClass,
        className,
      )}
      {...props}
    >
      {children}
    </Tag>
  );
}

export default Eyebrow;
