import { Suspense } from "react";

import { ComparePageBody } from "./_components/ComparePageBody";

export const metadata = { title: "Compare PL / UK" };

/**
 * `/compare` — one structured filter, run for PL and UK at once, coded fields
 * side by side (issue #684, Spec C). The client content reads its filter
 * state from the URL (`?f=`/`?q=`/`?nl=`, same codec as /search/extractions),
 * which is why it sits behind a Suspense boundary (`useSearchParams`).
 */
export default function ComparePage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-sm text-ink-soft" aria-busy>
          Loading…
        </div>
      }
    >
      <ComparePageBody />
    </Suspense>
  );
}
