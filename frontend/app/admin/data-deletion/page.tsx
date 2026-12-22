"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";

import { StatusBadge } from "@/components/editorial";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useOptionalTranslation } from "@/contexts/LanguageContext";
import {
  useAdminDeletionRequests,
  useProcessDeletionRequest,
  type AdminDeletionRequest,
  type DeletionStatusFilter,
} from "@/lib/api/admin-data-deletion";
import logger from "@/lib/logger";
import { ErrorCard } from "@/lib/styles/components";
import { PageHeader } from "@/components/charts/layout";
import { AdminPage, SkeletonLine, adminTable } from "@/components/admin/admin-ui";

const pageLogger = logger.child("AdminDataDeletionPage");

const FILTERS: DeletionStatusFilter[] = ["pending", "in_progress", "failed", "completed", "all"];

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export default function AdminDataDeletionPage() {
  const { t } = useOptionalTranslation();
  const [filter, setFilter] = useState<DeletionStatusFilter>("pending");
  const [confirming, setConfirming] = useState<AdminDeletionRequest | null>(null);
  const [processError, setProcessError] = useState<string | null>(null);

  const { data, isLoading, isError, error, refetch } = useAdminDeletionRequests(filter);
  const processRequest = useProcessDeletionRequest();

  useEffect(() => {
    if (error) pageLogger.error("Failed to load deletion requests", error);
  }, [error]);

  const statusLabel = (status: string) =>
    ({
      pending: t("dataDeletion.statusPending"),
      in_progress: t("dataDeletion.statusInProgress"),
      completed: t("dataDeletion.statusCompleted"),
      failed: t("dataDeletion.statusFailed"),
    })[status] ?? status;

  const handleProcess = async () => {
    if (!confirming) return;
    const target = confirming;
    setProcessError(null);
    try {
      await processRequest.mutateAsync(target.id);
    } catch (e) {
      pageLogger.error("Failed to process deletion request", e, { requestId: target.id });
      setProcessError(t("dataDeletion.adminProcessFailed"));
    } finally {
      setConfirming(null);
    }
  };

  const requests = data?.requests ?? [];

  return (
    <AdminPage>
      <PageHeader title={t("dataDeletion.adminTitle")} description={t("dataDeletion.adminDescription")} />

      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <label htmlFor="deletion-status" className="text-sm text-ink-soft">
            {t("dataDeletion.adminFilterLabel")}
          </label>
          <select
            id="deletion-status"
            value={filter}
            onChange={(e) => setFilter(e.target.value as DeletionStatusFilter)}
            className="h-9 rounded-md border border-input bg-card px-2.5 text-sm text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {FILTERS.map((f) => (
              <option key={f} value={f}>
                {f === "all" ? t("dataDeletion.adminFilterAll") : statusLabel(f)}
              </option>
            ))}
          </select>
        </div>

        {processError && (
          <p role="alert" className="rounded-lg border border-border border-l-2 border-l-destructive bg-card px-4 py-3 text-sm text-foreground">
            {processError}
          </p>
        )}

        {isError && (
          <div role="alert">
            <ErrorCard
              title={t("dataDeletion.adminTitle")}
              message={t("dataDeletion.adminLoadFailed")}
              onRetry={() => {
                void refetch();
              }}
              retryLabel={t("common.retry")}
            />
          </div>
        )}

        {isLoading ? (
          <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-5" aria-busy="true">
            <span className="sr-only">{t("common.loading")}</span>
            {Array.from({ length: 4 }).map((_, i) => (
              <SkeletonLine key={i} className="w-full" />
            ))}
          </div>
        ) : !isError && requests.length === 0 ? (
          <div className="rounded-lg border border-border bg-card px-6 py-12 text-center">
            <p className="text-sm text-ink-muted">
              {filter === "pending" ? t("dataDeletion.adminEmpty") : t("dataDeletion.adminEmptyFiltered")}
            </p>
          </div>
        ) : requests.length > 0 ? (
          <div className="overflow-hidden rounded-lg border border-border bg-card">
            <div className="overflow-x-auto">
              <table className={adminTable.table}>
                <thead>
                  <tr className={adminTable.headRow}>
                    <th className={adminTable.th}>ID</th>
                    <th className={adminTable.th}>{t("dataDeletion.adminColUser")}</th>
                    <th className={adminTable.th}>{t("dataDeletion.adminColType")}</th>
                    <th className={adminTable.th}>{t("dataDeletion.adminColData")}</th>
                    <th className={adminTable.th}>{t("dataDeletion.adminColRequested")}</th>
                    <th className={adminTable.th}>{t("dataDeletion.adminColStatus")}</th>
                    <th className={adminTable.th}><span className="sr-only">{t("dataDeletion.adminProcess")}</span></th>
                  </tr>
                </thead>
                <tbody>
                  {requests.map((r) => (
                    <tr key={r.id} className={adminTable.row}>
                      <td className={`${adminTable.td} font-mono text-xs text-ink-soft`}>{r.id}</td>
                      <td className={`${adminTable.td} font-mono text-xs text-ink-soft`}>{r.user_id}</td>
                      <td className={`${adminTable.td} whitespace-nowrap text-foreground`}>{r.request_type.replace(/_/g, " ")}</td>
                      <td className={`${adminTable.td} text-ink-soft`}>{r.data_types.join(", ") || "—"}</td>
                      <td className={`${adminTable.td} whitespace-nowrap tabular-nums text-ink-soft`}>{formatDate(r.created_at)}</td>
                      <td className={adminTable.td}>
                        <StatusBadge status={r.status} label={statusLabel(r.status)} size="sm" className="font-sans" />
                      </td>
                      <td className={adminTable.tdRight}>
                        {(r.status === "pending" || r.status === "failed") && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={processRequest.isPending}
                            onClick={() => {
                              setProcessError(null);
                              setConfirming(r);
                            }}
                          >
                            {t("dataDeletion.adminProcess")}
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </div>

        <Dialog open={confirming !== null} onOpenChange={(open) => !open && setConfirming(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t("dataDeletion.adminConfirmTitle")}</DialogTitle>
              <DialogDescription>{t("dataDeletion.adminConfirmBody")}</DialogDescription>
            </DialogHeader>
            {confirming && (
              <p className="break-all font-mono text-xs text-ink-soft">
                {confirming.id} · {confirming.request_type.replace(/_/g, " ")}
              </p>
            )}
            <DialogFooter>
              <Button variant="outline" onClick={() => setConfirming(null)}>
                {t("common.cancel")}
              </Button>
              <Button variant="destructive" onClick={handleProcess} disabled={processRequest.isPending}>
                {processRequest.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                {t("dataDeletion.adminConfirmButton")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
    </AdminPage>
  );
}
