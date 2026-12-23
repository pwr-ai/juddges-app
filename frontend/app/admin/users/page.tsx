"use client";

import { useState } from "react";
import { Search, ChevronLeft, ChevronRight } from "lucide-react";
import { useAdminUsers } from "@/lib/api/admin";
import { ErrorCard } from "@/lib/styles/components";
import { StatusBadge } from "@/components/editorial";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/charts/layout";
import { AdminPage, SkeletonLine, adminTable } from "@/components/admin/admin-ui";
import logger from "@/lib/logger";
import { useEffect } from "react";

const pageLogger = logger.child("AdminUsersPage");

const PER_PAGE = 20;

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export default function AdminUsersPage() {
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState("");

  const { data, isLoading, isError, error, refetch } = useAdminUsers(page, PER_PAGE);

  // The raw exception is for us, not for the admin looking at the screen.
  useEffect(() => {
    if (error) pageLogger.error("Failed to load admin users", error);
  }, [error]);

  const users = data?.users ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PER_PAGE));

  // Client-side filter on the current page of results
  const filtered = query
    ? users.filter((u) =>
        u.email.toLowerCase().includes(query.toLowerCase())
      )
    : users;

  return (
    <AdminPage>
      <PageHeader title="Users" description="Accounts, roles and sign-in dates." />

      <div className="flex flex-col gap-4">
        <div className="relative w-full sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" aria-hidden />
          <Input
            type="search"
            aria-label="Filter by email"
            placeholder="Filter by email"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            className="h-9 pl-9"
          />
        </div>

        {isError && (
          <div role="alert">
            <ErrorCard
              title="The user list could not be loaded"
              message={`The admin users endpoint did not respond, so page ${page} of the account list is unavailable. No accounts were changed. Retry, and if it keeps failing check Admin → System for service health.`}
              onRetry={() => { void refetch(); }}
              retryLabel="Reload users"
            />
          </div>
        )}

        <div className="overflow-hidden rounded-lg border border-border bg-card">
          <div className="overflow-x-auto">
            <table className={adminTable.table}>
              <thead>
                <tr className={adminTable.headRow}>
                  <th className={adminTable.th}>Email</th>
                  <th className={adminTable.th}>Role</th>
                  <th className={adminTable.th}>Created</th>
                  <th className={adminTable.th}>Last sign-in</th>
                  <th className={adminTable.th}>Email status</th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  Array.from({ length: 8 }).map((_, i) => (
                    <tr key={i} className={adminTable.row}>
                      <td className={adminTable.td}><SkeletonLine className="w-48" /></td>
                      <td className={adminTable.td}><SkeletonLine className="w-12" /></td>
                      <td className={adminTable.td}><SkeletonLine className="w-24" /></td>
                      <td className={adminTable.td}><SkeletonLine className="w-24" /></td>
                      <td className={adminTable.td}><SkeletonLine className="w-20" /></td>
                    </tr>
                  ))
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={5} className={adminTable.empty}>
                      {query
                        ? `No account on this page matches “${query}”. The filter only searches the ${users.length} accounts on page ${page}, so clear it or go to another page to search further.`
                        : "No accounts yet. Users appear here as soon as they sign up."}
                    </td>
                  </tr>
                ) : (
                  filtered.map((user) => (
                    <tr key={user.id} className={adminTable.row}>
                      <td className={`${adminTable.td} max-w-[20rem] truncate text-foreground`} title={user.email}>
                        {user.email}
                      </td>
                      <td className={adminTable.td}>
                        {user.is_admin ? (
                          <StatusBadge status="verified" label="Admin" size="sm" showDot={false} className="font-sans" />
                        ) : (
                          <span className="text-sm text-ink-soft">User</span>
                        )}
                      </td>
                      <td className={`${adminTable.td} whitespace-nowrap tabular-nums text-ink-soft`}>
                        {formatDate(user.created_at)}
                      </td>
                      <td className={`${adminTable.td} whitespace-nowrap tabular-nums text-ink-soft`}>
                        {formatDate(user.last_sign_in_at)}
                      </td>
                      <td className={adminTable.td}>
                        <StatusBadge
                          status={user.email_confirmed_at ? "verified" : "pending"}
                          label={user.email_confirmed_at ? "Confirmed" : "Pending"}
                          size="sm"
                          className="font-sans"
                        />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="flex min-h-12 items-center justify-between gap-4 border-t border-border px-5 py-2">
            <p className="text-sm tabular-nums text-ink-muted">
              {isLoading ? "Loading…" : `${filtered.length} of ${total} users`}
            </p>
            {totalPages > 1 && (
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page === 1 || isLoading}
                >
                  <ChevronLeft aria-hidden />
                  Previous
                </Button>
                <span className="min-w-12 text-center text-sm tabular-nums text-ink-muted">
                  {page} of {totalPages}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page === totalPages || isLoading}
                >
                  Next
                  <ChevronRight aria-hidden />
                </Button>
              </div>
            )}
          </div>
        </div>
      </div>
    </AdminPage>
  );
}
