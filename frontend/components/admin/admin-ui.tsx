import React from "react";
import { cn } from "@/lib/utils";

/** Content column for every admin page. The layout supplies the outer padding. */
export function AdminPage({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("mx-auto flex w-full max-w-6xl flex-col gap-8", className)}>{children}</div>;
}

/** White bordered card that holds one figure. */
export function StatCard({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("rounded-lg border border-border bg-card p-5", className)}>{children}</div>;
}

export function StatCardSkeleton() {
  return (
    <StatCard className="flex flex-col gap-1">
      <div className="h-5 w-24 animate-pulse rounded bg-muted" />
      <div className="h-9 w-20 animate-pulse rounded bg-muted" />
    </StatCard>
  );
}

export function SkeletonLine({ className }: { className?: string }) {
  return <div className={cn("h-5 animate-pulse rounded bg-muted", className)} />;
}

export const adminTable = {
  table: "w-full text-sm",
  headRow: "border-b border-border",
  th: "h-10 px-5 text-left align-middle text-[13px] font-medium text-ink-soft whitespace-nowrap",
  thRight: "h-10 px-5 text-right align-middle text-[13px] font-medium text-ink-soft whitespace-nowrap",
  row: "border-b border-border transition-colors last:border-0 hover:bg-muted/50",
  td: "h-12 px-5 align-middle",
  tdRight: "h-12 px-5 text-right align-middle",
  empty: "px-5 py-12 text-center text-sm leading-5 text-ink-muted",
};
