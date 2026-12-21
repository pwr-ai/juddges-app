"use client";

import { useTranslation } from "@/contexts/LanguageContext";
import type { ResultView } from "@/lib/extractions/use-extracted-data-filters";

export interface ViewToggleProps {
  view: ResultView;
  onChange: (view: ResultView) => void;
}

/** List | Statistics segmented control (#708). */
export function ViewToggle({ view, onChange }: ViewToggleProps) {
  const { t } = useTranslation();
  const options: { value: ResultView; label: string }[] = [
    { value: "list", label: t("extraction.listView") },
    { value: "stats", label: t("extraction.statsView") },
  ];
  return (
    <div role="radiogroup" aria-label={t("extraction.statsView")} className="inline-flex h-8 items-center rounded-md bg-muted p-0.5 text-[13px]">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={view === o.value}
          onClick={() => onChange(o.value)}
          className={
            view === o.value
              ? "inline-flex h-7 items-center rounded-sm bg-card px-2.5 font-medium text-foreground shadow-xs"
              : "inline-flex h-7 items-center rounded-sm px-2.5 text-ink-soft transition-colors hover:text-foreground"
          }
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
