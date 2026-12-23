"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Loader2 } from "lucide-react";

import { StatusBadge } from "@/components/editorial";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useOptionalTranslation } from "@/contexts/LanguageContext";
import type { TranslationKey } from "@/lib/i18n/types";

type RequestType = "full_deletion" | "anonymization" | "partial_deletion";
type RequestStatus = "pending" | "in_progress" | "completed" | "failed";

interface OwnDeletionRequest {
  id: string;
  request_type: RequestType;
  data_types: string[];
  status: RequestStatus;
  created_at: string;
  completed_at: string | null;
}

const DATA_TYPES: { id: string; labelKey: TranslationKey }[] = [
  { id: "audit_logs", labelKey: "dataDeletion.dataTypeAuditLogs" },
  { id: "analytics", labelKey: "dataDeletion.dataTypeAnalytics" },
  { id: "feedback", labelKey: "dataDeletion.dataTypeFeedback" },
  { id: "search_queries", labelKey: "dataDeletion.dataTypeSearchQueries" },
  { id: "user_consent", labelKey: "dataDeletion.dataTypeUserConsent" },
];

// The backend processor has no anonymizer for consent records, and an
// anonymization request with no data types is "completed" without doing
// anything, so the list is always sent explicitly.
const ANONYMIZABLE = DATA_TYPES.filter((d) => d.id !== "user_consent").map((d) => d.id);
const ALL_TYPES = DATA_TYPES.map((d) => d.id);

const TYPE_OPTIONS: { type: RequestType; labelKey: TranslationKey; bodyKey: TranslationKey }[] = [
  { type: "full_deletion", labelKey: "dataDeletion.typeFullLabel", bodyKey: "dataDeletion.typeFullBody" },
  {
    type: "anonymization",
    labelKey: "dataDeletion.typeAnonymizeLabel",
    bodyKey: "dataDeletion.typeAnonymizeBody",
  },
  {
    type: "partial_deletion",
    labelKey: "dataDeletion.typePartialLabel",
    bodyKey: "dataDeletion.typePartialBody",
  },
];

const STATUS_KEYS: Record<RequestStatus, TranslationKey> = {
  pending: "dataDeletion.statusPending",
  in_progress: "dataDeletion.statusInProgress",
  completed: "dataDeletion.statusCompleted",
  failed: "dataDeletion.statusFailed",
};

async function fetchOwnRequests(): Promise<OwnDeletionRequest[]> {
  const response = await fetch("/api/legal/data-deletion");
  if (!response.ok) throw new Error(`status ${response.status}`);
  const body = (await response.json()) as { requests: OwnDeletionRequest[] };
  return body.requests;
}

