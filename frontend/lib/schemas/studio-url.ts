/**
 * URLs of the Schema Studio panel.
 *
 * The studio used to live at `/schema-chat?schemaId=<id>`. It is now a panel
 * of the schema pages:
 *
 * - `/schemas/new` — a blank studio (`?mode=assistant` focuses the AI chat)
 * - `/schemas/<id>?view=studio` — the studio editing schema `<id>`
 * - `/schemas/<id>?view=studio&duplicate=true` — the studio on a copy of `<id>`
 *
 * The studio hooks still describe the loaded schema as a `schemaId` query
 * parameter on the current pathname; `toStudioHref` folds that back into the
 * canonical path above, so the hooks did not have to learn about routes.
 */
import { isCanonicalSchemaId } from "@/lib/schemas/detail-transport";

export const SCHEMA_STUDIO_NEW_PATH = "/schemas/new";
export const SCHEMA_STUDIO_VIEW_PARAM = "view";
export const SCHEMA_STUDIO_VIEW = "studio";

/** Query parameters that name the schema; they become the path segment. */
const SCHEMA_ID_PARAMS = ["schemaId", "schema"] as const;

const SCHEMA_PATH = /^\/schemas\/([^/]+)$/;

function withQuery(path: string, params: URLSearchParams): string {
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}

/** Canonical studio URL for a schema, or the blank studio when `schemaId` is null. */
export function schemaStudioHref(
  schemaId: string | null,
  extra: Record<string, string> = {}
): string {
  const params = new URLSearchParams();
  if (schemaId) params.set(SCHEMA_STUDIO_VIEW_PARAM, SCHEMA_STUDIO_VIEW);
  for (const [key, value] of Object.entries(extra)) params.set(key, value);
  return withQuery(
    schemaId ? `/schemas/${encodeURIComponent(schemaId)}` : SCHEMA_STUDIO_NEW_PATH,
    params
  );
}

/** Schema ID carried by a `/schemas/<id>` pathname; null for `/schemas/new`, `/schemas/base` and anything else. */
export function schemaIdFromStudioPath(pathname: string | null | undefined): string | null {
  const match = SCHEMA_PATH.exec(pathname ?? "");
  if (!match) return null;
  const id = decodeURIComponent(match[1]);
  return isCanonicalSchemaId(id) ? id : null;
}

/**
 * Query parameters the studio hooks read: the real query plus `schemaId`
 * taken from the path, so a `/schemas/<id>?view=studio` URL loads `<id>`.
 */
export function studioSearchParams(
  pathname: string | null | undefined,
  search: URLSearchParams | { toString(): string }
): URLSearchParams {
  const params = new URLSearchParams(search.toString());
  const pathId = schemaIdFromStudioPath(pathname);
  if (pathId && !SCHEMA_ID_PARAMS.some((key) => params.get(key))) {
    params.set("schemaId", pathId);
  }
  return params;
}

/**
 * Fold an href built by the studio hooks (`<pathname>?schemaId=<id>&...`)
 * into the canonical studio URL. Without a schema ID the result is the blank
 * studio, which is where a duplicated, not-yet-saved schema lives.
 */
export function toStudioHref(href: string): string {
  const url = new URL(href, "http://studio.invalid");
  const params = new URLSearchParams(url.search);
  const schemaId =
    SCHEMA_ID_PARAMS.map((key) => params.get(key)?.trim()).find(Boolean) ?? null;
  for (const key of SCHEMA_ID_PARAMS) params.delete(key);
  params.delete(SCHEMA_STUDIO_VIEW_PARAM);

  if (schemaId && isCanonicalSchemaId(schemaId)) {
    const ordered = new URLSearchParams({ [SCHEMA_STUDIO_VIEW_PARAM]: SCHEMA_STUDIO_VIEW });
    params.forEach((value, key) => ordered.append(key, value));
    return withQuery(`/schemas/${encodeURIComponent(schemaId)}`, ordered);
  }
  params.delete("duplicate");
  return withQuery(SCHEMA_STUDIO_NEW_PATH, params);
}

/**
 * Where a legacy `/schema-chat` link lands. `schemaId` (or the older
 * `schema`) picks the schema; every other parameter (`duplicate`, `mode`, …)
 * is carried over. An invalid ID falls back to the blank studio, which is
 * what the old page showed after its load failed.
 */
export function legacySchemaChatHref(
  searchParams: Record<string, string | string[] | undefined>
): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(searchParams)) {
    if (value === undefined) continue;
    for (const item of Array.isArray(value) ? value : [value]) params.append(key, item);
  }
  return toStudioHref(withQuery("/schema-chat", params));
}
