"use client";

import * as React from "react";
import { useState, useEffect, useCallback } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { Textarea } from "@/components/ui/textarea";

/**
 * Props for the ExtractionInstructionsPanel component
 */
interface ExtractionInstructionsPanelProps {
  /** Current value of the extraction instructions */
  value: string;
  /** Callback when value changes */
  onChange: (value: string) => void;
  /** Whether the panel is disabled */
  disabled?: boolean;
  /** Placeholder text */
  placeholder?: string;
  /** Maximum character length */
  maxLength?: number;
  /** Debounce delay for onChange in milliseconds */
  debounceMs?: number;
}

/**
 * ExtractionInstructionsPanel - Collapsible panel for extraction context
 *
 * Provides a text area for users to enter extraction instructions/context
 * that will be passed to the LLM during schema generation.
 */
export function ExtractionInstructionsPanel({
  value,
  onChange,
  disabled = false,
  placeholder = "For example: Polish appellate judgments from 2020 to 2024 on contractual liability and damages",
  maxLength = 5000,
  debounceMs = 500,
}: ExtractionInstructionsPanelProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [localValue, setLocalValue] = useState(value);

  // Sync local value with prop value (previous-value pattern, during render)
  const [prevValue, setPrevValue] = useState(value);
  if (value !== prevValue) {
    setPrevValue(value);
    setLocalValue(value);
  }

  // Debounced onChange
  useEffect(() => {
    const timer = setTimeout(() => {
      if (localValue !== value) {
        onChange(localValue);
      }
    }, debounceMs);

    return () => clearTimeout(timer);
  }, [localValue, value, onChange, debounceMs]);

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      const newValue = e.target.value;
      if (newValue.length <= maxLength) {
        setLocalValue(newValue);
      }
    },
    [maxLength]
  );

  const characterCount = localValue.length;
  const isNearLimit = characterCount > maxLength * 0.9;

  return (
    <div className="rounded-md border border-border bg-card">
      <button
        type="button"
        onClick={() => setIsExpanded(!isExpanded)}
        disabled={disabled}
        aria-expanded={isExpanded}
        className={cn(
          "flex h-9 w-full items-center gap-2 rounded-md px-3 text-left text-sm",
          "transition-colors duration-150 hover:bg-muted active:bg-muted",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          disabled && "cursor-not-allowed opacity-50"
        )}
      >
        <ChevronRight
          className={cn("size-4 shrink-0 text-ink-muted transition-transform duration-200 ease-out-editorial", isExpanded && "rotate-90")}
          aria-hidden
        />
        <span className="shrink-0 text-foreground">About these judgments</span>
        {localValue && !isExpanded && (
          <span className="ml-auto min-w-0 truncate text-ink-muted">{localValue}</span>
        )}
      </button>

      <div className={cn("px-3 pb-3", !isExpanded && "hidden")}>
        <Textarea
          value={localValue}
          onChange={handleChange}
          placeholder={placeholder}
          disabled={disabled}
          rows={3}
          aria-label="About these judgments"
          className="resize-none bg-card text-sm"
        />
        <div className="mt-1.5 flex items-start justify-between gap-3 text-sm">
          <span className="text-ink-muted">The assistant reads this with every request.</span>
          <span className={cn("shrink-0 tabular-nums", isNearLimit ? "text-destructive" : "text-ink-muted")}>
            {characterCount}/{maxLength}
          </span>
        </div>
      </div>
    </div>
  );
}
