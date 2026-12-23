import React from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { Headline } from "@/components/editorial";

type Width = "prose" | "default" | "wide";

const widthClass: Record<Width, string> = {
  prose: "max-w-4xl",
  default: "max-w-6xl",
  wide: "max-w-page",
};

export function ContentPage({
  width = "default",
  className,
  children,
}: {
  width?: Width;
  className?: string;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <div className="w-full bg-background">
      <div
        className={cn(
          "mx-auto flex w-full flex-col gap-10 px-6 py-8 lg:px-8 lg:py-12",
          widthClass[width],
          className,
        )}
      >
        {children}
      </div>
    </div>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  meta,
  className,
}: {
  eyebrow?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  meta?: React.ReactNode;
  className?: string;
}): React.JSX.Element {
  return (
    <header
      className={cn(
        "flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between",
        className,
      )}
    >
      <div className="flex min-w-0 max-w-2xl flex-col gap-2">
        {eyebrow && (
          <p className="text-[13px] font-medium leading-5 text-ink-soft">{eyebrow}</p>
        )}
        <Headline as="h1">{title}</Headline>
        {description && (
          <p className="text-[15px] leading-6 text-ink-soft">{description}</p>
        )}
        {meta && <div className="text-sm text-ink-muted">{meta}</div>}
      </div>
      {actions && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>
      )}
    </header>
  );
}

export function ContentSection({
  id,
  title,
  description,
  action,
  className,
  children,
}: {
  id?: string;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}): React.JSX.Element {
  const headingId = id ? `${id}-heading` : undefined;
  return (
    <section
      id={id}
      aria-labelledby={headingId}
      className={cn("flex scroll-mt-20 flex-col gap-4", className)}
    >
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div className="flex min-w-0 max-w-2xl flex-col gap-1">
          <h2 id={headingId} className="text-lg font-medium leading-7 text-foreground">
            {title}
          </h2>
          {description && (
            <p className="text-sm leading-6 text-ink-soft">{description}</p>
          )}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export const proseClass =
  "flex flex-col gap-4 text-[15px] leading-7 text-ink-soft [&_strong]:font-medium [&_strong]:text-foreground [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-4 [&_a:hover]:text-foreground [&_ul]:flex [&_ul]:list-disc [&_ul]:flex-col [&_ul]:gap-1.5 [&_ul]:pl-5 [&_ol]:flex [&_ol]:list-decimal [&_ol]:flex-col [&_ol]:gap-1.5 [&_ol]:pl-5 [&_h3]:mt-2 [&_h3]:text-[15px] [&_h3]:font-medium [&_h3]:text-foreground";

export function Prose({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}): React.JSX.Element {
  return <div className={cn(proseClass, className)}>{children}</div>;
}

export const cardClass = "rounded-lg border border-border bg-card";

export const textLinkClass =
  "rounded-sm text-primary underline underline-offset-4 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

export function LinkRow({
  href,
  external,
  title,
  detail,
  icon,
}: {
  href: string;
  external?: boolean;
  title: React.ReactNode;
  detail?: React.ReactNode;
  icon?: React.ReactNode;
}): React.JSX.Element {
  const className =
    "group flex min-h-12 items-center justify-between gap-4 px-4 py-3 transition-colors hover:bg-muted active:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";
  const inner = (
    <>
      <span className="flex min-w-0 items-start gap-3">
        {icon && <span className="mt-0.5 shrink-0 text-ink-muted [&_svg]:size-4">{icon}</span>}
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="text-sm font-medium text-foreground">{title}</span>
          {detail && <span className="text-sm text-ink-soft">{detail}</span>}
        </span>
      </span>
      <span aria-hidden className="shrink-0 text-ink-muted transition-colors group-hover:text-foreground">
        {external ? "↗" : "→"}
      </span>
    </>
  );
  if (external) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
        {inner}
      </a>
    );
  }
  return (
    <Link href={href} className={className}>
      {inner}
    </Link>
  );
}

export function TableOfContents({
  items,
  className,
}: {
  items: ReadonlyArray<{ id: string; label: string }>;
  className?: string;
}): React.JSX.Element {
  return (
    <nav aria-label="On this page" className={cn("text-sm", className)}>
      <p className="mb-2 text-[13px] font-medium text-ink-soft">On this page</p>
      <ol className="flex flex-col border-l border-border">
        {items.map((item) => (
          <li key={item.id}>
            <a
              href={`#${item.id}`}
              className="-ml-px flex min-h-8 items-center border-l border-transparent py-1 pl-3 text-ink-soft transition-colors hover:border-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {item.label}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function DocumentLayout({
  toc,
  children,
}: {
  toc: ReadonlyArray<{ id: string; label: string }>;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <div className="grid grid-cols-1 gap-10 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-12">
      <aside className="hidden lg:block">
        <TableOfContents items={toc} className="sticky top-20" />
      </aside>
      <div className="flex min-w-0 max-w-3xl flex-col gap-10">{children}</div>
    </div>
  );
}
