"use client";

import Link from "next/link";

import {
  searchV2ResultHref,
  type SearchV2Response,
  type SearchV2Result,
} from "@/lib/api/search-v2";
import { useOptionalTranslation } from "@/contexts/LanguageContext";
import { ENGINE_RESULTS_KEY } from "./SearchEngineSelector";

function SearchV2ResultItem({ result }: { result: SearchV2Result }): React.JSX.Element {
  const label = result.signature || result.judgment_id;
  return (
    <li className="flex flex-col gap-3 border-t border-border py-5 first:border-t-0 first:pt-0">
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <Link
            href={searchV2ResultHref(result)}
            className="self-start rounded-sm text-foreground underline-offset-4 hover:text-primary hover:underline"
          >
            <h3 className="font-mono text-[15px] font-medium leading-6 tabular-nums">{label}</h3>
          </Link>
          <p className="text-[13px] leading-5 text-ink-muted">
            {result.court_name && <span>{result.court_name}</span>}
            {result.court_name && result.decision_date && <span aria-hidden> · </span>}
            {result.decision_date && <span className="tabular-nums">{result.decision_date}</span>}
          </p>
        </div>
        <span
          className="shrink-0 font-mono text-xs tabular-nums text-ink-muted"
          title="Hybrid relative score of the best chunk"
        >
          {result.score.toFixed(3)}
        </span>
      </div>

      {result.thesis && (
        <p className="max-w-[68ch] border-l-2 border-border pl-3 text-sm leading-6 text-foreground">
          {result.thesis}
        </p>
      )}

      <p className="max-w-[68ch] text-sm leading-6 text-ink-soft">{result.best_chunk.text}</p>

      <p className="text-[13px] leading-5 text-ink-muted">
        {result.supabase_id ? "także w bazie porównawczej" : "tylko w pełnej bazie (bez ekstrakcji)"}
      </p>
    </li>
  );
}

export function SearchV2Results({
  response,
}: {
  response: SearchV2Response;
}): React.JSX.Element {
  const { t } = useOptionalTranslation();
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-3">
        <p className="text-sm font-medium text-foreground">{t(ENGINE_RESULTS_KEY.full)}</p>
        <p className="text-[13px] tabular-nums text-ink-muted">
          {response.results.length} orzeczeń · {response.took_ms} ms
        </p>
      </div>
      {response.results.length === 0 ? (
        <p className="py-8 text-center text-sm text-ink-soft">
          Brak wyników w pełnej bazie dla tego zapytania.
        </p>
      ) : (
        <ol className="flex flex-col">
          {response.results.map((result) => (
            <SearchV2ResultItem key={result.judgment_id} result={result} />
          ))}
        </ol>
      )}
    </div>
  );
}
