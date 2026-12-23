"use client";

import React from "react";
import Link from "next/link";
import { GithubIcon } from "@/components/icons/brand";
import { cn } from "@/lib/utils";
import { PublicationList } from "@/components/publications/verified-publications";
import { EditorialButton } from "@/components/editorial";
import { SearchModeCards } from "@/components/landing/SearchModeCards";
import { SearchPreview } from "@/components/landing/SearchPreview";
import { formatNumber } from "@/lib/format-stats";
import {
  huggingFaceOrgUrl,
  outputs,
  partnerPublications,
  partners,
  projectFunding,
  publications,
  teamMembers,
} from "@/lib/project-content";

// ─────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────

interface LandingStats {
  total_documents: number;
  judgments?: number;
  judgments_pl?: number;
  judgments_uk?: number;
  last_updated?: string | null;
}

interface LandingPageProps {
  stats?: LandingStats | null;
  statsLoading?: boolean;
  statsError?: boolean;
}

function StatsUnavailable() {
  return (
    <div role="alert" className="flex flex-col gap-1">
      <p className="text-[15px] font-medium text-foreground">
        Statistics are temporarily unavailable
      </p>
      <p className="text-sm text-ink-soft">
        Corpus figures could not be loaded. Try again later.
      </p>
    </div>
  );
}

// Demo queries — each runs the query on /search, with `lang` selecting the
// corpus. Open to signed-out visitors since issue #510; these previously
// pointed at /auth/login, so the landing page advertised search and
// delivered a login form.
const demoQueries: ReadonlyArray<{
  label: string;
  href: string;
  lang: "PL" | "EN";
}> = [
  {
    label: "Frankowicze i abuzywne klauzule",
    href: "/search?q=Frankowicze%20i%20abuzywne%20klauzule&lang=pl",
    lang: "PL",
  },
  {
    label: "Murder conviction appeal",
    href: "/search?q=Murder%20conviction%20appeal&lang=en",
    lang: "EN",
  },
  {
    label: "Skarga do sądu administracyjnego",
    href: "/search?q=Skarga%20do%20s%C4%85du%20administracyjnego&lang=pl",
    lang: "PL",
  },
  {
    label: "Consumer protection in financial services",
    href: "/search?q=Consumer%20protection%20in%20financial%20services&lang=en",
    lang: "EN",
  },
];

const externalLinkProps = {
  target: "_blank",
  rel: "noopener noreferrer",
} as const;

const textLinkClass =
  "rounded-sm text-primary underline underline-offset-4 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

const containerClass = "mx-auto w-full max-w-6xl px-6 lg:px-8";

function formatFigure(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 10_000) return `${formatNumber(Math.floor(n / 1_000))}K`;
  return formatNumber(n);
}

// ─────────────────────────────────────────────
// Building blocks
// ─────────────────────────────────────────────

function Section({
  children,
  className,
  id,
}: {
  children: React.ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section
      id={id}
      className={cn("scroll-mt-20 border-t border-border py-16 md:py-20", className)}
    >
      <div className={containerClass}>{children}</div>
    </section>
  );
}

