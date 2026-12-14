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
    <div className="min-h-screen bg-background px-8 py-10">
      <div className="max-w-6xl mx-auto">
        <div className="mb-8">
          <h1 className="font-serif text-3xl font-normal text-foreground tracking-tight">
            {t("dataDeletion.adminTitle")}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">{t("dataDeletion.adminDescription")}</p>
        </div>

        <div className="mb-6 flex items-center gap-2">
          <label htmlFor="deletion-status" className="text-sm text-muted-foreground">
            {t("dataDeletion.adminFilterLabel")}
          </label>
          <select
            id="deletion-status"
            value={filter}
            onChange={(e) => setFilter(e.target.value as DeletionStatusFilter)}
            className="rounded-none border border-rule bg-parchment px-3 py-1.5 text-sm text-foreground focus:outline-none focus:border-ink"
          >
            {FILTERS.map((f) => (
              <option key={f} value={f}>
                {f === "all" ? t("dataDeletion.adminFilterAll") : statusLabel(f)}
              </option>
            ))}
          </select>
        </div>

        {processError && (
          <p role="alert" className="mb-6 border-l-2 border-l-oxblood bg-parchment-deep p-3 text-sm text-ink">
            {processError}
          </p>
        )}

        {isError && (
          <div role="alert" className="mb-6">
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
          <div className="flex items-center gap-2 py-12 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            {t("common.loading")}
          </div>
        ) : !isError && requests.length === 0 ? (
          <p className="py-12 text-sm text-muted-foreground">
            {filter === "pending" ? t("dataDeletion.adminEmpty") : t("dataDeletion.adminEmptyFiltered")}
          </p>
        ) : requests.length > 0 ? (
          <div className="overflow-x-auto border border-rule">
            <table className="w-full text-sm">
              <thead className="bg-parchment-deep text-left">
                <tr className="font-mono text-xs uppercase tracking-wider text-ink-soft">
                  <th className="px-4 py-2 font-normal">ID</th>
                  <th className="px-4 py-2 font-normal">{t("dataDeletion.adminColUser")}</th>
                  <th className="px-4 py-2 font-normal">{t("dataDeletion.adminColType")}</th>
                  <th className="px-4 py-2 font-normal">{t("dataDeletion.adminColData")}</th>
                  <th className="px-4 py-2 font-normal">{t("dataDeletion.adminColRequested")}</th>
                  <th className="px-4 py-2 font-normal">{t("dataDeletion.adminColStatus")}</th>
                  <th className="px-4 py-2" />
                </tr>
              </thead>
              <tbody>
                {requests.map((r) => (
                  <tr key={r.id} className="border-t border-rule align-top">
                    <td className="px-4 py-3 font-mono text-xs">{r.id}</td>
                    <td className="px-4 py-3 font-mono text-xs">{r.user_id}</td>
                    <td className="px-4 py-3">{r.request_type.replace(/_/g, " ")}</td>
                    <td className="px-4 py-3 font-mono text-xs">{r.data_types.join(", ") || "—"}</td>
                    <td className="px-4 py-3">{formatDate(r.created_at)}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={r.status} label={statusLabel(r.status)} size="sm" />
                    </td>
                    <td className="px-4 py-3 text-right">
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
        ) : null}

        <Dialog open={confirming !== null} onOpenChange={(open) => !open && setConfirming(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t("dataDeletion.adminConfirmTitle")}</DialogTitle>
              <DialogDescription>{t("dataDeletion.adminConfirmBody")}</DialogDescription>
            </DialogHeader>
            {confirming && (
              <p className="font-mono text-xs break-all">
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
      </div>
    </div>
  );
}
