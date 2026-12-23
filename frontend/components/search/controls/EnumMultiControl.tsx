"use client";
import React from "react";
import type { BaseFilterValue } from "@/lib/store/searchStore";

export interface EnumMultiControlProps {
  label: string;
  description?: string;
  options: readonly string[];
  optionLabel?: (v: string) => string;
  value: Extract<BaseFilterValue, { kind: "enum_multi" }> | undefined;
  onChange: (next: Extract<BaseFilterValue, { kind: "enum_multi" }> | undefined) => void;
  disabled?: boolean;
}

export function EnumMultiControl({
  label, description, options, optionLabel, value, onChange, disabled,
}: EnumMultiControlProps) {
  const selected = new Set(value?.values ?? []);
  const toggle = (v: string) => {
    const next = new Set(selected);
    if (next.has(v)) next.delete(v);
    else next.add(v);
    if (next.size === 0) onChange(undefined);
    else onChange({ kind: "enum_multi", values: Array.from(next) });
  };
  return (
    <fieldset className="border-0 p-0">
      <legend className="mb-1 text-[13px] font-medium text-foreground">{label}</legend>
      {description && (
        <div className="mb-1.5 text-xs leading-5 text-ink-muted">{description}</div>
      )}
      <div className="grid grid-cols-2 gap-x-3 gap-y-0.5">
        {options.map((opt) => {
          const text = optionLabel?.(opt) ?? opt;
          return (
            <label
              key={opt}
              className="flex min-h-7 cursor-pointer items-center gap-2 text-[13px] text-foreground"
            >
              <input
                type="checkbox" disabled={disabled}
                checked={selected.has(opt)}
                onChange={() => toggle(opt)}
                aria-label={text}
                className="size-3.5 shrink-0 accent-[var(--primary)]"
              />
              <span>{text}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
