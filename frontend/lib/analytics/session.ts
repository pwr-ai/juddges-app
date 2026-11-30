/**
 * Session lifecycle events: `session_started`, `return_session_started`,
 * `session_ended`. A session is a browser tab session (sessionStorage), which
 * is the same scope as the `session_id` stamped on every event. "Return" means
 * the previous session on this device was on an earlier calendar day; only the
 * day (no time, no identity) is stored, in localStorage.
 */
import { flush, track } from "@/lib/analytics/track";

/** Epoch ms of the tab session start; doubles as the once-per-tab flag. */
const STARTED_KEY = "juddges-session-started";
const LAST_DAY_KEY = "juddges-last-session-day";
const DAY_MS = 24 * 60 * 60 * 1000;

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function get(storage: Storage, key: string): string | null {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function set(storage: Storage, key: string, value: string): void {
  try {
    storage.setItem(key, value);
  } catch {
    // Private mode / quota: the session simply is not stitched.
  }
}

/** Fire the session events and arm `session_ended`. Returns a cleanup. */
export function startSessionTracking(): () => void {
  let sessionStart = Number(get(window.sessionStorage, STARTED_KEY));

  if (!sessionStart) {
    sessionStart = Date.now();
    set(window.sessionStorage, STARTED_KEY, String(sessionStart));
    track("session_started");
    const day = today();
    const last = get(window.localStorage, LAST_DAY_KEY);
    if (last && last < day) {
      const gap = Math.round((Date.parse(day) - Date.parse(last)) / DAY_MS);
      track("return_session_started", { days_since_last: gap });
    }
    set(window.localStorage, LAST_DAY_KEY, day);
  }

  const onPageHide = (): void => {
    track("session_ended", { duration_ms: Date.now() - sessionStart });
    // track()'s own pagehide flush already ran before this listener.
    flush();
  };
  window.addEventListener("pagehide", onPageHide);
  return () => window.removeEventListener("pagehide", onPageHide);
}
