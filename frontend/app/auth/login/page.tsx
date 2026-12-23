import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Metadata } from "next";
import { LoginFormEnhanced } from "@/components/login-form-enhanced";
import { createClient } from "@/lib/supabase/server";
import { sanitizeNextPath } from "@/lib/auth/next-path";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = {
  title: "Sign in",
  description:
    "Sign in to JuDDGES to search, collect and extract data from Polish and England & Wales judgments.",
};

type LoginSearchParams = { next?: string | string[] };

/**
 * Placeholder shown while the interactive sign-in form loads.
 *
 * It mirrors the layout of `LoginFormEnhanced` (raised context column from
 * `lg` upwards, sign-in form on the right) at the final sizes, so nothing
 * moves when the form arrives, and it announces what is happening for screen
 * readers.
 */
function LoginFormFallback() {
  return (
    <div className="flex min-h-svh w-full" role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">Loading the sign-in form…</span>

      <div className="hidden w-[44%] max-w-2xl shrink-0 flex-col border-r border-border bg-muted px-12 py-10 lg:flex">
        <Skeleton className="h-8 w-28" />
        <div className="my-auto max-w-md space-y-10 py-12">
          <div className="space-y-3">
            <Skeleton className="h-8 w-4/5" />
            <Skeleton className="h-14 w-full" />
          </div>
          <div className="space-y-5">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-11 w-full" />
            ))}
          </div>
        </div>
      </div>

      <div className="flex min-w-0 flex-1 flex-col px-6 py-8 sm:px-10 sm:py-10">
        <Skeleton className="h-8 w-28 lg:invisible" />
        <div className="flex flex-1 items-center justify-center py-12">
          <div className="w-full max-w-sm space-y-5">
            <div className="mb-8 space-y-2">
              <Skeleton className="h-9 w-56" />
              <Skeleton className="h-6 w-64" />
            </div>
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-11 w-full" />
          </div>
        </div>
      </div>
    </div>
  );
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<LoginSearchParams>;
}) {
  const params = await searchParams;
  const rawNext = Array.isArray(params.next) ? params.next[0] : params.next;
  const nextPath = sanitizeNextPath(rawNext);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    redirect(nextPath);
  }

  return (
    <Suspense fallback={<LoginFormFallback />}>
      <LoginFormEnhanced />
    </Suspense>
  );
}
