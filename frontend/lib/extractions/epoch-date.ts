// =============================================================================
// Epoch-seconds <-> ISO-date conversion shared between DateRangeControl (whose
// `<input type="date">` elements emit/accept ISO `YYYY-MM-DD` strings but
// whose value model — BaseFilterValue's `date_range` — stores epoch seconds)
// and the drawer adapter (which converts between that epoch-second model and
// the RPC's ISO `{from,to}` shape). Single source of truth — do not
// reimplement elsewhere.
// =============================================================================

export function dateToEpochSeconds(iso: string | undefined): number | undefined {
  if (!iso) return undefined;
  const t = Date.parse(`${iso}T00:00:00Z`);
  if (!Number.isFinite(t)) return undefined;
  // Date rolls 2025-02-29 over to 03-01; only accept a real calendar date.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso) || new Date(t).toISOString().slice(0, 10) !== iso) {
    return undefined;
  }
  // PostgreSQL DATE has no year 0 (JS round-trips it); the 4-digit regex caps at 9999.
  if (iso.startsWith("0000")) return undefined;
  return Math.floor(t / 1000);
}

export function epochSecondsToDate(s: number | undefined): string {
  if (typeof s !== "number") return "";
  const d = new Date(s * 1000);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
}
