/**
 * `judgment_dwell_ended`: time spent on one judgment page. Fires once, when
 * the returned stop function runs (route change / unmount) or the page is
 * hidden, whichever comes first. Wall-clock time, so a backgrounded tab still
 * counts until pagehide.
 */
import { flush, track } from "@/lib/analytics/track";

export function startDwell(documentId: string): () => void {
  const startedAt = Date.now();
  let done = false;

  const finish = (): void => {
    if (done) return;
    done = true;
    window.removeEventListener("pagehide", onPageHide);
    track("judgment_dwell_ended", {
      document_id: documentId,
      dwell_ms: Date.now() - startedAt,
    });
  };
  const onPageHide = (): void => {
    finish();
    flush();
  };

  window.addEventListener("pagehide", onPageHide);
  return finish;
}
