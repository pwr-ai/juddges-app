/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Editorial chart styling — single source of truth for any Plotly figure on
 * the platform. Colours mirror the Registry tokens (`--pwr-*`) in
 * `frontend/app/globals.css`, keyed by their editorial alias names
 * (`oxblood` is the green accent, `gold` is brass); we use
 * the resolved hex values here because Plotly needs concrete RGB, not CSS
 * variables.
 *
 * See docs/reference/DESIGN.md.
 */

export const FONT_SANS =
  'Geist, "Geist Sans", system-ui, -apple-system, "Segoe UI", sans-serif';

export const editorialPalette = {
  ink: '#18181B',
  inkSoft: '#52525B',
  parchment: '#FFFFFF',
  parchmentDeep: '#F1F1F3',
  rule: '#E4E4E7',
  ruleStrong: '#C8C8CE',
  oxblood: '#2E5A4B',
  oxbloodDeep: '#234638',
  gold: '#A8874A',
  goldSoft: '#E7EEEA',
  slate: '#5C7186',
} as const;

/** Two-jurisdiction palette: the accent leads (PL), UK is the dark neutral. */
export const editorialSeries = {
  uk: editorialPalette.ink,
  pl: editorialPalette.oxblood,
  ukSoft: editorialPalette.inkSoft,
  plSoft: editorialPalette.oxbloodDeep,
} as const;

/**
 * Monochromatic categorical ramp for >2 categories (pie, judgment-types).
 * Replaces the Tailwind rainbow palette.
 */
export const editorialCategorical: string[] = [
  editorialPalette.oxblood,
  editorialPalette.ink,
  editorialPalette.slate,
  editorialPalette.gold,
  editorialPalette.inkSoft,
  editorialPalette.ruleStrong,
  '#8C9A93',
  '#A5694B',
];

/**
 * Base Plotly layout — meant to be spread into per-chart layouts.
 *
 * Contrast policy (per docs/reference/DESIGN.md §7): all chart-axis text
 * uses `--ink` rather than `--ink-soft` because Plotly tick labels render
 * at 12 px or smaller, where ink-soft drops below WCAG AA on parchment.
 * Axis lines and grid rules stay on the rule tokens — they are decorative.
 */
export const editorialPlotLayout: Record<string, any> = {
  paper_bgcolor: 'transparent',
  plot_bgcolor: 'transparent',
  font: {
    family: FONT_SANS,
    size: 13,
    color: editorialPalette.ink,
  },
  margin: { l: 68, r: 28, t: 12, b: 64 },
  xaxis: {
    color: editorialPalette.ink,
    gridcolor: editorialPalette.rule,
    zerolinecolor: editorialPalette.ruleStrong,
    linecolor: editorialPalette.ruleStrong,
    tickfont: { family: FONT_SANS, size: 12, color: editorialPalette.ink },
    title: { font: { family: FONT_SANS, size: 12, color: editorialPalette.ink } },
  },
  yaxis: {
    color: editorialPalette.ink,
    gridcolor: editorialPalette.rule,
    zerolinecolor: editorialPalette.ruleStrong,
    linecolor: editorialPalette.ruleStrong,
    tickfont: { family: FONT_SANS, size: 12, color: editorialPalette.ink },
    title: { font: { family: FONT_SANS, size: 12, color: editorialPalette.ink } },
  },
  legend: {
    orientation: 'h',
    y: -0.22,
    x: 0,
    xanchor: 'left',
    yanchor: 'top',
    font: { family: FONT_SANS, size: 12, color: editorialPalette.ink },
    bgcolor: 'rgba(0,0,0,0)',
  },
  hoverlabel: {
    bgcolor: editorialPalette.ink,
    bordercolor: editorialPalette.ink,
    font: { family: FONT_SANS, size: 12, color: editorialPalette.parchment },
  },
  bargap: 0.28,
  bargroupgap: 0.08,
  autosize: true,
};

export const editorialPlotConfig: Record<string, any> = {
  displayModeBar: false,
  responsive: true,
};
