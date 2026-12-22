"use client";

import { useTranslation } from "@/contexts/LanguageContext";
import { formatNumber } from "@/lib/i18n/utils";
import { SCALE_STOPS } from "@/lib/extractions/aggregate-fields";

export interface ScaleSliderProps {
  cohortTotal: number;
  sampleSize: number | undefined;
  seed: number;
  onChange: (sampleSize: number | undefined) => void;
  onReshuffle: () => void;
}

/**
 * Discrete sample-size stops 10 · 50 · 100 · 1,000 · 5,000 · all (#708).
 * Stops larger than the cohort are disabled; "all" is `undefined`. A
 * `sampleSize` above the cohort (URL from a wider cohort) displays as "all".
 */
export function ScaleSlider({ cohortTotal, sampleSize, seed, onChange, onReshuffle }: ScaleSliderProps) {
  const { t, locale = "en" } = useTranslation();
  const effective = sampleSize !== undefined && sampleSize > cohortTotal ? undefined : sampleSize;
  const stops: { value: number | undefined; label: string }[] = [
    ...SCALE_STOPS.map((n) => ({ value: n, label: formatNumber(n, locale) })),
    { value: undefined, label: t("extraction.statsAll") },
  ];
  return (
    <div className="flex flex-wrap items-center gap-2 text-[13px] text-ink-soft">
      <span>{t("extraction.statsScale")}</span>
      <div role="radiogroup" aria-label={t("extraction.statsScale")} className="inline-flex h-8 items-center rounded-md bg-muted p-0.5 text-[13px] tabular-nums">
        {stops.map((s) => {
          const disabled = s.value !== undefined && s.value > cohortTotal;
          const checked = s.value === effective;
          return (
            <button
              key={s.label}
              type="button"
              role="radio"
              aria-checked={checked}
              disabled={disabled}
              onClick={() => onChange(s.value)}
              className={
                checked
                  ? "inline-flex h-7 items-center rounded-sm bg-card px-2.5 font-medium text-foreground shadow-xs"
                  : "inline-flex h-7 items-center rounded-sm px-2.5 text-ink-soft transition-colors hover:text-foreground disabled:opacity-40"
              }
            >
              {s.label}
            </button>
          );
        })}
      </div>
      {effective !== undefined && (
        <>
          <span>{t("extraction.statsSeed", { seed: String(seed) })}</span>
          <button type="button" onClick={onReshuffle} className="underline hover:text-foreground">
            {t("extraction.statsReshuffle")}
          </button>
        </>
      )}
    </div>
  );
}
