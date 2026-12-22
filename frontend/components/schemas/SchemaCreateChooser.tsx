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
  "block border border-rule bg-parchment p-4 transition-colors hover:border-pwr-red focus-visible:outline-2 focus-visible:outline-pwr-red";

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
            <span className="block font-display text-base text-ink">
              {t("extraction.schemaChooserVisual")}
            </span>
            <span className="mt-1 block text-sm text-ink-soft">
              {t("extraction.schemaChooserVisualDescription")}
            </span>
          </Link>
          <Link href={schemaStudioHref(null, { mode: "assistant" })} className={optionClass}>
            <span className="block font-display text-base text-ink">
              {t("extraction.schemaChooserAssistant")}
            </span>
            <span className="mt-1 block text-sm text-ink-soft">
              {t("extraction.schemaChooserAssistantDescription")}
            </span>
          </Link>
        </div>
        <Link
          href="/schemas/base"
          className="text-sm text-ink-soft underline-offset-4 hover:text-pwr-red hover:underline"
        >
          {t("extraction.schemaChooserBase")}
        </Link>
      </DialogContent>
    </Dialog>
  );
}
