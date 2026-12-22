"use client";
import React from "react";
import type { BaseFilterValue } from "@/lib/store/searchStore";

export interface BooleanTriControlProps {
  label: string;
  description?: string;
  value: Extract<BaseFilterValue, { kind: "boolean_tri" }> | undefined;
  onChange: (next: Extract<BaseFilterValue, { kind: "boolean_tri" }> | undefined) => void;
  disabled?: boolean;
}

// Declared at module scope, not inside BooleanTriControl. A component created
// during render gets a new identity every time, so React unmounts and remounts
// the buttons on each render instead of updating them — losing focus mid-click.
function Pill({
  active,
  text,
  action,
  disabled,
}: {
  active: boolean;
  text: string;
  action: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={action}
      className={`inline-flex h-7 items-center rounded-sm px-2.5 text-[13px] transition-colors ${
        active ? "bg-card font-medium text-foreground shadow-xs" : "text-ink-soft hover:text-foreground"
      } disabled:opacity-50`}
    >
      {text}
    </button>
  );
}

export function BooleanTriControl({ label, description, value, onChange, disabled }: BooleanTriControlProps) {
  const v = value?.value;
  const set = (next: true | false | undefined) => {
    if (next === undefined) onChange(undefined);
    else onChange({ kind: "boolean_tri", value: next });
  };
  return (
    <div>
      <label className="mb-1 block text-[13px] font-medium text-foreground">{label}</label>
      {description && (
        <div className="mb-1.5 text-xs leading-5 text-ink-muted">{description}</div>
      )}
      <div className="inline-flex h-8 items-center rounded-md bg-muted p-0.5">
        <Pill active={v === undefined} text="Any" action={() => set(undefined)} disabled={disabled} />
        <Pill active={v === true} text="Yes" action={() => set(true)} disabled={disabled} />
        <Pill active={v === false} text="No" action={() => set(false)} disabled={disabled} />
      </div>
    </div>
  );
}
