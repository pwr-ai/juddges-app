/** Pure helpers for the precedents "Continue" actions (#728). */

export const MAX_CONTINUE_IDS = 100;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Parse the `judgments` query param: trimmed, deduped, UUIDs only, capped. */
export function parseJudgmentsParam(value: string | null): string[] {
  if (!value) return [];
  const seen = new Set<string>();
  for (const part of value.split(",")) {
    const id = part.trim();
    if (id && UUID_RE.test(id)) seen.add(id);
  }
  return Array.from(seen).slice(0, MAX_CONTINUE_IDS);
}

export function reasoningLinesHref(ids: string[]): string {
  return `/reasoning-lines?judgments=${encodeURIComponent(ids.join(","))}`;
}
