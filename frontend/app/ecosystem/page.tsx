"use client";

import { BookOpen, Globe, Mail } from "lucide-react";
import { GithubIcon } from "@/components/icons/brand";
import { EditorialButton } from "@/components/editorial";
import { MermaidDiagram } from "@/components/ecosystem/MermaidDiagram";
import {
  ContentPage,
  ContentSection,
  LinkRow,
  PageHeader,
  Prose,
  cardClass,
} from "@/components/landing/content-page";
import { cn } from "@/lib/utils";

const ECOSYSTEM_FLOW = `flowchart LR
    subgraph Sources["Raw sources"]
        PL["Polish<br/>court judgments"]
        UK["England & Wales<br/>court judgments"]
    end

    subgraph MDX["Middlesex University team"]
        HITL["HITL annotation tool<br/><i>tsantosh7/hitl-tool</i>"]
        Experts["Legal experts<br/>verify spans"]
    end

    subgraph Shared["Shared open data"]
        HF["Hugging Face datasets<br/><i>huggingface.co/JuDDGES</i>"]
    end

    subgraph PWR["Wrocław University team"]
        Research["JuDDGES research repo<br/><i>pwr-ai/JuDDGES</i>"]
        App["JuDDGES App<br/><i>pwr-ai/juddges-app</i>"]
    end

    Users(("Researchers<br/>and lawyers"))

    PL --> HITL
    UK --> HITL
    HITL --> Experts
    Experts --> HF
    Research --> HF
    HF --> Research
    HF --> App
    App --> Users

    classDef box fill:#FFFFFF,stroke:#C6C7C1,color:#1A1B19
    classDef here fill:#E6EDE9,stroke:#2E5A4B,color:#1A1B19

    class PL,UK,HITL,Experts,HF,Research,Users box
    class App here
`;

type ProjectCard = {
  name: string;
  tagline: string;
  role: "this-app" | "upstream" | "parent";
  team: string;
  description: string;
  href: string;
  repo: string;
  badges: string[];
};

const PROJECTS: ProjectCard[] = [
  {
    name: "JuDDGES research",
    tagline: "Parent research project",
    role: "parent",
    team: "Wrocław University of Science and Technology",
    description:
      "The research project on legal NLP and human-in-the-loop machine learning for Polish and England & Wales judicial decisions. It holds the datasets, NLP pipelines, model training code and the Hugging Face datasets that the other tools use.",
    href: "https://github.com/pwr-ai/JuDDGES",
    repo: "pwr-ai/JuDDGES",
    badges: ["Datasets", "NLP pipelines", "HITL experiments", "Open science"],
  },
  {
    name: "HITL annotation tool",
    tagline: "Upstream annotation workbench",
    role: "upstream",
    team: "Middlesex University, London",
    description:
      "An annotation workbench where domain experts verify and correct LLM extractions from UK criminal court judgments across 43 canonical legal fields. The verified annotations go back into the JuDDGES datasets and benchmarks.",
    href: "https://github.com/tsantosh7/hitl-tool",
    repo: "tsantosh7/hitl-tool",
    badges: ["Human-in-the-loop", "Span verification", "UK criminal cases", "Hypothes.is integration"],
  },
  {
    name: "JuDDGES App",
    tagline: "This platform",
    role: "this-app",
    team: "Wrocław University of Science and Technology",
    description:
      "The web platform you are using now: hybrid semantic and full-text search, schema-driven extraction and analytics over Polish and England & Wales judgments, built on the datasets and models from the projects above.",
    href: "https://github.com/pwr-ai/juddges-app",
    repo: "pwr-ai/juddges-app",
    badges: ["Hybrid search", "Schema generator", "Analytics", "Open source"],
  },
];

const roleLabel: Record<ProjectCard["role"], string> = {
  "this-app": "You are here",
  upstream: "Upstream",
  parent: "Parent project",
};

const FLOW_STEPS = [
  {
    title: "Experts verify annotations",
    description:
      "Legal experts review and correct LLM-generated extractions in the HITL annotation tool, which gives verified spans for 43 canonical fields.",
    where: "HITL annotation tool",
  },
  {
    title: "Datasets are published",
    description:
      "Verified annotations and curated judgment corpora are released on Hugging Face under the JuDDGES organisation.",
    where: "huggingface.co/JuDDGES",
  },
  {
    title: "Researchers search and extract",
    description:
      "Researchers search judgments and extract structured data through this platform, using the datasets and models produced upstream.",
    where: "JuDDGES App",
  },
];

const PRINCIPLES = [
  {
    title: "Shared standards",
    text: "Verbatim span extractions, controlled vocabularies of legal codes and the Hugging Face dataset format connect the projects.",
  },
  {
    title: "Independent releases",
    text: "Each repository has its own versioning, CI and deployment, so a breaking change in one tool does not block the other.",
  },
  {
    title: "Open by default",
    text: "Code is published under permissive licences, and datasets are released on Hugging Face for reuse.",
  },
];

const DATASETS = [
  { lang: "PL", name: "pl-appealcourt-criminal", doi: "10.57967/hf/8772" },
  { lang: "UK", name: "en-appealcourt", doi: "10.57967/hf/8773" },
];

