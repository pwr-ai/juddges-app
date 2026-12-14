/**
 * Pure Sentry helpers shared by the browser, server and edge configs (#194).
 * No SDK import: everything here is unit-testable and safe in every runtime.
 *
 * `scrubEvent` mirrors the backend allowlist in `backend/app/sentry.py`.
 */

const REDACTED = "[Filtered]";
const EMAIL_RE = /[\w.+-]+@[\w-]+\.[\w.-]+/g;

const SAFE_HEADERS = new Set([
  "accept",
  "accept-encoding",
  "accept-language",
  "content-length",
  "content-type",
  "host",
  "referer",
  "user-agent",
]);

const USER_PII_FIELDS = ["email", "ip_address", "username"] as const;
const BREADCRUMB_URL_FIELDS = ["url", "to", "from"] as const;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = Record<string, any>;

function isObject(value: unknown): value is Loose {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function redactEmails(text: string): string {
  return text.replace(EMAIL_RE, REDACTED);
}

function stripQuery(url: string): string {
  const cut = url.search(/[?#]/);
  return cut === -1 ? url : url.slice(0, cut);
}

function scrubRequest(request: unknown): void {
  if (!isObject(request)) return;
  if (isObject(request.headers)) {
    request.headers = Object.fromEntries(
      Object.entries(request.headers).filter(([k]) => SAFE_HEADERS.has(k.toLowerCase()))
    );
  }
  for (const field of ["cookies", "query_string", "data"]) {
    if (request[field]) request[field] = REDACTED;
  }
  if (typeof request.url === "string") request.url = stripQuery(request.url);
}

function scrubBreadcrumb(crumb: unknown): void {
  if (!isObject(crumb)) return;
  if (typeof crumb.message === "string") crumb.message = redactEmails(crumb.message);
  if (isObject(crumb.data)) {
    for (const field of BREADCRUMB_URL_FIELDS) {
      if (typeof crumb.data[field] === "string") {
        crumb.data[field] = stripQuery(crumb.data[field]);
      }
    }
  }
}

/** Sentry `beforeBreadcrumb` hook: strips query strings and emails. */
export function scrubBreadcrumbHook<T>(crumb: T): T {
  scrubBreadcrumb(crumb);
  return crumb;
}

/** Sentry `beforeSend` hook: tag `service=frontend` and strip PII (allowlist). */
export function scrubEvent<T>(event: T): T {
  const ev = event as unknown as Loose;
  ev.tags = { ...(isObject(ev.tags) ? ev.tags : {}), service: "frontend" };

  scrubRequest(ev.request);

  if (isObject(ev.user)) {
    for (const field of USER_PII_FIELDS) {
      if (field in ev.user) ev.user[field] = REDACTED;
    }
  }

  if (typeof ev.message === "string") ev.message = redactEmails(ev.message);

  const exceptions = isObject(ev.exception) ? ev.exception.values : undefined;
  if (Array.isArray(exceptions)) {
    for (const entry of exceptions) {
      if (isObject(entry) && typeof entry.value === "string") {
        entry.value = redactEmails(entry.value);
      }
    }
  }

  const crumbs = Array.isArray(ev.breadcrumbs)
    ? ev.breadcrumbs
    : isObject(ev.breadcrumbs) && Array.isArray(ev.breadcrumbs.values)
      ? ev.breadcrumbs.values
      : [];
  for (const crumb of crumbs) scrubBreadcrumb(crumb);

  return event;
}

type Env = Record<string, string | undefined>;

/** Release: SENTRY_RELEASE > prod-v<APP_VERSION> > GIT_SHA (blank = unset). */
export function resolveSentryRelease(env: Env): string | undefined {
  const get = (key: string) => (env[key] ?? "").trim();
  const explicit = get("SENTRY_RELEASE");
  if (explicit) return explicit;
  const version = get("APP_VERSION");
  if (version && version !== "unknown") {
    return version.startsWith("prod-v") ? version : `prod-v${version}`;
  }
  return get("GIT_SHA") || undefined;
}

/** Trace sample rate in [0, 1]; anything else falls back. */
export function parseSampleRate(raw: string | undefined, fallback = 0.1): number {
  if (raw === undefined || raw.trim() === "") return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 && n <= 1 ? n : fallback;
}

/**
 * Privacy options shared by every runtime. `sendDefaultPii` is kept for older
 * SDK semantics (and is not in the v11 option types, hence the spread at call
 * sites); `dataCollection` is the v11 equivalent. `scrubEvent` stays the
 * allowlist backstop either way.
 */
export const PRIVACY_OPTIONS = {
  sendDefaultPii: false,
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpBodies: [] as never[],
    urlQueryParams: false,
  },
};
