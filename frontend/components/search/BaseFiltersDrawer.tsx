"use client";
import React from "react";
import { ChevronDown } from "lucide-react";
import {
  FIELDS_BY_GROUP,
  GROUP_ORDER,
  GROUP_LABELS,
  formatEnumOptionLabel,
} from "@/lib/extractions/base-schema-filter-config";
import type { BaseFilters, BaseFilterValue } from "@/lib/store/searchStore";
import type { Jurisdiction } from "@/types/base-schema-filter";
import { NumericRangeControl } from "./controls/NumericRangeControl";
import { DateRangeControl } from "./controls/DateRangeControl";
import { BooleanTriControl } from "./controls/BooleanTriControl";
import { EnumMultiControl } from "./controls/EnumMultiControl";
import { TagArrayControl } from "./controls/TagArrayControl";

export interface BaseFiltersDrawerProps {
  /** Current filter state keyed by registry-field name. */
  filters: BaseFilters;
  /** Emitted with `(field, nextValue|undefined)` whenever a control changes. */
  onChange: (field: string, value: BaseFilterValue | undefined) => void;
  /** Scope numeric distribution histograms to one jurisdiction (omit = all). */
  jurisdiction?: Jurisdiction | null;
  /** Clear all filters. */
  onReset: () => void;
  /** Optional facet counts keyed by registry-field name for tag_array autocomplete. */
  facetCounts?: Record<string, Record<string, number>>;
  /** Optional callback when the user types into a tag_array input. */
  onTagQueryChange?: (field: string, q: string) => void;
  /** Disable all controls (e.g. while a search is in flight). */
  disabled?: boolean;
  /** Render expanded on first mount. Defaults to collapsed. */
  defaultOpen?: boolean;
  /**
   * Hide the drawer's own "Filters" toggle and keep it permanently expanded.
   * For callers that already gate the drawer's mount behind their own
   * toggle, so there is only one expand/collapse control on screen.
   */
  hideToggle?: boolean;
}

export function BaseFiltersDrawer({
  filters,
  onChange,
  onReset,
  jurisdiction,
  facetCounts,
  onTagQueryChange,
  disabled,
  defaultOpen = false,
  hideToggle = false,
}: BaseFiltersDrawerProps): React.JSX.Element {
  const [open, setOpen] = React.useState(defaultOpen || hideToggle);
  const activeCount = Object.values(filters).filter(Boolean).length;
  const regionId = React.useId();
  const label = (
    <>
      Filters
      {activeCount > 0 && (
        <span className="rounded-full bg-muted px-1.5 py-0.5 text-xs tabular-nums text-foreground">
          {activeCount} active
        </span>
      )}
    </>
  );
  return (
    <div
      data-testid="advanced-filters-drawer"
      className="space-y-4 rounded-lg border border-border bg-card p-4"
    >
      <div className="flex items-center justify-between gap-2">
        {hideToggle ? (
          <span className="flex items-center gap-2 text-[13px] font-medium text-ink-soft">
            {label}
          </span>
        ) : (
          <button
            type="button"
            onClick={() => setOpen((prev) => !prev)}
            aria-expanded={open}
            aria-controls={regionId}
            className="-ml-2 inline-flex h-8 items-center gap-2 rounded-md px-2 text-[13px] font-medium text-foreground transition-colors hover:bg-muted"
          >
            <ChevronDown
              aria-hidden
              className={`size-4 text-ink-muted transition-transform duration-200 motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
            />
            {label}
          </button>
        )}
        <button
          type="button"
          onClick={onReset}
          disabled={disabled || activeCount === 0}
          className="inline-flex h-8 items-center rounded-md px-2 text-[13px] font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50"
        >
          Reset{activeCount > 0 ? ` (${activeCount})` : ""}
        </button>
      </div>
      {open && (
        <div id={regionId} className="space-y-4">
        {GROUP_ORDER.map((group) => {
          const fields = (FIELDS_BY_GROUP[group] ?? []).filter(
            (cfg) => cfg.control !== "substring",
          );
          if (fields.length === 0) return null;
          return (
            <section key={group} className="space-y-3">
              <h3 className="text-[13px] font-medium text-ink-soft">
                {GROUP_LABELS[group]}
              </h3>
              {fields.map((cfg) => {
                const v = filters[cfg.field];
                const setVal = (next: BaseFilterValue | undefined) =>
                  onChange(cfg.field, next);
                switch (cfg.control) {
                  case "numeric_range":
                    return (
                      <NumericRangeControl
                        key={cfg.field}
                        field={cfg.field}
                        jurisdiction={jurisdiction}
                        label={cfg.label}
                        description={cfg.help}
                        value={v?.kind === "numeric_range" ? v : undefined}
                        onChange={setVal}
                        showDistribution={cfg.showDistribution}
                        disabled={disabled}
                      />
                    );
                  case "date_range":
                    return (
                      <DateRangeControl
                        key={cfg.field}
                        label={cfg.label}
                        description={cfg.help}
                        value={v?.kind === "date_range" ? v : undefined}
                        onChange={setVal}
                        disabled={disabled}
                      />
                    );
                  case "boolean_tri":
                    return (
                      <BooleanTriControl
                        key={cfg.field}
                        label={cfg.label}
                        description={cfg.help}
                        value={v?.kind === "boolean_tri" ? v : undefined}
                        onChange={setVal}
                        disabled={disabled}
                      />
                    );
                  case "enum_multi":
                    return (
                      <EnumMultiControl
                        key={cfg.field}
                        label={cfg.label}
                        description={cfg.help}
                        options={cfg.enumValues ?? []}
                        optionLabel={(optValue) => formatEnumOptionLabel(cfg.field, optValue)}
                        value={
                          v?.kind === "enum_multi"
                            ? v
                            : // toDrawerFilters (URL/RPC arrays) yields tag_array for
                              // every array; read it back as the enum selection.
                              v?.kind === "tag_array"
                              ? { kind: "enum_multi", values: v.values }
                              : undefined
                        }
                        onChange={setVal}
                        disabled={disabled}
                      />
                    );
                  case "tag_array":
                    return (
                      <TagArrayControl
                        key={cfg.field}
                        label={cfg.label}
                        description={cfg.help}
                        value={v?.kind === "tag_array" ? v : undefined}
                        onChange={setVal}
                        facetCounts={facetCounts?.[cfg.field]}
                        onQueryChange={
                          onTagQueryChange
                            ? (q) => onTagQueryChange(cfg.field, q)
                            : undefined
                        }
                        disabled={disabled}
                      />
                    );
                  case "substring":
                    return null; // belongs on /search/extractions only
                }
              })}
            </section>
          );
        })}
        </div>
      )}
    </div>
  );
}
