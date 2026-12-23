"use client";

import React from "react";

import { cn } from "@/lib/utils";
import { useOptionalTranslation } from "@/contexts/LanguageContext";
import type { TranslationKey } from "@/lib/i18n/types";
import type { SearchMode } from "@/lib/store/searchStore";

export interface SearchModeToggleProps {
  mode: SearchMode;
  onChange: (mode: SearchMode) => void;
  disabled?: boolean;
  className?: string;
}

const OPTIONS: Array<{ value: SearchMode; label: TranslationKey; hint: TranslationKey }> = [
  { value: "text", label: "search.modeText", hint: "search.modeTextHint" },
  { value: "hybrid", label: "search.modeHybrid", hint: "search.modeHybridHint" },
  { value: "vector", label: "search.modeVector", hint: "search.modeVectorHint" },
];

export function SearchModeToggle({
  mode,
  onChange,
  disabled,
  className,
}: SearchModeToggleProps): React.JSX.Element {
  const { t } = useOptionalTranslation();
  return (
    <div
      role="radiogroup"
      aria-label={t("search.filterSearchMode")}
      className={cn(
        "inline-flex h-9 w-full items-stretch rounded-md bg-muted p-0.5 text-sm",
        className
      )}
    >
      {OPTIONS.map((opt) => {
        const selected = mode === opt.value;
        const label = t(opt.label);
        const hint = t(opt.hint);
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={`${label} — ${hint}`}
            title={hint}
            disabled={disabled}
            onClick={() => onChange(opt.value)}
            className={cn(
              "flex-1 rounded-sm px-3 font-medium transition-[background-color,color,box-shadow] duration-150",
              "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
              selected
                ? "bg-card text-foreground shadow-xs"
                : "text-ink-soft hover:text-foreground",
              disabled && "cursor-not-allowed opacity-50"
            )}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}