const linkClass =
  "rounded-sm text-foreground underline decoration-border underline-offset-4 transition-colors hover:text-primary hover:decoration-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export default function EcosystemPage(): React.JSX.Element {
  return (
    <ContentPage>
      <PageHeader
        eyebrow="Ecosystem"
        title="The JuDDGES ecosystem"
        description="Three open-source projects, maintained by two university teams, that take court judgments from raw text to verified research data."
        actions={
          <>
            <EditorialButton href="https://juddges.org" external variant="secondary" size="sm">
              juddges.org
            </EditorialButton>
            <EditorialButton href="https://huggingface.co/JuDDGES" external variant="secondary" size="sm">
              Hugging Face datasets
            </EditorialButton>
          </>
        }
      />

      <ContentSection id="overview" title="How the work is split">
        <Prose className="max-w-3xl">
          <p>
            JuDDGES is a set of focused tools. Each project is deployed on its
            own, has its own maintainers and lives in a separate Git repository,
            and together they form one research pipeline.
          </p>
          <p>
            The team at Wrocław University of Science and Technology builds this
            platform and the parent research project. Partner contributors at
            Middlesex University maintain the human-in-the-loop annotation
            workbench. Both release their code under permissive open-source
            licences, so anyone can inspect, reproduce or extend the pipeline,
            from raw judgment text to verified annotations to search.
          </p>
        </Prose>
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-medium text-ink-soft">Published datasets</h3>
          <ul className="flex flex-col gap-1.5 text-sm text-ink-soft">
            {DATASETS.map((d) => (
              <li key={d.doi} className="flex flex-wrap items-baseline gap-x-2">
                <span className="w-6 text-[13px] font-medium text-ink-muted">{d.lang}</span>
                <span className="font-mono text-[13px] text-foreground">{d.name}</span>
                <span className="text-ink-muted">DOI</span>
                <a href={`https://doi.org/${d.doi}`} target="_blank" rel="noopener noreferrer" className={cn("font-mono text-[13px]", linkClass)}>
                  {d.doi}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </ContentSection>

      <ContentSection id="projects" title="Projects" description="Each repository is open source and versioned on its own.">
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] gap-4">
          {PROJECTS.map((project) => (
            <li key={project.name} className={cn(cardClass, "flex flex-col gap-3 p-5")}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex flex-col gap-0.5">
                  <h3 className="text-base font-medium leading-6 text-foreground">{project.name}</h3>
                  <p className="text-sm text-ink-soft">{project.tagline}</p>
                </div>
                <span
                  className={cn(
                    "shrink-0 rounded-sm px-1.5 py-0.5 text-xs font-medium",
                    project.role === "this-app" ? "bg-selection text-primary" : "bg-muted text-ink-soft",
                  )}
                >
                  {roleLabel[project.role]}
                </span>
              </div>
              <p className="flex-1 text-sm leading-6 text-ink-soft">{project.description}</p>
              <ul className="flex flex-wrap gap-1.5">
                {project.badges.map((b) => (
                  <li key={b} className="rounded-sm bg-muted px-1.5 py-0.5 text-xs text-ink-soft">{b}</li>
                ))}
              </ul>
              <div className="flex flex-col items-start gap-1 border-t border-border pt-3">
                <span className="text-[13px] text-ink-muted">{project.team}</span>
                <a
                  href={project.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="-ml-2 inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <GithubIcon className="size-4 text-ink-muted" aria-hidden />
                  <span className="font-mono text-[13px]">{project.repo}</span>
                </a>
              </div>
            </li>
          ))}
        </ul>
      </ContentSection>

      <ContentSection
        id="data-flow"
        title="How data flows through the pipeline"
        description="From raw judgment text to research, in three stages, each owned by a different part of the collaboration."
      >
        <div className={cn(cardClass, "overflow-x-auto p-4 md:p-6")}>
          <MermaidDiagram
            chart={ECOSYSTEM_FLOW}
            className="flex min-h-72 items-center justify-center [&_svg]:h-auto [&_svg]:max-w-full"
            ariaLabel="JuDDGES ecosystem data flow: court judgments are annotated by experts in the HITL tool maintained at Middlesex University, the verified data is published as Hugging Face datasets shared with the Wrocław University team, whose research repository and JuDDGES App serve researchers and lawyers."
          />
        </div>
        <ol className="grid grid-cols-1 gap-x-8 gap-y-6 md:grid-cols-3">
          {FLOW_STEPS.map((step, i) => (
            <li key={step.title} className="flex flex-col gap-1.5 border-t border-border pt-4">
              <span className="text-[13px] tabular-nums text-ink-muted">Step {i + 1}</span>
              <h3 className="text-[15px] font-medium text-foreground">{step.title}</h3>
              <p className="text-sm leading-6 text-ink-soft">{step.description}</p>
              <p className="text-[13px] text-ink-muted">{step.where}</p>
            </li>
          ))}
        </ol>
      </ContentSection>

      <ContentSection id="why" title="Why separate projects">
        <Prose className="max-w-3xl">
          <p>
            Annotation workbenches and research platforms have different needs.
            Annotation tools are built for expert users, quick span editing and
            dataset export. Research platforms are built for scale, hybrid
            retrieval, access control and analytics. One codebase would force
            compromises on both.
          </p>
          <p>
            The projects stay separate and exchange data in shared open formats
            (Hugging Face datasets, JSONL exports, common code lists), so each
            team releases on its own schedule for its own users.
          </p>
        </Prose>
        <dl className="grid grid-cols-1 gap-x-8 gap-y-6 md:grid-cols-3">
          {PRINCIPLES.map((p) => (
            <div key={p.title} className="flex flex-col gap-1.5 border-t border-border pt-4">
              <dt className="text-[15px] font-medium text-foreground">{p.title}</dt>
              <dd className="text-sm leading-6 text-ink-soft">{p.text}</dd>
            </div>
          ))}
        </dl>
      </ContentSection>

      <ContentSection id="maintainers" title="Who maintains what">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className={cn(cardClass, "flex flex-col gap-3 p-5")}>
            <div className="flex flex-col gap-0.5">
              <h3 className="text-[15px] font-medium text-foreground">JuDDGES App and research repository</h3>
              <p className="text-sm text-ink-soft">Wrocław University of Science and Technology</p>
            </div>
            <ul className="flex flex-col gap-2 text-sm">
              <li className="flex items-center gap-2">
                <Mail className="size-4 shrink-0 text-ink-muted" aria-hidden />
                <span className="text-foreground">Łukasz Augustyniak</span>
                <a href="mailto:lukasz.augustyniak@pwr.edu.pl" className={cn("truncate text-ink-soft", linkClass)}>
                  lukasz.augustyniak@pwr.edu.pl
                </a>
              </li>
            </ul>
          </div>
          <div className={cn(cardClass, "flex flex-col gap-3 p-5")}>
            <div className="flex flex-col gap-0.5">
              <h3 className="text-[15px] font-medium text-foreground">HITL annotation tool</h3>
              <p className="text-sm text-ink-soft">Middlesex University, London</p>
            </div>
            <ul className="flex flex-col gap-2 text-sm">
              <li className="flex flex-wrap items-center gap-x-2">
                <Mail className="size-4 shrink-0 text-ink-muted" aria-hidden />
                <span className="text-foreground">Prof. Mandeep K. Dhami</span>
                <a href="mailto:m.dhami@mdx.ac.uk" className={cn("text-ink-soft", linkClass)}>m.dhami@mdx.ac.uk</a>
              </li>
              <li className="flex flex-wrap items-center gap-x-2">
                <Mail className="size-4 shrink-0 text-ink-muted" aria-hidden />
                <span className="text-foreground">Prof. David Windridge</span>
                <a href="mailto:d.windridge@mdx.ac.uk" className={cn("text-ink-soft", linkClass)}>d.windridge@mdx.ac.uk</a>
              </li>
              <li className="flex flex-wrap items-center gap-x-2">
                <GithubIcon className="size-4 shrink-0 text-ink-muted" aria-hidden />
                <span className="text-foreground">Santosh Tirunagari</span>
                <a href="https://github.com/tsantosh7" target="_blank" rel="noopener noreferrer" className={cn("text-ink-soft", linkClass)}>
                  @tsantosh7
                </a>
                <span className="text-ink-muted">developer</span>
              </li>
            </ul>
          </div>
        </div>
      </ContentSection>

      <ContentSection id="links" title="Links" description="Repositories, the project website and shared resources.">
        <ul className={cn(cardClass, "grid grid-cols-1 divide-y divide-border overflow-hidden md:grid-cols-2 md:divide-y-0 md:[&>li]:border-b md:[&>li]:border-border md:[&>li:nth-child(odd)]:border-r")}>
          <li><LinkRow external href="https://juddges.org" icon={<Globe />} title="juddges.org" detail="Project website" /></li>
          <li><LinkRow external href="https://huggingface.co/JuDDGES" icon={<BookOpen />} title="Hugging Face datasets" detail="Shared open datasets" /></li>
          <li><LinkRow external href="https://github.com/pwr-ai/JuDDGES" icon={<GithubIcon />} title="JuDDGES research" detail="Parent research project" /></li>
          <li><LinkRow external href="https://github.com/tsantosh7/hitl-tool" icon={<GithubIcon />} title="HITL annotation tool" detail="Human-in-the-loop workbench" /></li>
          <li><LinkRow external href="https://github.com/pwr-ai/juddges-app" icon={<GithubIcon />} title="JuDDGES App" detail="This platform" /></li>
        </ul>
      </ContentSection>

      <div className={cn(cardClass, "flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between")}>
        <div className="flex max-w-2xl flex-col gap-1">
          <h2 className="text-base font-medium text-foreground">Collaborate</h2>
          <p className="text-sm leading-6 text-ink-soft">
            Both repositories accept contributions. Open an issue, propose a
            feature or join the discussion.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <EditorialButton href="/contact" arrow>Get in touch</EditorialButton>
          <EditorialButton href="/about" variant="secondary">About JuDDGES</EditorialButton>
        </div>
      </div>
    </ContentPage>
  );
}