export function DataDeletionSection() {
  const { t, locale } = useOptionalTranslation();
  const [requests, setRequests] = useState<OwnDeletionRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [requestType, setRequestType] = useState<RequestType>("full_deletion");
  const [partialTypes, setPartialTypes] = useState<string[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [understood, setUnderstood] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(false);

  const loadRequests = useCallback(async () => {
    try {
      setRequests(await fetchOwnRequests());
      setLoadError(false);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  // `loading` starts true; the mount fetch only sets state once it resolves.
  useEffect(() => {
    let cancelled = false;
    fetchOwnRequests()
      .then((next) => {
        if (cancelled) return;
        setRequests(next);
        setLoadError(false);
      })
      .catch(() => {
        if (!cancelled) setLoadError(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const dataTypes =
    requestType === "full_deletion" ? ALL_TYPES : requestType === "anonymization" ? ANONYMIZABLE : partialTypes;
  const canReview = dataTypes.length > 0;

  const closeDialog = () => {
    setConfirming(false);
    setUnderstood(false);
  };

  const submit = async () => {
    setSubmitting(true);
    setSubmitError(false);
    try {
      const response = await fetch("/api/legal/data-deletion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ request_type: requestType, data_types: dataTypes }),
      });
      if (!response.ok) throw new Error(`status ${response.status}`);
      closeDialog();
      await loadRequests();
    } catch {
      setSubmitError(true);
    } finally {
      setSubmitting(false);
    }
  };

  const formatDate = (iso: string) => new Date(iso).toLocaleDateString(locale);

  return (
    <section aria-label={t("dataDeletion.title")} className="space-y-4">
      <div>
        <h2 className="font-sans text-base font-medium leading-6 tracking-normal text-foreground">{t("dataDeletion.title")}</h2>
        <p className="mt-1 max-w-2xl text-sm leading-6 text-ink-soft">{t("dataDeletion.description")}</p>
      </div>

      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium">{t("dataDeletion.typeLegend")}</legend>
        {TYPE_OPTIONS.map((option) => (
          <div key={option.type} className="space-y-1">
            <label className="flex min-h-8 cursor-pointer items-center gap-2 text-sm">
              <input
                type="radio"
                name="deletion-type"
                value={option.type}
                checked={requestType === option.type}
                onChange={() => setRequestType(option.type)}
                className="size-4 accent-primary"
              />
              {t(option.labelKey)}
            </label>
            {requestType === option.type && (
              <p className="ml-6 max-w-2xl text-sm leading-6 text-ink-soft">
                {t(option.bodyKey)}
              </p>
            )}
          </div>
        ))}
      </fieldset>

      {requestType === "partial_deletion" && (
        <fieldset className="space-y-2">
          <legend className="mb-1 text-sm font-medium">{t("dataDeletion.dataTypesLegend")}</legend>
          {DATA_TYPES.map((d) => (
            <label key={d.id} className="flex min-h-8 cursor-pointer items-center gap-2 text-sm">
              <Checkbox
                checked={partialTypes.includes(d.id)}
                onCheckedChange={(checked) =>
                  setPartialTypes((prev) =>
                    checked === true ? [...prev, d.id] : prev.filter((id) => id !== d.id),
                  )
                }
              />
              {t(d.labelKey)}
            </label>
          ))}
        </fieldset>
      )}

      <Button variant="destructive" size="sm" disabled={!canReview} onClick={() => setConfirming(true)}>
        {t("dataDeletion.reviewButton")}
      </Button>

      <div className="space-y-2 border-t border-border pt-5">
        <h3 className="font-sans text-sm font-medium tracking-normal text-foreground">{t("dataDeletion.yourRequests")}</h3>
        {loadError ? (
          <p role="alert" className="flex items-center gap-2 text-sm text-destructive">
            <AlertCircle className="size-4" aria-hidden />
            {t("dataDeletion.loadFailed")}
          </p>
        ) : loading ? (
          <p className="text-sm text-ink-muted">{t("common.loading")}</p>
        ) : requests.length === 0 ? (
          <p className="text-sm text-ink-muted">{t("dataDeletion.noRequests")}</p>
        ) : (
          <ul aria-label={t("dataDeletion.yourRequests")} className="divide-y divide-border rounded-md border border-border">
            {requests.map((r) => (
              <li key={r.id} className="flex items-start justify-between gap-4 px-4 py-3">
                <div className="min-w-0 text-sm">
                  <p>{t(TYPE_OPTIONS.find((o) => o.type === r.request_type)?.labelKey ?? "dataDeletion.title")}</p>
                  <p className="text-xs tabular-nums text-ink-muted">
                    {t("dataDeletion.requestedOn", { date: formatDate(r.created_at) })}
                    {r.completed_at
                      ? ` · ${t("dataDeletion.completedOn", { date: formatDate(r.completed_at) })}`
                      : ""}
                  </p>
                  {r.status === "failed" && (
                    <p className="mt-1 text-xs text-ink-soft">{t("dataDeletion.failedHint")}</p>
                  )}
                </div>
                <StatusBadge status={r.status} label={t(STATUS_KEYS[r.status])} size="sm" />
              </li>
            ))}
          </ul>
        )}
      </div>

      <Dialog open={confirming} onOpenChange={(open) => !open && closeDialog()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("dataDeletion.confirmTitle")}</DialogTitle>
            <DialogDescription>{t("dataDeletion.confirmBody")}</DialogDescription>
          </DialogHeader>
          <p className="text-sm font-medium">
            {t(TYPE_OPTIONS.find((o) => o.type === requestType)?.labelKey ?? "dataDeletion.title")}
          </p>
          <ul className="list-disc pl-5 text-sm text-ink-soft">
            {DATA_TYPES.filter((d) => dataTypes.includes(d.id)).map((d) => (
              <li key={d.id}>{t(d.labelKey)}</li>
            ))}
          </ul>
          <label className="flex min-h-8 cursor-pointer items-center gap-2 text-sm">
            <Checkbox checked={understood} onCheckedChange={(checked) => setUnderstood(checked === true)} />
            {t("dataDeletion.confirmCheckbox")}
          </label>
          {submitError && (
            <p role="alert" className="flex items-center gap-2 text-sm text-destructive">
              <AlertCircle className="size-4" aria-hidden />
              {t("dataDeletion.submitFailed")}
            </p>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={closeDialog}>
              {t("common.cancel")}
            </Button>
            <Button variant="destructive" disabled={!understood || submitting} onClick={submit}>
              {submitting && <Loader2 className="size-4 animate-spin" aria-hidden />}
              {t("dataDeletion.submitButton")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
