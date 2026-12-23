"use client";

import { Skeleton } from "@/components/ui/skeleton";

/**
 * Placeholder for /search while the page reads its URL state. It has the
 * final layout: page header, the two engine options, the query row and the
 * filter card, at their real heights, so nothing moves when the page loads.
 */
export function SearchPageSkeleton() {
  return (
    <div className="container mx-auto flex max-w-page-compact flex-col gap-8 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex max-w-2xl flex-col gap-2">
        <Skeleton className="h-9 w-64" />
        <Skeleton className="h-6 w-full max-w-md" />
      </div>

      <div className="flex flex-col gap-6">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Skeleton className="h-24 rounded-lg" />
          <Skeleton className="h-24 rounded-lg" />
        </div>

        <div className="flex gap-2">
          <Skeleton className="h-11 flex-1" />
          <Skeleton className="h-11 w-28" />
        </div>

        <div className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4 md:flex-row md:items-end">
          <div className="flex flex-col gap-1.5">
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-9 w-28" />
          </div>
          <div className="flex flex-1 flex-col gap-1.5">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-9 w-full" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-9 w-64" />
          </div>
        </div>
      </div>
    </div>
  );
}
