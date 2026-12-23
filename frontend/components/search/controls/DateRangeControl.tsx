"use client";
import React from "react";
import type { BaseFilterValue, BaseNumericRange } from "@/lib/store/searchStore";
import { dateToEpochSeconds, epochSecondsToDate } from "@/lib/extractions/epoch-date";

export interface DateRangeControlProps {
  label: string;
  description?: string;
  value: Extract<BaseFilterValue, { kind: "date_range" }> | undefined;
  onChange: (next: Extract<BaseFilterValue, { kind: "date_range" }> | undefined) => void;
  disabled?: boolean;
}

export function DateRangeControl({
  label, description, value, onChange, disabled,
}: DateRangeControlProps) {
  const range = value?.range ?? {};
  const emit = (side: "min" | "max", iso: string) => {
    const next: BaseNumericRange = { ...range, [side]: dateToEpochSeconds(iso) };
    if (next.min === undefined && next.max === undefined) onChange(undefined);
    else onChange({ kind: "date_range", range: next });
  };
  return (
    <div>
      <label className="mb-1 block text-[13px] font-medium text-foreground">{label}</label>
      {description && (
        <div className="mb-1.5 text-xs leading-5 text-ink-muted">{description}</div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="date" disabled={disabled}
          value={epochSecondsToDate(range.min)}
          aria-label={`${label} minimum`}
          onChange={(e) => emit("min", e.target.value)}
          className="h-9 min-w-0 flex-1 basis-[130px] rounded-md border border-input bg-card px-2.5 text-sm tabular-nums text-foreground transition-[border-color,box-shadow] focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50"
        />
        <span className="text-ink-muted" aria-hidden>–</span>
        <input
          type="date" disabled={disabled}
          value={epochSecondsToDate(range.max)}
          aria-label={`${label} maximum`}
          onChange={(e) => emit("max", e.target.value)}
          className="h-9 min-w-0 flex-1 basis-[130px] rounded-md border border-input bg-card px-2.5 text-sm tabular-nums text-foreground transition-[border-color,box-shadow] focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50"
        />
      </div>
    </div>
  );
}
