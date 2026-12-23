/**
 * Single source of truth for the button-variant styling (#144, #639).
 *
 * The variant components (AccentButton, GlassButton, …) draw from here.
 * Aligned with Editorial Jurisprudence:
 * - Primary: bg-primary text-primary-foreground hover:bg-oxblood-deep
 * - Secondary: border-ink bg-card text-ink hover:bg-muted
 * - Free of glassmorphism, gradients, or non-editorial color tokens.
 */

import type { ClassValue } from "clsx";

import { cn } from "@/lib/utils";

// ── PrimaryButton ─────────────────────────────────────────────────────────
export type PrimaryButtonSize = "sm" | "md" | "lg" | "xl";

const primaryButtonSizes: Record<PrimaryButtonSize, string> = {
  sm: "h-8 px-3 rounded-md text-sm",
  md: "h-9 px-4 rounded-md text-sm",
  lg: "h-11 px-5 rounded-md text-sm",
  xl: "h-12 px-6 rounded-md text-base",
};

export function primaryButtonClassName(
  size: PrimaryButtonSize,
  isDisabled: boolean,
  isExtractionButton: boolean,
  className?: ClassValue,
): string {
  return cn(
    "group relative overflow-hidden inline-flex items-center justify-center",
    primaryButtonSizes[size],
    "font-medium",
    "bg-primary text-primary-foreground hover:bg-oxblood-deep",
    "shadow-xs",
    "transition-[color,background-color,border-color,box-shadow,transform] duration-150",
    "active:scale-[0.98]",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
    isDisabled && "opacity-70 cursor-not-allowed",
    isExtractionButton && [
      "border border-border",
    ],
    className,
  );
}

// ── IconButton ────────────────────────────────────────────────────────────
export type IconButtonSize = "sm" | "md" | "lg";
export type IconButtonVariant = "default" | "error" | "primary" | "muted";
export type IconButtonHoverStyle = "color" | "background";

export function iconButtonClassName(opts: {
  size: IconButtonSize;
  variant: IconButtonVariant;
  hoverStyle: IconButtonHoverStyle;
  compact: boolean;
  enhancedHover: boolean;
  enhancedFocus: boolean;
  enhancedActive: boolean;
  disableHover: boolean;
  disabled: boolean;
  className?: ClassValue;
}): string {
  const { size, variant, hoverStyle, compact, enhancedHover, enhancedFocus, enhancedActive, disableHover, disabled, className } = opts;

  const sizeClasses = {
    sm: compact ? "p-1 h-11 w-11" : "p-2 h-11 w-11",
    md: compact ? "p-1 h-11 w-11" : "p-1.5 h-11 w-11",
    lg: compact ? "p-1.5 h-11 w-11" : "p-2 h-12 w-12",
  };

  const baseVariantClasses = {
    default: "text-foreground",
    error: "text-destructive",
    primary: "text-primary",
    muted: "text-muted-foreground",
  };

  const getHoverClasses = (): string => {
    if (hoverStyle === "color") {
      const colorHoverClasses = {
        default: "hover:text-foreground",
        error: "hover:text-destructive",
        primary: "hover:text-primary",
        muted: "hover:text-foreground",
      };
      return colorHoverClasses[variant];
    } else {
      const backgroundHoverClasses = {
        default: "hover:bg-muted",
        error: "hover:bg-destructive/10 hover:text-destructive",
        primary: "hover:bg-primary/10",
        muted: "hover:bg-muted",
      };
      return backgroundHoverClasses[variant];
    }
  };

  const getEnhancedHoverClasses = (): string => {
    return "hover:bg-muted hover:text-ink hover:border hover:border-border";
  };

  const classNameStr = typeof className === "string" ? className : "";
  const hasCustomHover = disableHover || classNameStr.includes("hover:");

  return cn(
    "rounded-md",
    "transition-[color,background-color,border-color,transform]",
    "flex items-center justify-center",
    "flex-shrink-0",
    "group",
    !classNameStr.includes("border") && "border-0",
    sizeClasses[size],
    baseVariantClasses[variant],
    !hasCustomHover && !enhancedHover && getHoverClasses(),
    !hasCustomHover && enhancedHover && getEnhancedHoverClasses(),
    !hasCustomHover && hoverStyle === "color" && "hover:bg-transparent",
    !hasCustomHover && !enhancedHover && hoverStyle === "background" && "active:scale-[0.98]",
    !hasCustomHover && enhancedHover && hoverStyle === "background" && "active:scale-[0.98]",
    !enhancedActive && "active:opacity-80",
    enhancedActive && "active:opacity-70 active:border active:border-primary/50",
    !enhancedFocus && "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2",
    enhancedFocus && "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2",
    disabled && "opacity-50 cursor-not-allowed",
    className,
  );
}

