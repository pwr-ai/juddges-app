'use client';

import Link from "next/link";
import { ContentPage, PageHeader } from "@/components/landing/content-page";
import {
  DATASET_COMPARISON_ANCHOR,
  DatasetComparisonSection,
} from "./_components/DatasetComparisonSection";

const useCases = [
  {
    href: "/use-cases/uk-judgments",
    title: "UK judgment analysis",
    description:
      "Coverage of England & Wales court judgments in the comparative set, with charts of judgments per court and per year.",
    meta: "England & Wales",
  },
  {
    href: `#${DATASET_COMPARISON_ANCHOR}`,
    title: "UK vs Polish dataset comparison",
    description:
      "Compare 6,050 UK and 6,050 Polish judgments by year, length, panel size, court, judges and vocabulary.",
    meta: "Corpus statistics",
  },
];

export default function UseCasesPage() {
  return (
    <ContentPage width="wide">
      <PageHeader
        title="Use cases"
        description="Worked examples of research questions answered with the judgments in JuDDGES."
      />
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(20rem,1fr))] gap-4">
        {useCases.map((item) => (
          <li key={item.href}>
            <Link
              href={item.href}
              className="group flex h-full flex-col gap-2 rounded-lg border border-border bg-card p-5 transition-[background-color,border-color,transform] duration-150 ease-out-editorial hover:border-input active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <span className="text-[13px] text-ink-muted">{item.meta}</span>
              <h2 className="text-base font-medium leading-6 text-foreground">{item.title}</h2>
              <p className="flex-1 text-sm leading-6 text-ink-soft">{item.description}</p>
              <span className="mt-2 text-sm font-medium text-primary">
                Open the analysis <span aria-hidden>→</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>

      <DatasetComparisonSection />
    </ContentPage>
  );
}
