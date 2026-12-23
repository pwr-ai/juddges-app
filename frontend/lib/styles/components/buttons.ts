/**
 * Button style utilities
 * Provides consistent Editorial button styles across the application
 */

import { cn } from '@/lib/utils';

/**
 * Get standardized active/selected button style
 * Use for toggle buttons, selected states, etc.
 *
 * @param size - Button size class (default: "h-8")
 * @param additionalClasses - Optional additional classes to merge
 * @returns Combined className string
 */
export const getActiveButtonStyle = (
  size: string = "h-8",
  additionalClasses?: string
): string => {
  return cn(
    size,
    "bg-selection text-foreground border border-transparent text-sm rounded-md shadow-none transition-colors duration-150",
    "focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ink",
    additionalClasses
  );
};

/**
 * Get standardized ghost button style for inactive states
 * Use for toggle buttons when not selected
 *
 * @param size - Button size class (default: "h-8")
 * @param additionalClasses - Optional additional classes to merge
 * @returns Combined className string
 */
export const getInactiveButtonStyle = (
  size: string = "h-8",
  additionalClasses?: string
): string => {
  return cn(
    size,
    "bg-card text-ink-soft hover:text-foreground hover:bg-muted border border-border text-sm rounded-md shadow-none transition-colors duration-150",
    "focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ink",
    additionalClasses
  );
};