// ── AccentButton ──────────────────────────────────────────────────────────
export const accentButtonSizes = {
  sm: "text-sm h-8 px-3 rounded-md",
  md: "text-sm h-9 px-4 rounded-md",
  lg: "text-sm h-11 px-5 rounded-md",
} as const;

export const accentButtonBase =
  "transition-[color,background-color,border-color,box-shadow,transform] " +
  "border border-input bg-card text-foreground " +
  "hover:bg-muted " +
  "active:scale-[0.98] " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

// ── SecondaryButton ───────────────────────────────────────────────────────
export type SecondaryButtonSize = "sm" | "md" | "lg";

const secondaryButtonSizes: Record<SecondaryButtonSize, string> = {
  sm: "text-sm h-8 px-3 rounded-md",
  md: "text-sm h-9 px-4 rounded-md",
  lg: "text-sm h-11 px-5 rounded-md",
};

export function secondaryButtonClassName(opts: {
  size: SecondaryButtonSize;
  enhancedHover: boolean;
  enhancedFocus: boolean;
  enhancedActive: boolean;
  className?: ClassValue;
}): string {
  const { size, enhancedHover, enhancedFocus, enhancedActive, className } = opts;
  return cn(
    secondaryButtonSizes[size],
    "inline-flex items-center justify-center",
    "transition-[color,background-color,border-color,box-shadow,transform]",
    "bg-card text-foreground",
    "border border-input",
    "shadow-xs",
    // Default hover
    !enhancedHover && "hover:bg-muted",
    // Enhanced hover
    enhancedHover && "hover:bg-muted hover:border-rule-strong",
    // Active state
    !enhancedActive && "active:scale-[0.98]",
    enhancedActive && "active:scale-[0.98] active:bg-accent",
    "font-medium",
    // Focus state
    !enhancedFocus && "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2",
    enhancedFocus && "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2",
    className,
  );
}

// ── TextButton ────────────────────────────────────────────────────────────
export function textButtonClassName(
  disabled: boolean,
  className?: ClassValue,
): string {
  return cn(
    "flex items-center gap-2",
    "text-sm font-medium",
    "text-muted-foreground hover:text-foreground",
    "active:opacity-80",
    "transition-colors duration-200",
    "group",
    // Focus state for accessibility
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2",
    disabled && "opacity-50 cursor-not-allowed",
    className,
  );
}

// ── GlassButton ───────────────────────────────────────────────────────────
export function glassButtonClassName(
  isWhite: boolean,
  className?: ClassValue,
): string {
  return cn(
    "w-full h-12 flex items-center justify-center gap-2",
    "rounded-md px-3 py-2.5 text-left outline-hidden transition-colors font-medium",
    !isWhite && [
      "bg-card text-ink",
      "border border-border",
      "shadow-xs",
      "[&>svg]:text-ink [&>svg]:stroke-[2]",
      "hover:bg-muted hover:border-rule-strong",
    ],
    isWhite && [
      "bg-card text-ink",
      "border border-border",
      "shadow-xs",
      "[&>svg]:text-ink [&>svg]:stroke-[2]",
      "hover:bg-muted hover:border-rule-strong",
    ],
    "focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2",
    "disabled:pointer-events-none disabled:opacity-50",
    "aria-disabled:pointer-events-none aria-disabled:opacity-50",
    className,
  );
}
