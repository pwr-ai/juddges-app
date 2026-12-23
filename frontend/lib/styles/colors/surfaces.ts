/**
 * Surface color definitions
 * Editorial Jurisprudence design system tokens for containers, cards, inputs, and surfaces.
 */

/**
 * Filter toggle group container colors
 * Container that wraps toggle buttons
 */
export const filterToggleContainerColors = {
  background: {
    light: 'bg-muted',
  },
  border: {
    light: 'border-transparent',
  },
  shadow: 'shadow-none',
  backdropBlur: '',
} as const;

/**
 * Filter toggle group label colors
 * Label text before the toggle group
 */
export const filterToggleLabelColors = {
  text: 'text-sm text-ink-muted',
} as const;

/**
 * Search input colors
 * Input fields in Editorial styling
 */
export const searchInputColors = {
  background: {
    light: 'bg-card',
  },
  backgroundTransparent: {
    light: 'bg-transparent',
  },
  border: {
    light: 'border-input',
  },
  borderTransparent: {
    light: 'border-border',
  },
  focusBorder: {
    light: 'focus:border-rule-strong',
  },
  hoverBorder: {
    light: 'hover:border-rule-strong',
  },
  shadow: 'shadow-none',
  shadowTransparent: 'shadow-none',
  backdropBlur: '',
} as const;
