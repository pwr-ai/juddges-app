import React from "react";
import { Eyebrow, Headline } from "@/components/editorial";
import { cn } from "@/lib/utils";

interface PageHeaderProps {
  title: React.ReactNode;
  description?: React.ReactNode;
  eyebrow?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}

/** Page header: optional eyebrow, the page h1 and one line of description, action on the right. */
export function PageHeader({ title, description, eyebrow, action, className }: PageHeaderProps) {
  return (
    <header className={cn("flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between", className)}>
      <div className="flex max-w-2xl flex-col gap-2">
        {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
        <Headline as="h1">{title}</Headline>
        {description && <p className="text-[15px] leading-6 text-ink-soft">{description}</p>}
      </div>
      {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
    </header>
  );
}

interface PanelProps extends Omit<React.HTMLAttributes<HTMLElement>, "title"> {
  title?: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  titleAs?: "h2" | "h3";
  /** Drop the body padding, for tables and lists that run edge to edge. */
  flush?: boolean;
  bodyClassName?: string;
}

/** White bordered card with an optional sans title row. */
export function Panel({
  title,
  description,
  action,
  titleAs: Title = "h2",
  flush = false,
  className,
  bodyClassName,
  children,
  ...props
}: PanelProps) {
  const hasHeader = Boolean(title || description || action);
  return (
    <section className={cn("flex min-w-0 flex-col rounded-lg border border-border bg-card", className)} {...props}>
      {hasHeader && (
        <header className="flex items-start justify-between gap-4 px-5 pt-5 sm:px-6">
          <div className="flex min-w-0 flex-col gap-1">
            {title && <Title className="text-base font-medium leading-6 text-foreground">{title}</Title>}
            {description && <p className="text-sm leading-5 text-ink-soft">{description}</p>}
          </div>
          {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
        </header>
      )}
      <div
        className={cn(
          "flex min-w-0 flex-1 flex-col",
          flush ? (hasHeader ? "pt-4" : "") : cn("px-5 pb-5 sm:px-6", hasHeader ? "pt-4" : "pt-5"),
          bodyClassName,
        )}
      >
        {children}
      </div>
    </section>
  );
}

/** Quiet note for an empty or unavailable block. */
export function PanelNote({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={cn("text-sm leading-5 text-ink-muted", className)}>{children}</p>;
}

/**
 * Registry overrides for the shared <Stat> primitive: label above the figure in
 * sentence case, figure in Geist with tabular numerals. Remove once <Stat> ships
 * the same styles itself.
 */
export const statClassName = cn(
  "gap-1",
  "[&>span:nth-child(2)]:order-first [&>span:nth-child(2)]:font-sans [&>span:nth-child(2)]:text-[13px] [&>span:nth-child(2)]:leading-5",
  "[&>span:nth-child(2)]:font-medium [&>span:nth-child(2)]:normal-case [&>span:nth-child(2)]:tracking-normal [&>span:nth-child(2)]:text-ink-soft",
  "[&>span:nth-child(1)]:font-sans [&>span:nth-child(1)]:text-[28px] [&>span:nth-child(1)]:leading-9 [&>span:nth-child(1)]:font-medium",
  "[&>span:nth-child(1)]:tabular-nums [&>span:nth-child(1)]:text-foreground",
  "[&>span:nth-child(3)]:text-[13px] [&>span:nth-child(3)]:leading-5 [&>span:nth-child(3)]:text-ink-muted",
);

/** Recharts axis ticks in Geist Mono; tick colour still comes from the chart props. */
export const chartFrameClassName =
  "[&_.recharts-cartesian-axis-tick-value]:font-mono [&_.recharts-polar-angle-axis-tick-value]:font-sans [&_.recharts-polar-radius-axis-tick-value]:font-mono";
