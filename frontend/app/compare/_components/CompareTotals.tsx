"use client";

import { useTranslation } from "@/contexts/LanguageContext";

/** N_UK / N_PL: the two result-set sizes every share below is drawn from. */
export function CompareTotals({ totals }: { totals: Record<string, number> }) {
  const { t, locale } = useTranslation();
  const fmt = new Intl.NumberFormat(locale);
  const rows = [
    { key: "UK", label: t("compare.matchingUk"), value: totals.UK ?? 0 },
    { key: "PL", label: t("compare.matchingPl"), value: totals.PL ?? 0 },
  ];
  return (
    <section aria-label={t("compare.matching")} className="flex flex-col gap-2">
      <h2 className="text-sm text-ink-muted">{t("compare.matching")}</h2>
      <dl className="flex gap-8">
        {rows.map((row) => (
          <div key={row.key} className="flex flex-col">
            <dt className="text-[13px] text-ink-soft">{row.label}</dt>
            <dd className="text-2xl font-medium tabular-nums text-foreground">{fmt.format(row.value)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
