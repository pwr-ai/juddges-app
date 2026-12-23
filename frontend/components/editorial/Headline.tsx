import React from "react";
import { cn } from "@/lib/utils";

type HeadlineSize = "xs" | "sm" | "md" | "lg" | "xl";

const sizeClasses: Record<HeadlineSize, string> = {
  xs: "text-xl sm:text-2xl",
  sm: "text-2xl sm:text-3xl",
  md: "text-3xl sm:text-4xl",
  lg: "text-4xl sm:text-5xl lg:text-6xl",
  xl: "text-5xl sm:text-6xl lg:text-7xl",
};

interface HeadlineProps extends React.HTMLAttributes<HTMLHeadingElement> {
  /** Heading level. */
  as?: "h1" | "h2" | "h3" | "h4";
  /** Display size — defaults to `md`. */
  size?: HeadlineSize;
  /** Accepted for backwards compatibility; has no visual effect. */
  italic?: boolean;
  /** Color override — defaults to `ink`. */
  tone?: "ink" | "oxblood" | "ink-soft";
}

/**
 * Headline in the display serif (Newsreader). Use `as="h1"` once per page for
 * the page title, and the larger sizes only for the landing hero.
 *
 * @example
 *   <Headline as="h1" size="lg">An open archive of <em>judicial reasoning</em></Headline>
 */
export function Headline({
  as: Tag = "h2",
  size = "md",
  italic = false,
  tone = "ink",
  className,
  children,
  ...props
}: HeadlineProps) {
  const toneClass =
    tone === "oxblood"
      ? "text-[color:var(--ink)]"
      : tone === "ink-soft"
        ? "text-[color:var(--ink-soft)]"
        : "text-[color:var(--ink)]";

  return (
    <Tag
      className={cn(
        "editorial-display",
        sizeClasses[size],
        toneClass,
        className,
      )}
      {...props}
    >
      {children}
    </Tag>
  );
}

export default Headline;
