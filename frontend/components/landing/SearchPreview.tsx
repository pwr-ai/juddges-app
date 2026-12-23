import React from "react";
import { Search } from "lucide-react";
import { cn } from "@/lib/utils";

type Row = {
  caseNumber: string;
  jurisdiction: "PL" | "UK";
  court: string;
  date: string;
  before: string;
  match: string;
  after: string;
  hideOnMobile?: boolean;
};

const rows: ReadonlyArray<Row> = [
  {
    caseNumber: "I ACa 1176/12",
    jurisdiction: "PL",
    court: "Sąd Apelacyjny w Łodzi",
    date: "28 Feb 2013",
    before: "Wyrok w imieniu Rzeczypospolitej Polskiej. ",
    match: "Sąd Apelacyjny",
    after: " w Łodzi, I Wydział Cywilny, po rozpoznaniu apelacji",
  },
  {
    caseNumber: "[2018] EWCA Crim 2189",
    jurisdiction: "UK",
    court: "Court of Appeal (Criminal Division)",
    date: "26 Jul 2018",
    before: "In the ",
    match: "Court of Appeal",
    after: ", Criminal Division. Royal Courts of Justice, Strand, London WC2A 2LL",
  },
  {
    caseNumber: "V ACa 773/13",
    jurisdiction: "PL",
    court: "Sąd Apelacyjny w Gdańsku",
    date: "8 Jan 2014",
    before: "",
    match: "Sąd Apelacyjny",
    after: " w Gdańsku, V Wydział Cywilny, w składzie: Przewodniczący",
  },
  {
    caseNumber: "[2012] EWCA Crim 1840",
    jurisdiction: "UK",
    court: "Court of Appeal (Criminal Division)",
    date: "8 Aug 2012",
    before: "In the ",
    match: "Court of Appeal",
    after: " (Criminal Division), on appeal from the Inner London Crown Court",
    hideOnMobile: true,
  },
  {
    caseNumber: "[2014] EWCA Crim 1730",
    jurisdiction: "UK",
    court: "Court of Appeal (Criminal Division)",
    date: "8 Jul 2014",
    before: "In the ",
    match: "Court of Appeal",
    after: ", Criminal Division. Royal Courts of Justice, Strand, London",
    hideOnMobile: true,
  },
];

const fields: ReadonlyArray<{ label: string; value: string; mono?: boolean }> = [
  { label: "Case number", value: "I ACa 1176/12", mono: true },
  { label: "Court", value: "Sąd Apelacyjny w Łodzi" },
  { label: "Division", value: "I Wydział Cywilny" },
  { label: "Document type", value: "Wyrok" },
  { label: "Date of judgment", value: "28 Feb 2013" },
  { label: "Jurisdiction", value: "Poland" },
];

/**
 * Static picture of the comparative search screen for the landing page.
 * Built from real case numbers and the opening lines of each judgment; it is
 * decorative, so it is hidden from assistive technology.
 */
export function SearchPreview({ className }: { className?: string }): React.JSX.Element {
  return (
    <div
      aria-hidden
      className={cn(
        "pointer-events-none select-none overflow-hidden rounded-lg border border-border bg-card shadow-[0_8px_24px_rgba(0,0,0,0.06)]",
        className,
      )}
    >
      <div className="flex flex-col gap-3 border-b border-border p-4 sm:flex-row sm:items-center">
        <div className="flex h-10 min-w-0 items-center sm:flex-1 gap-2 rounded-md border border-input bg-card px-3">
          <Search className="size-4 shrink-0 text-ink-muted" />
          <span className="truncate text-sm text-foreground">court of appeal</span>
        </div>
        <div className="flex h-10 shrink-0 items-center rounded-md bg-muted p-1 text-sm">
          <span className="flex h-8 items-center rounded-sm px-3 text-ink-soft">Polish native</span>
          <span className="flex h-8 items-center rounded-sm bg-card px-3 font-medium text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.05)]">
            Comparative
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="min-w-0">
          <div className="flex items-center justify-between gap-4 px-4 pb-2 pt-3 text-[13px] text-ink-muted">
            <span className="tabular-nums">Polish and English judgments, 2012 to 2018</span>
            <span className="hidden sm:inline">Sorted by relevance</span>
          </div>
          <ol className="flex flex-col px-2 pb-2">
            {rows.map((row, index) => (
              <li
                key={row.caseNumber}
                className={cn(
                  "flex flex-col gap-1 rounded-md px-2 py-3",
                  index === 0 && "bg-selection",
                  row.hideOnMobile && "hidden sm:flex",
                )}
              >
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="font-mono text-[13px] font-medium text-foreground">
                    {row.caseNumber}
                  </span>
                  <span className="rounded-xs border border-border bg-card px-1 text-[11px] font-medium leading-4 text-ink-soft">
                    {row.jurisdiction}
                  </span>
                  <span className="text-[13px] text-ink-soft">{row.court}</span>
                  <span className="ml-auto text-[13px] tabular-nums text-ink-soft">{row.date}</span>
                </div>
                <p className="line-clamp-1 text-[13px] leading-5 text-ink-soft">
                  {row.before}
                  <mark className="rounded-xs bg-transparent px-0 font-medium text-foreground underline decoration-primary decoration-2 underline-offset-2">
                    {row.match}
                  </mark>
                  {row.after}
                </p>
              </li>
            ))}
          </ol>
        </div>

        <div className="hidden border-l border-border bg-background p-4 lg:block">
          <p className="text-[13px] font-medium text-foreground">Extracted fields</p>
          <p className="mt-0.5 text-xs text-ink-muted">Base schema</p>
          <dl className="mt-4 flex flex-col gap-3">
            {fields.map((field) => (
              <div key={field.label} className="flex flex-col gap-0.5">
                <dt className="text-xs text-ink-muted">{field.label}</dt>
                <dd
                  className={cn(
                    "text-[13px] text-foreground",
                    field.mono && "font-mono",
                  )}
                >
                  {field.value}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </div>
  );
}
