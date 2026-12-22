"use client";

import Link from "next/link";
import { useTranslation } from "@/contexts/LanguageContext";
import { schemaStudioHref } from "@/lib/schemas/studio-url";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface SchemaCreateChooserProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const optionClass =
  "block rounded-lg border border-border bg-card p-4 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * Entry point for schema creation: both paths open Schema Studio
 * (/schemas/new); the assistant path lands with the chat input focused.
 */
export function SchemaCreateChooser({ open, onOpenChange }: SchemaCreateChooserProps) {
  const { t } = useTranslation();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("extraction.schemaChooserTitle")}</DialogTitle>
          <DialogDescription>{t("extraction.schemaChooserDescription")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <Link href={schemaStudioHref(null)} className={optionClass}>
            <span className="block text-[15px] font-medium text-foreground">
              {t("extraction.schemaChooserVisual")}
            </span>
            <span className="mt-1 block text-sm text-ink-soft">
              {t("extraction.schemaChooserVisualDescription")}
            </span>
          </Link>
          <Link href={schemaStudioHref(null, { mode: "assistant" })} className={optionClass}>
            <span className="block text-[15px] font-medium text-foreground">
              {t("extraction.schemaChooserAssistant")}
            </span>
            <span className="mt-1 block text-sm text-ink-soft">
              {t("extraction.schemaChooserAssistantDescription")}
            </span>
          </Link>
        </div>
        <Link
          href="/schemas/base"
          className="text-sm text-ink-soft underline-offset-4 hover:text-foreground hover:underline"
        >
          {t("extraction.schemaChooserBase")}
        </Link>
      </DialogContent>
    </Dialog>
  );
}
