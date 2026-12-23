"use client";
import { useAuth } from "@/contexts/AuthContext";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { ShieldAlert } from "lucide-react";

export function AdminGuard({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) {
      const searchParams = new URLSearchParams({ next: pathname || "/" });
      router.replace(`/auth/login?${searchParams.toString()}`);
    }
  }, [loading, pathname, router, user]);

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background" role="status" aria-label="Loading">
        <div className="size-6 animate-spin rounded-full border-2 border-primary border-t-transparent motion-reduce:animate-none" />
      </div>
    );
  }

  const isAdmin = user?.app_metadata?.is_admin === true;

  if (!isAdmin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <div className="flex w-full max-w-md flex-col items-center rounded-lg border border-border bg-card px-6 py-12 text-center">
          <ShieldAlert className="size-5 text-ink-muted" aria-hidden />
          <h1 className="mt-4 text-lg font-medium text-foreground">Access denied</h1>
          <p className="mt-2 text-[15px] leading-6 text-ink-soft">
            The admin panel is open to administrators only. Ask an administrator if you need access.
          </p>
          <Link
            href="/"
            className="mt-6 inline-flex h-9 items-center rounded-md px-3 text-sm font-medium text-primary transition-colors hover:bg-muted active:bg-muted"
          >
            Back to home
          </Link>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
