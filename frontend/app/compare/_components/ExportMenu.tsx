"use client";

import { useState } from "react";
import { toast } from "sonner";

import { Download, Link2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTranslation } from "@/contexts/LanguageContext";
import { downloadCompareCsv } from "@/lib/compare/api";
import type { CompareRequest } from "@/lib/compare/types";
import logger from "@/lib/logger";

const log = logger.child("CompareExport");

/** CSV export of the current comparison + copy-permalink. */
export function ExportMenu({
  request,
  permalink,
  onExport,
}: {
  request: CompareRequest;
  permalink: string;
  /** Replaces the default `POST /compare/export` of `request` (the pair page exports its own CSV). */
  onExport?: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const [exporting, setExporting] = useState(false);

  const exportCsv = async () => {
    setExporting(true);
    try {
      await (onExport ? onExport() : downloadCompareCsv(request));
    } catch (error) {
      log.error("CSV export failed", error);
      toast.error(t("compare.loadError"));
    } finally {
      setExporting(false);
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(permalink);
      toast.success(t("compare.linkCopied"));
    } catch (error) {
      log.error("Copy link failed", error);
      toast.error(t("common.error"));
    }
  };

  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" onClick={() => void exportCsv()} disabled={exporting}>
        {exporting ? <Loader2 className="animate-spin" aria-hidden /> : <Download aria-hidden />}
        {t("compare.exportCsv")}
      </Button>
      <Button variant="outline" onClick={() => void copyLink()}>
        <Link2 aria-hidden />
        {t("compare.copyLink")}
      </Button>
    </div>
  );
}
