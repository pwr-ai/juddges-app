"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";

import { Headline } from "@/components/editorial";
import { JudgmentFeedback } from "@/components/feedback/judgment-feedback";
import { searchV2ErrorMessage } from "@/components/search/v2/SearchV2Panel";
import { getJudgmentV2, SearchV2Error, type SearchV2Judgment } from "@/lib/api/search-v2";

const COURT_TYPE_LABELS: Record<string, string> = {
  ordinary_court: "Sąd powszechny",
  administrative_court: "Sąd administracyjny",
};

const SOURCE_LABELS: Record<string, string> = {
  "pl-court": "Portal Orzeczeń Sądów Powszechnych",
  nsa: "Centralna Baza Orzeczeń Sądów Administracyjnych",
};

function MetaRow({ label, children }: { label: string; children: React.ReactNode }): React.JSX.Element {
  return (
    <div className="flex flex-col gap-0.5 border-t border-border py-2.5 first:border-t-0 first:pt-0">
      <dt className="text-[13px] text-ink-muted">{label}</dt>
      <dd className="text-sm leading-6 text-foreground">{children}</dd>
    </div>
  );
}

function MetaList({ items }: { items: string[] }): React.JSX.Element {
  return (
    <ul className="flex flex-col gap-0.5">
      {items.map((item, index) => (
        <li key={`${index}-${item}`}>{item}</li>
      ))}
    </ul>
  );
}

function JudgmentBody({ judgment }: { judgment: SearchV2Judgment }): React.JSX.Element {
  const keywords = judgment.keywords ?? [];
  const judges = judgment.judges ?? [];
  const legalBases = judgment.legal_bases ?? [];
  const references = judgment.references ?? [];
  const courtType = judgment.court_type
    ? (COURT_TYPE_LABELS[judgment.court_type] ?? judgment.court_type)
    : null;
  const source = judgment.source ? (SOURCE_LABELS[judgment.source] ?? judgment.source) : null;

  return (
    <article className="flex flex-col gap-8">
      <header className="flex flex-col gap-3 border-b border-border pb-6">
        <Headline as="h1" className="break-words">
          {judgment.signature || judgment.judgment_id}
        </Headline>
        <p className="text-[15px] leading-6 text-ink-soft">
          {[judgment.court_name, judgment.department_name, judgment.decision_date]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <p role="note" className="max-w-2xl rounded-md bg-muted px-3 py-2 text-sm leading-6 text-foreground">
          Orzeczenie z pełnej bazy (bez ekstrakcji).
          {judgment.supabase_id && (
            <>
              {" "}
              <Link
                href={`/documents/${judgment.supabase_id}`}
                className="font-medium text-primary underline underline-offset-4 hover:no-underline"
              >
                Otwórz w bazie porównawczej
              </Link>
            </>
          )}
        </p>
        <JudgmentFeedback judgmentId={judgment.judgment_id} signedIn />
      </header>

      {judgment.thesis && (
        <section aria-labelledby="full-judgment-thesis" className="flex flex-col gap-2">
          <h2 id="full-judgment-thesis" className="text-base font-medium text-foreground">
            Teza
          </h2>
          <blockquote className="max-w-[68ch] border-l-2 border-primary pl-4 font-display text-[17px] leading-[1.7] text-foreground">
            {judgment.thesis}
          </blockquote>
        </section>
      )}

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <section aria-labelledby="full-judgment-meta" className="order-2">
          <div className="rounded-lg border border-border bg-card p-4 lg:sticky lg:top-20">
            <h2 id="full-judgment-meta" className="mb-3 text-base font-medium text-foreground">
              Metryka
            </h2>
            <dl>
              {courtType && <MetaRow label="Rodzaj sądu">{courtType}</MetaRow>}
              {judgment.judgment_type && (
                <MetaRow label="Rodzaj orzeczenia">{judgment.judgment_type}</MetaRow>
              )}
              {judgment.presiding_judge && (
                <MetaRow label="Przewodniczący">{judgment.presiding_judge}</MetaRow>
              )}
              {judges.length > 0 && (
                <MetaRow label="Skład">
                  <MetaList items={judges} />
                </MetaRow>
              )}
              {keywords.length > 0 && <MetaRow label="Słowa kluczowe">{keywords.join(", ")}</MetaRow>}
              {legalBases.length > 0 && (
                <MetaRow label="Podstawa prawna">
                  <MetaList items={legalBases} />
                </MetaRow>
              )}
              {references.length > 0 && (
                <MetaRow label="Powołane przepisy">
                  <MetaList items={references} />
                </MetaRow>
              )}
              {source && (
                <MetaRow label="Źródło">
                  {judgment.source_url ? (
                    <a
                      href={judgment.source_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary underline underline-offset-4 hover:no-underline"
                    >
                      {source}
                    </a>
                  ) : (
                    source
                  )}
                </MetaRow>
              )}
              <MetaRow label="Identyfikator">
                <span className="break-all font-mono text-[13px]">{judgment.judgment_id}</span>
              </MetaRow>
              <MetaRow label="Zbiór">Pełna baza polskich orzeczeń, bez ekstrakcji</MetaRow>
            </dl>
          </div>
        </section>

        <section aria-labelledby="full-judgment-text" className="order-1 flex min-w-0 flex-col gap-3">
          <h2 id="full-judgment-text" className="text-base font-medium text-foreground">
            Treść orzeczenia
          </h2>
          {judgment.full_text ? (
            <div className="max-w-[68ch] whitespace-pre-line break-words font-display text-[17px] leading-[1.7] text-foreground">
              {judgment.full_text}
            </div>
          ) : (
            <p className="text-sm text-ink-soft">Brak treści orzeczenia w bazie.</p>
          )}
          {judgment.full_text_truncated && (
            <p className="max-w-[68ch] border-t border-border pt-3 text-[13px] text-ink-muted">
              Tekst jest skrócony. Pełna treść jest dostępna w źródle.
            </p>
          )}
        </section>
      </div>
    </article>
  );
}

export function FullJudgmentView({ judgmentId }: { judgmentId: string }): React.JSX.Element {
  const query = useQuery<SearchV2Judgment, Error>({
    queryKey: ["search-v2-judgment", judgmentId],
    queryFn: ({ signal }) => getJudgmentV2(judgmentId, signal),
    retry: (count, error) =>
      count < 1 && !(error instanceof SearchV2Error && [400, 401, 404].includes(error.status)),
    staleTime: 5 * 60 * 1000,
  });

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <Link
        href="/search?engine=full"
        className="-ml-2 mb-4 inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-sm text-ink-soft transition-colors hover:bg-muted hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Wróć do wyszukiwania
      </Link>

      {query.isPending && (
        <p role="status" className="text-sm text-ink-soft">
          Wczytuję orzeczenie…
        </p>
      )}
      {query.isError && (
        <p
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive"
        >
          {query.error instanceof SearchV2Error && query.error.status === 404
            ? "Nie znaleziono orzeczenia w pełnej bazie."
            : searchV2ErrorMessage(query.error)}
        </p>
      )}
      {query.data && <JudgmentBody judgment={query.data} />}
    </div>
  );
}
