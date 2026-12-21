"use client";

import { useRef } from "react";

import { useOptionalTranslation } from "@/contexts/LanguageContext";
import type { TranslationKey } from "@/lib/i18n/types";
import { cn } from "@/lib/utils";
import type { SearchEngine } from "@/lib/search/engine";

export type { SearchEngine } from "@/lib/search/engine";

interface EngineOption {
  value: SearchEngine;
  labelKey: TranslationKey;
  descriptionKey: TranslationKey;
}

/** Labels and one-line descriptions live in the i18n catalogs (`search.engine*`). */
export const ENGINE_OPTIONS: readonly EngineOption[] = [
  {
    value: "full",
    labelKey: "search.engineFullLabel",
    descriptionKey: "search.engineFullDescription",
  },
  {
    value: "curated",
    labelKey: "search.engineCuratedLabel",
    descriptionKey: "search.engineCuratedDescription",
  },
];

/** Results-header label of the active engine. */
export const ENGINE_RESULTS_KEY: Record<SearchEngine, TranslationKey> = {
  full: "search.engineFullResults",
  curated: "search.engineCuratedResults",
};

/** "Mode · corpus" split, so the mode name and the corpus get their own type. */
function splitLabel(label: string): [string, string | null] {
  const at = label.indexOf(" · ");
  return at < 0 ? [label, null] : [label.slice(0, at), label.slice(at + 3)];
}

/**
 * Top-level switch between the full corpus and the curated set, shown right
 * above the query input. A radiogroup with a roving tab stop: Tab enters the
 * selected option, the arrow keys move and select.
 */
export function SearchEngineSelector({
  value,
  onChange,
  disabled,
  fullUnavailable,
  hint,
}: {
  value: SearchEngine;
  onChange: (engine: SearchEngine) => void;
  disabled?: boolean;
  /** Set for guests: the full corpus needs a session. */
  fullUnavailable?: boolean;
  /** Inline note next to the switch (why an engine was picked, or a suggestion). */
  hint?: React.ReactNode;
}): React.JSX.Element {
  const { t } = useOptionalTranslation();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const isDisabled = (option: EngineOption): boolean =>
    !!disabled || (option.value === "full" && !!fullUnavailable);

  const move = (from: number, step: number): void => {
    for (let i = 1; i <= ENGINE_OPTIONS.length; i += 1) {
      const next = (from + step * i + ENGINE_OPTIONS.length) % ENGINE_OPTIONS.length;
      if (!isDisabled(ENGINE_OPTIONS[next])) {
        refs.current[next]?.focus();
        onChange(ENGINE_OPTIONS[next].value);
        return;
      }
    }
  };

  return (
    <div className="flex w-full flex-col gap-2">
      <div
        role="radiogroup"
        aria-label={t("search.engineSwitchLabel")}
        className="grid w-full grid-cols-1 gap-2 sm:grid-cols-2"
      >
        {ENGINE_OPTIONS.map((option, index) => {
          const selected = option.value === value;
          const optionDisabled = isDisabled(option);
          const [mode, corpus] = splitLabel(t(option.labelKey));
          const unavailable =
            option.value === "full" && fullUnavailable ? t("search.engineFullUnavailable") : null;
          return (
            <button
              key={option.value}
              ref={(el) => {
                refs.current[index] = el;
              }}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-disabled={optionDisabled || undefined}
              tabIndex={selected ? 0 : -1}
              onClick={() => {
                if (!optionDisabled && !selected) onChange(option.value);
              }}
              onKeyDown={(event) => {
                if (event.key === "ArrowRight" || event.key === "ArrowDown") {
                  event.preventDefault();
                  move(index, 1);
                } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
                  event.preventDefault();
                  move(index, -1);
                }
              }}
              className={cn(
                "group flex items-start gap-3 rounded-lg border p-4 text-left",
                "transition-[background-color,border-color,transform] duration-150 active:scale-[0.99]",
                "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                selected
                  ? "border-primary bg-selection"
                  : "border-border bg-card hover:border-input hover:bg-muted",
                optionDisabled && !selected && "cursor-not-allowed opacity-60 hover:border-border hover:bg-card active:scale-100"
              )}
            >
              <span
                aria-hidden
                className={cn(
                  "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border transition-colors duration-150",
                  selected ? "border-primary" : "border-input"
                )}
              >
                <span
                  className={cn(
                    "size-2 rounded-full bg-primary transition-transform duration-150",
                    selected ? "scale-100" : "scale-0"
                  )}
                />
              </span>
              <span className="flex min-w-0 flex-col gap-1">
                <span className="text-sm leading-5">
                  <span className="font-medium text-foreground">{mode}</span>
                  {corpus && <span className="text-ink-muted"> · {corpus}</span>}
                </span>
                <span className="text-[13px] leading-5 text-ink-soft">
                  {unavailable ?? t(option.descriptionKey)}
                </span>
              </span>
            </button>
          );
        })}
      </div>
      {hint && (
        <div
          role="status"
          className="rounded-md bg-muted px-3 py-2 text-sm leading-6 text-foreground"
        >
          {hint}
        </div>
      )}
    </div>
  );
}
