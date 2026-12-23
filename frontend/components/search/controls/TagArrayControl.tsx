"use client";
import React, { useState, useMemo } from "react";
import type { BaseFilterValue } from "@/lib/store/searchStore";

export interface TagArrayControlProps {
  label: string;
  description?: string;
  value: Extract<BaseFilterValue, { kind: "tag_array" }> | undefined;
  onChange: (next: Extract<BaseFilterValue, { kind: "tag_array" }> | undefined) => void;
  facetCounts?: Record<string, number>;
  onQueryChange?: (q: string) => void;
  disabled?: boolean;
}

export function TagArrayControl({
  label, description, value, onChange, facetCounts, onQueryChange, disabled,
}: TagArrayControlProps) {
  const [input, setInput] = useState("");
  const selected = useMemo(() => value?.values ?? [], [value?.values]);

  const suggestions = useMemo(() => {
    if (!facetCounts) return [] as Array<[string, number]>;
    const q = input.toLowerCase();
    return Object.entries(facetCounts)
      .filter(([k]) => !selected.includes(k) && k.toLowerCase().includes(q))
      .sort((a, b) => b[1] - a[1])
      .slice(0, 20);
  }, [facetCounts, input, selected]);

  const update = (next: string[]) => {
    if (next.length === 0) onChange(undefined);
    else onChange({ kind: "tag_array", values: next });
  };
  const add = (v: string) => {
    if (selected.includes(v)) return;
    update([...selected, v]);
    setInput("");
  };
  const remove = (v: string) => update(selected.filter((s) => s !== v));

  return (
    <div>
      <label className="mb-1 block text-[13px] font-medium text-foreground">{label}</label>
      {description && (
        <div className="mb-1.5 text-xs leading-5 text-ink-muted">{description}</div>
      )}
      <div className="flex min-h-9 flex-wrap items-center gap-1 rounded-md border border-input bg-card px-2 py-1 focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50">
        {selected.map((v) => (
          <span
            key={v}
            className="inline-flex items-center gap-1 rounded-sm bg-muted px-1.5 py-0.5 text-xs text-foreground"
          >
            {v}
            <button
              type="button"
              aria-label={`Remove ${v}`}
              onClick={() => remove(v)}
              disabled={disabled}
              className="leading-none"
            >
              ×
            </button>
          </span>
        ))}
        <input
          type="text"
          disabled={disabled}
          aria-label={label}
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            onQueryChange?.(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && input.trim()) {
              e.preventDefault();
              add(input.trim());
            }
          }}
          className="min-w-[6ch] flex-1 bg-transparent text-sm text-foreground outline-none"
        />
      </div>
      {suggestions.length > 0 && (
        <ul className="mt-1 max-h-40 overflow-y-auto rounded-md border border-border bg-card py-1 text-sm shadow-sm">
          {suggestions.map(([v, n]) => (
            <li key={v}>
              <button
                type="button"
                onClick={() => add(v)}
                className="flex w-full items-center justify-between px-2.5 py-1.5 text-foreground hover:bg-muted"
              >
                <span>{v}</span>
                <span className="text-xs tabular-nums text-ink-muted">{n}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