function SectionHeading({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-10 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="flex max-w-2xl flex-col gap-2">
        <p className="text-[13px] font-medium leading-5 text-ink-soft">{eyebrow}</p>
        <h2 className="text-2xl font-medium leading-8 text-foreground sm:text-[28px] sm:leading-9">
          {title}
        </h2>
        {description && (
          <p className="text-[15px] leading-6 text-ink-soft">{description}</p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

function Figure({
  value,
  label,
  detail,
  loading,
}: {
  value: React.ReactNode;
  label: string;
  detail?: string;
  loading?: boolean;
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="flex h-9 items-end text-2xl font-medium leading-9 tabular-nums text-foreground sm:text-[32px]">
        {loading ? (
          <span className="inline-block h-8 w-28 animate-pulse rounded-sm bg-muted" />
        ) : (
          value
        )}
      </span>
      <span className="text-sm font-medium text-foreground">{label}</span>
      {detail && <span className="text-sm text-ink-soft">{detail}</span>}
    </div>
  );
}

// ─────────────────────────────────────────────
// Hero
// ─────────────────────────────────────────────

function HeroSection({ stats, statsLoading, statsError }: LandingPageProps) {
  const totalJudgments = stats?.judgments ?? stats?.total_documents ?? 0;

  return (
    <section className="overflow-hidden">
      <div className={cn(containerClass, "pb-16 pt-12 md:pb-20 md:pt-20")}>
        <div className="flex max-w-3xl flex-col gap-6">
          <p className="text-[13px] font-medium leading-5 text-ink-soft">
            <span>JuDDGES</span>
            <span aria-hidden className="mx-2 text-ink-muted">·</span>
            Wrocław University of Science and Technology
          </p>
          <h1 className="font-display text-[40px] font-normal leading-[1.08] tracking-[-0.02em] text-foreground sm:text-5xl md:text-[56px] md:leading-[1.04]">
            Search and compare court judgments from Poland and England &amp; Wales
          </h1>
          <p className="max-w-2xl text-lg leading-7 text-ink-soft">
            An open-source research platform for legal researchers. Search the
            full corpus of about 2.7 million Polish judgments, or compare Polish
            and English judgments side by side, with structured data extracted
            from each one.
          </p>
          <div className="flex flex-col gap-3 pt-2 sm:flex-row">
            <EditorialButton href="/search" size="lg" arrow className="w-full sm:w-auto">
              Try search
            </EditorialButton>
            <EditorialButton href="/auth/sign-up" variant="secondary" size="lg" className="w-full sm:w-auto">
              Create free account
            </EditorialButton>
          </div>
        </div>

        <SearchPreview className="mt-12 md:mt-16" />

        <div className="mt-10 flex flex-col gap-3">
          <p className="text-[13px] font-medium leading-5 text-ink-soft">Example queries</p>
          <ul className="flex flex-wrap gap-2">
            {demoQueries.map((item) => (
              <li key={item.label}>
                <Link
                  href={item.href}
                  className="group inline-flex min-h-9 items-center gap-2 rounded-md border border-border bg-card px-3 py-1.5 text-sm text-foreground transition-[background-color,border-color,transform] duration-150 ease-out-editorial hover:border-input hover:bg-muted active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                >
                  <span className="font-mono text-xs text-ink-muted">{item.lang}</span>
                  <span>{item.label}</span>
                  <span aria-hidden className="text-ink-muted transition-colors group-hover:text-foreground">→</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-12 grid grid-cols-3 gap-x-4 gap-y-8 border-t border-border pt-8 sm:gap-x-6">
          {statsError ? (
            <StatsUnavailable />
          ) : (
            totalJudgments > 0 || statsLoading ? (
              <Figure
                value={formatFigure(totalJudgments)}
                label="Judgments indexed"
                detail="In the comparative set"
                loading={statsLoading}
              />
            ) : (
              <Figure value="2.7M" label="Polish judgments" detail="Full corpus" />
            )
          )}
          <Figure value="2" label="Jurisdictions" detail="Poland, England & Wales" />
          <Figure value="Free" label="Academic access" detail="Open-source, Apache-2.0" />
        </div>
      </div>
    </section>
  );
}

// ─────────────────────────────────────────────
// Search modes
// ─────────────────────────────────────────────

function SearchModesSection({ stats }: Pick<LandingPageProps, "stats">) {
  const curated =
    stats?.judgments_pl && stats?.judgments_uk
      ? stats.judgments_pl + stats.judgments_uk
      : null;
  return (
    <Section id="search-modes">
      <SectionHeading
        eyebrow="Search modes"
        title="Polish native or comparative"
        description="Search every Polish judgment at full scale, or compare Polish and English judgments with structured, extracted data."
      />
      <SearchModeCards curatedCount={curated} />
    </Section>
  );
}

// ─────────────────────────────────────────────
// About the project
// ─────────────────────────────────────────────

const projectHighlights: ReadonlyArray<{ title: string; description: string }> = [
  {
    title: "Two jurisdictions",
    description:
      "Criminal court records from Poland and England & Wales, coded the same way so they can be compared across legal systems.",
  },
  {
    title: "Language models with human review",
    description:
      "Language models draft the annotations of legal texts, and legal experts check and correct them.",
  },
  {
    title: "Open science",
    description:
      "All software and tools are open source, so researchers and public institutions in any discipline can reuse them.",
  },
  {
    title: "Annotation at scale",
    description:
      "A legal research repository with flexible meta-annotation of judgments across courts, languages and formats.",
  },
];

const projectDetails: ReadonlyArray<{ label: string; value: string; detail: string }> = [
  { label: "Duration", value: "Jan 2024 – Jan 2026", detail: "Two-year research programme" },
  { label: "Funding", value: "€529,384.67", detail: "European research grant" },
  {
    label: "Institution",
    value: "Wrocław Tech",
    detail: "Wrocław University of Science and Technology",
  },
];

function AboutProjectSection() {
  return (
    <Section id="about">
      <SectionHeading
        eyebrow="About the project"
        title="The JuDDGES project"
        description="JuDDGES studies judicial decisions across legal systems. The project builds open tools and datasets that make judgments from different courts, languages and formats comparable, so researchers can test theories of judicial decision-making."
      />

      <ul className="grid grid-cols-1 gap-x-10 gap-y-8 md:grid-cols-2">
        {projectHighlights.map((item) => (
          <li key={item.title} className="flex flex-col gap-2 border-t border-border pt-4">
            <h3 className="text-base font-medium text-foreground">{item.title}</h3>
            <p className="text-[15px] leading-6 text-ink-soft">{item.description}</p>
          </li>
        ))}
      </ul>

      <dl className="mt-12 grid grid-cols-1 divide-y divide-border rounded-lg border border-border bg-card sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        {projectDetails.map((item) => (
          <div key={item.label} className="flex flex-col gap-1 p-6">
            <dt className="text-[13px] font-medium text-ink-soft">{item.label}</dt>
            <dd className="text-xl font-medium leading-7 tabular-nums text-foreground">{item.value}</dd>
            <dd className="text-sm text-ink-soft">{item.detail}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-6 flex flex-col gap-4 rounded-lg border border-border bg-card p-6 md:flex-row md:items-start md:justify-between md:gap-10">
        <div className="flex max-w-2xl flex-col gap-2">
          <h3 className="text-base font-medium text-foreground">
            Part of an open-source research ecosystem
          </h3>
          <p className="text-[15px] leading-6 text-ink-soft">
            This platform works alongside a human-in-the-loop annotation
            workbench and the parent JuDDGES research repository, maintained by
            collaborating teams. Together they take raw judgment text through
            to verified research data.
          </p>
          <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-2 text-[13px] text-ink-soft">
            {["pwr-ai/JuDDGES", "tsantosh7/hitl-tool", "pwr-ai/juddges-app"].map((repo) => (
              <li key={repo} className="inline-flex items-center gap-1.5">
                <GithubIcon className="size-4 text-ink-muted" aria-hidden />
                <span className="font-mono">{repo}</span>
              </li>
            ))}
          </ul>
        </div>
        <EditorialButton href="/ecosystem" variant="secondary" size="sm" arrow className="shrink-0 self-start">
          Explore the ecosystem
        </EditorialButton>
      </div>

      {/* Developers callout (wave 3, MCP product) */}
      <div className="mt-6 flex flex-col gap-4 rounded-lg border border-border bg-card p-6 md:flex-row md:items-start md:justify-between md:gap-10">
        <div className="flex max-w-2xl flex-col gap-2">
          <h3 className="text-base font-medium text-foreground">
            Bring the corpus into your AI tools
          </h3>
          <p className="text-[15px] leading-6 text-ink-soft">
            Connect Claude, Cursor or any MCP client to Polish and UK
            judgments through a read-only MCP server with checkable
            citations.
          </p>
        </div>
        <EditorialButton href="/developers" variant="secondary" size="sm" arrow className="shrink-0 self-start">
          MCP server for developers
        </EditorialButton>
      </div>
    </Section>
  );
}

// ─────────────────────────────────────────────
// Capabilities
// ─────────────────────────────────────────────

const capabilities: ReadonlyArray<{
  title: string;
  description: string;
  features: ReadonlyArray<string>;
  href: string;
  cta: string;
}> = [
  {
    title: "Semantic search",
    description:
      "Find relevant cases by meaning as well as by keywords. Search ranks judgments by how close they are to your question, in Polish and English.",
    features: [
      "Full-text and vector search",
      "Results across jurisdictions",
      "Filters by court, date and topic",
    ],
    href: "/search",
    cta: "Try search",
  },
  {
    title: "Schema extraction",
    description:
      "Define the fields you need, and the extraction step fills them in for every judgment in a collection. The result is a dataset you can filter and export.",
    features: [
      "Custom field definitions",
      "Batch processing",
      "Export of structured data",
    ],
    href: "/schemas/new",
    cta: "Create a schema",
  },
];

function CapabilitiesSection() {
  return (
    <Section id="capabilities">
      <SectionHeading
        eyebrow="Capabilities"
        title="Search judgments, then extract data from them"
        description="Find the relevant decisions first, then turn them into structured, comparable data."
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {capabilities.map((cap) => (
          <div key={cap.title} className="flex flex-col gap-4 rounded-lg border border-border bg-card p-6">
            <h3 className="text-lg font-medium leading-7 text-foreground">{cap.title}</h3>
            <p className="text-[15px] leading-6 text-ink-soft">{cap.description}</p>
            <ul className="flex flex-1 flex-col">
              {cap.features.map((f) => (
                <li key={f} className="border-t border-border py-2.5 text-sm text-foreground">
                  {f}
                </li>
              ))}
            </ul>
            <EditorialButton href={cap.href} variant="secondary" size="sm" arrow className="self-start">
              {cap.cta}
            </EditorialButton>
          </div>
        ))}
      </div>
    </Section>
  );
}

// ─────────────────────────────────────────────
// Corpus coverage
// ─────────────────────────────────────────────

function DataAuthoritySection({ stats, statsLoading, statsError }: LandingPageProps) {
  const totalJudgments = stats?.judgments ?? stats?.total_documents ?? 0;
  const show = (n: number | undefined) => formatFigure(n ?? 0);

  const items = [
    { count: totalJudgments, value: show(totalJudgments), label: "Judgments in the comparative set", detail: "Polish and English" },
    { count: stats?.judgments_pl ?? 0, value: show(stats?.judgments_pl), label: "Polish judgments", detail: "Common and appellate courts" },
    { count: stats?.judgments_uk ?? 0, value: show(stats?.judgments_uk), label: "UK judgments", detail: "England & Wales" },
    { count: 2_700_000, value: "2.7M", label: "Polish full corpus", detail: "Searchable in Polish native mode" },
  ].filter((item) => statsLoading || item.count > 0);

  return (
    <Section id="coverage">
      <SectionHeading
        eyebrow="Corpus"
        title="What you can search"
        description="Court decisions from Poland and England & Wales, indexed for full-text and semantic search."
      />
      {statsError ? (
        <StatsUnavailable />
      ) : (
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {items.map((item) => (
            <div key={item.label} className="border-t border-border pt-4">
              <Figure
                value={item.value}
                label={item.label}
                detail={item.detail}
                loading={statsLoading && item.label !== "Polish full corpus"}
              />
            </div>
          ))}
        </div>
      )}
    </Section>
  );
}

// ─────────────────────────────────────────────
// How it works
// ─────────────────────────────────────────────

const steps: ReadonlyArray<{ title: string; description: string }> = [
  {
    title: "Search or ask",
    description:
      "Type a legal question or a search query in Polish or English. Legal terminology works in both languages.",
  },
  {
    title: "Review the results",
    description:
      "Judgments come back ranked by relevance, each with its case number, court and date, so you can cite the decision.",
  },
  {
    title: "Analyse and extract",
    description:
      "Save judgments to collections, or define a schema to extract structured data from all of them at once.",
  },
];

function HowItWorksSection() {
  return (
    <Section id="how-it-works">
      <SectionHeading eyebrow="How it works" title="From a question to evidence in three steps" />
      <ol className="grid grid-cols-1 gap-x-10 gap-y-8 md:grid-cols-3">
        {steps.map((step, i) => (
          <li key={step.title} className="flex flex-col gap-2 border-t border-border pt-4">
            <span className="text-sm tabular-nums text-ink-muted">Step {i + 1}</span>
            <h3 className="text-base font-medium text-foreground">{step.title}</h3>
            <p className="text-[15px] leading-6 text-ink-soft">{step.description}</p>
          </li>
        ))}
      </ol>
    </Section>
  );
}

// ─────────────────────────────────────────────
// Partners, outputs, publications, team (#759)
// ─────────────────────────────────────────────

function PartnersSection() {
  return (
    <Section id="partners">
      <SectionHeading
        eyebrow="Consortium"
        title="Built by an international consortium"
        description={
          <>
            Funded by {projectFunding.funder}, call {projectFunding.call}.
            Project coordinator: {projectFunding.coordinator}.{" "}
            <a href={projectFunding.siteUrl} className={textLinkClass} {...externalLinkProps}>
              juddges-project.eu
            </a>
          </>
        }
      />
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] gap-4">
        {partners.map((partner) => (
          <li key={partner.name} className="flex flex-col gap-2 rounded-lg border border-border bg-card p-5">
            <p className="text-[13px] text-ink-muted">
              {partner.country}
              {partner.consortium ? "" : ", collaborating institution"}
            </p>
            <h3 className="text-base font-medium leading-6 text-foreground">{partner.name}</h3>
            <p className="text-sm leading-5 text-ink-soft">{partner.description}</p>
            {partner.url && (
              <a href={partner.url} className={cn("mt-1 self-start text-sm", textLinkClass)} {...externalLinkProps}>
                ANR-23-CHRO-0001 grant page
              </a>
            )}
          </li>
        ))}
      </ul>
    </Section>
  );
}

function ResultsSection() {
  return (
    <Section id="results">
      <SectionHeading
        eyebrow="Outputs"
        title="Datasets, software and code"
        description={
          <>
            Released openly by the project.{" "}
            <a href={huggingFaceOrgUrl} className={textLinkClass} {...externalLinkProps}>
              All datasets on Hugging Face
            </a>
          </>
        }
      />
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] gap-4">
        {outputs.map((output) => (
          <li key={output.title} className="flex flex-col gap-2 rounded-lg border border-border bg-card p-5">
            <h3 className="break-words font-mono text-sm text-foreground">
              {output.url ? (
                <a href={output.url} className={textLinkClass} {...externalLinkProps}>
                  {output.title}
                </a>
              ) : (
                output.title
              )}
            </h3>
            <p className="text-sm leading-5 text-ink-soft">{output.description}</p>
            {output.doi && (
              <p className="mt-auto pt-1 text-[13px] text-ink-muted">
                DOI{" "}
                <a href={`https://doi.org/${output.doi}`} className={cn("font-mono", textLinkClass)} {...externalLinkProps}>
                  {output.doi}
                </a>
              </p>
            )}
          </li>
        ))}
      </ul>
    </Section>
  );
}

function PublicationsSection() {
  return (
    <Section id="publications">
      <SectionHeading
        eyebrow="Research"
        title="Publications"
        action={
          <EditorialButton href="/publications" variant="secondary" size="sm" arrow>
            All publications
          </EditorialButton>
        }
      />
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-2">
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-medium text-ink-soft">Project publications</h3>
          <PublicationList publications={publications} />
        </div>
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-medium text-ink-soft">Partner publications</h3>
          <PublicationList publications={partnerPublications} />
        </div>
      </div>
    </Section>
  );
}

function TeamSection() {
  return (
    <Section id="team">
      <SectionHeading
        eyebrow="People"
        title="The team"
        action={
          <EditorialButton href="/team" variant="secondary" size="sm" arrow>
            Meet the team
          </EditorialButton>
        }
      />
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-x-6 gap-y-6">
        {teamMembers.map((member) => (
          <li key={member.name} className="flex flex-col gap-1 border-t border-border pt-4">
            <h3 className="text-[15px] font-medium text-foreground">{member.name}</h3>
            <p className="text-sm text-ink-soft">{member.role}</p>
            <p className="text-sm text-ink-muted">{member.affiliation}</p>
          </li>
        ))}
      </ul>
    </Section>
  );
}

// ─────────────────────────────────────────────
// Closing call to action
// ─────────────────────────────────────────────

function TrustCTASection() {
  return (
    <Section>
      <div className="flex flex-col gap-6 rounded-lg border border-border bg-card p-8 md:flex-row md:items-center md:justify-between md:p-10">
        <div className="flex max-w-xl flex-col gap-2">
          <h2 className="text-2xl font-medium leading-8 text-foreground">
            Free for academic research
          </h2>
          <p className="text-[15px] leading-6 text-ink-soft">
            JuDDGES is a research project at Wrocław University of Science and
            Technology, open to researchers and institutions. Open source, hosted
            in the EU.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-3">
          <EditorialButton href="/search" size="lg" arrow>
            Open search
          </EditorialButton>
          <EditorialButton href="/auth/sign-up" variant="secondary" size="lg">
            Create free account
          </EditorialButton>
        </div>
      </div>
    </Section>
  );
}

// ─────────────────────────────────────────────
// Main Landing Page
// ─────────────────────────────────────────────

export function LandingPage({ stats, statsLoading, statsError }: LandingPageProps) {
  return (
    <div className="min-h-screen w-full bg-background">
      <HeroSection stats={stats} statsLoading={statsLoading} statsError={statsError} />
      <SearchModesSection stats={stats} />
      <AboutProjectSection />
      <CapabilitiesSection />
      <DataAuthoritySection stats={stats} statsLoading={statsLoading} statsError={statsError} />
      <HowItWorksSection />
      <PartnersSection />
      <ResultsSection />
      <PublicationsSection />
      <TeamSection />
      <TrustCTASection />
    </div>
  );
}
