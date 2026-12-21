import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Get started",
  description:
    "A tour of JuDDGES for legal researchers: search the corpus, build a collection, and read the base coding schema.",
};

interface Step {
  index: string;
  title: string;
  summary: string;
  bullets: string[];
  cta: { href: string; label: string };
  screenshot: { src: string; alt: string } | null;
}

const STEPS: Step[] = [
  {
    index: "1",
    title: "Search the corpus",
    summary:
      "Search Polish and England & Wales judgments by meaning and by keyword at once. Combine a question in plain language with filters for jurisdiction, court and date.",
    bullets: [
      "Write the query as you would ask a colleague. Semantic ranking finds judgments about the same concept, not only the same words.",
      "Filter by jurisdiction (PL or UK), language, date range and issuing body in the panel on the right.",
      "Each result shows its jurisdiction and document type. Open one to read the full judgment, or keep the whole search with Save search.",
    ],
    cta: { href: "/search?engine=curated&q=unfair+dismissal", label: "Try an example search" },
    screenshot: {
      src: "/docs/onboarding/step-1-search.png",
      alt: "Search page with results for 'unfair dismissal': a UK Court of Appeal judgment with its jurisdiction badges, next to the filters for date, language and issuing body.",
    },
  },
  {
    index: "2",
    title: "Build a collection",
    summary:
      "A collection is a named set of judgments for one research question. It stays between sessions, its name and description can be edited in place, and extraction jobs run on it later.",
    bullets: [
      "Click New collection to create one. You can change the name and description afterwards.",
      "Add judgments from the search results, from a judgment page, or by importing a list of IDs.",
      "Rename and delete collections from the list. Each collection has its own page with sortable columns and bulk actions.",
    ],
    cta: { href: "/collections", label: "Open collections" },
    screenshot: {
      src: "/docs/onboarding/step-2-collections.png",
      alt: "Collections list with the page title, search box, sort menu, one collection card and the New collection button.",
    },
  },
  {
    index: "3",
    title: "Read the base coding schema",
    summary:
      "The base schema is the extraction template every JuDDGES pipeline uses: 51 fields for case identifiers, parties, court hierarchy, dates, legal grounds and outcomes. Read it before you design your own coding scheme, so you reuse the fields that already exist.",
    bullets: [
      "Switch between the table and JSON views. The table can be searched across all 51 fields.",
      "Show the field definitions in English or Polish with the schema language selector.",
      "Copy or download the schema as JSON to start your own extraction project or to give to a coding-schema agent.",
    ],
    cta: { href: "/schemas/base", label: "Open the base schema" },
    screenshot: {
      src: "/docs/onboarding/step-4-base-schema.png",
      alt: "Base judgment extraction schema page with the schema key, the English and Polish switch, a '51 fields, 51 required' summary, table and JSON tabs, the field search, and the first fields with their types and descriptions.",
    },
  },
];

export default function OnboardingPage(): React.JSX.Element {
  return (
    <div className="w-full max-w-page-medium px-4 py-8 sm:px-6 lg:px-8">
      <header className="mb-8 space-y-2">
        <p className="text-sm font-medium text-ink-soft">First 30 minutes</p>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <h1 className="font-display text-3xl font-normal leading-9 tracking-tight text-foreground">
            Get started with JuDDGES
          </h1>
          <Button variant="outline" asChild className="self-start sm:order-none sm:self-auto max-sm:order-last">
            <a
              href="https://github.com/pwr-ai/juddges-app/blob/main/docs/tutorials/first-30-minutes.md"
              target="_blank"
              rel="noopener noreferrer"
            >
              Read the full tutorial
              <ArrowUpRight aria-hidden />
            </a>
          </Button>
        </div>
        <p className="max-w-2xl text-sm leading-6 text-ink-soft">
          Three steps for legal researchers: search the corpus, build a collection and read the
          base coding schema.
        </p>
      </header>

      <ol className="flex flex-col gap-6">
        {STEPS.map((step) => (
          <li
            key={step.index}
            className="grid grid-cols-1 gap-6 rounded-lg border border-border bg-card p-5 sm:p-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-8"
          >
            <div className="flex flex-col">
              <p className="text-sm text-ink-muted">Step {step.index} of {STEPS.length}</p>
              <h2 className="mt-1 font-sans text-xl font-medium leading-7 tracking-normal text-foreground">
                {step.title}
              </h2>
              <p className="mt-3 text-sm leading-6 text-foreground">{step.summary}</p>
              <ul className="mt-4 list-disc space-y-2 pl-5 text-sm leading-6 text-ink-soft marker:text-ink-muted">
                {step.bullets.map((b, i) => (
                  <li key={i}>{b}</li>
                ))}
              </ul>
              <div className="mt-6 lg:mt-auto lg:pt-6">
                <Button variant="outline" asChild>
                  <Link href={step.cta.href}>
                    {step.cta.label}
                    <ArrowRight aria-hidden />
                  </Link>
                </Button>
              </div>
            </div>

            {step.screenshot ? (
              <figure className="overflow-hidden rounded-md border border-border bg-muted lg:self-start">
                <Image
                  src={step.screenshot.src}
                  alt={step.screenshot.alt}
                  width={1440}
                  height={900}
                  className="h-auto w-full"
                  priority={step.index === "1"}
                />
              </figure>
            ) : (
              <div className="flex aspect-[16/10] items-center justify-center rounded-md border border-dashed border-border p-6 text-center">
                <p className="text-sm text-ink-soft">
                  No screenshot yet. Run{" "}
                  <code className="font-mono text-xs text-foreground">npm run docs:screens</code>{" "}
                  to make one.
                </p>
              </div>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}
