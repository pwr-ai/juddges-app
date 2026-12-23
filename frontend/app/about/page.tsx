"use client";

import { BookOpen, Code2, Mail } from "lucide-react";
import { GithubIcon } from "@/components/icons/brand";
import { EditorialButton } from "@/components/editorial";
import {
  ContentPage,
  ContentSection,
  DocumentLayout,
  LinkRow,
  PageHeader,
  Prose,
  cardClass,
} from "@/components/landing/content-page";
import { useAuth } from "@/contexts/AuthContext";
import { cn } from "@/lib/utils";

const toc = [
  { id: "platform", label: "The platform" },
  { id: "project", label: "The research project" },
  { id: "ecosystem", label: "Open-source ecosystem" },
  { id: "university", label: "Home institution" },
  { id: "contact", label: "Contact" },
];

const methods = [
  "Large language models",
  "Vector databases",
  "Information extraction",
  "Semantic search",
  "Retrieval-augmented generation",
  "Natural language processing",
];

const goals = [
  {
    title: "Equip researchers",
    text: "Tools for in-depth analysis of judicial decisions.",
  },
  {
    title: "Open science",
    text: "Software and annotated datasets published for research and teaching.",
  },
  {
    title: "Empirical legal research",
    text: "Testing theories of judicial decision-making against real judgments.",
  },
];

const universityFacts = [
  { value: "1945", label: "Founded" },
  { value: "26,000+", label: "Students" },
  { value: "4,000+", label: "Academic staff" },
  { value: "14", label: "Faculties" },
];

const rankings = [
  "QS World University Rankings: 7 scientific fields classified",
  "Material sciences: 301–350 globally",
  "Mathematics: 201–300 globally (ARWU)",
  "Regional ranking, Europe and Central Asia: 43rd",
];

export default function AboutPage(): React.JSX.Element {
  const { user } = useAuth();

  return (
    <ContentPage>
      <PageHeader
        eyebrow="About"
        title="About JuDDGES"
        description="Open tools and data for the empirical study of court judgments, built at Wrocław University of Science and Technology."
      />

      <DocumentLayout toc={toc}>
        <ContentSection
          id="platform"
          title="The platform"
          description="Judicial Decision Data Gathering, Encoding and Sharing"
        >
          <Prose>
            <p>
              JuDDGES is a platform for analysing legal documents, mainly court
              judgments. It uses language models to:
            </p>
            <ul>
              <li>Analyse long and complex legal documents</li>
              <li>Extract the relevant information from court judgments</li>
              <li>Show patterns in judicial reasoning and in case law over time</li>
              <li>Support legal professionals in research and analysis</li>
              <li>Make legal information easier to reach</li>
            </ul>
            <p>
              The platform has two search modes. <strong>Polish native</strong>{" "}
              searches the full corpus of about 2.7 million judgments from Polish
              common and administrative courts. <strong>Comparative</strong> works
              on a curated set of Polish and England &amp; Wales judgments with
              structured extractions, for comparison across jurisdictions and
              languages.
            </p>
          </Prose>
          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-medium text-ink-soft">Methods</h3>
            <ul className="flex flex-wrap gap-2">
              {methods.map((m) => (
                <li key={m} className="rounded-md bg-muted px-2.5 py-1 text-[13px] text-foreground">
                  {m}
                </li>
              ))}
            </ul>
          </div>
        </ContentSection>

        <ContentSection
          id="project"
          title="The research project"
          description="Judicial Decision-making Data Generation and Evaluation System"
        >
          <Prose>
            <p>
              The JuDDGES project applies natural language processing and
              human-in-the-loop methods to how legal researchers find, annotate
              and analyse judicial decisions across jurisdictions.
            </p>
            <p>
              The project builds open software for flexible meta-annotation of
              records from criminal courts in different legal systems, starting
              with Poland and England &amp; Wales. The aim is to support the
              development and empirical testing of theories of judicial
              decision-making, and to inform judicial policy and practice.
            </p>
          </Prose>
          <dl className={cn(cardClass, "grid grid-cols-1 divide-y divide-border sm:grid-cols-3 sm:divide-x sm:divide-y-0")}>
            {goals.map((goal) => (
              <div key={goal.title} className="flex flex-col gap-1 p-5">
                <dt className="text-sm font-medium text-foreground">{goal.title}</dt>
                <dd className="text-sm leading-5 text-ink-soft">{goal.text}</dd>
              </div>
            ))}
          </dl>
          <p className="text-sm text-ink-soft">
            Jurisdictions covered: Poland <span className="font-mono text-ink-muted">PL</span>,
            England &amp; Wales <span className="font-mono text-ink-muted">E&amp;W</span>
          </p>
        </ContentSection>

        <ContentSection id="ecosystem" title="Open-source ecosystem">
          <Prose>
            <p>
              This platform is one of several independently maintained projects
              that together form the JuDDGES research pipeline. The parent
              research project holds the datasets, NLP pipelines and
              human-in-the-loop experiments. An annotation workbench maintained
              by partner contributors produces the verified annotations that
              this platform and other tools use.
            </p>
            <p>
              The projects stay separate and exchange data in shared open
              formats, so each team can release on its own schedule.
            </p>
          </Prose>
          <ul className={cn(cardClass, "flex flex-col divide-y divide-border overflow-hidden")}>
            <li>
              <LinkRow
                external
                href="https://github.com/pwr-ai/JuDDGES"
                icon={<GithubIcon />}
                title="JuDDGES research"
                detail="Datasets, NLP pipelines, model training"
              />
            </li>
            <li>
              <LinkRow
                external
                href="https://github.com/tsantosh7/hitl-tool"
                icon={<GithubIcon />}
                title="HITL annotation tool"
                detail="Expert verification of extracted fields"
              />
            </li>
            <li>
              <LinkRow
                external
                href="https://github.com/pwr-ai/juddges-app"
                icon={<GithubIcon />}
                title="JuDDGES App"
                detail="This platform"
              />
            </li>
          </ul>
          <EditorialButton href="/ecosystem" variant="secondary" size="sm" arrow className="self-start">
            How the projects fit together
          </EditorialButton>
        </ContentSection>

        <ContentSection
          id="university"
          title="Wrocław University of Science and Technology"
          description="Home institution"
        >
          <Prose>
            <p>
              Wrocław University of Science and Technology (Politechnika
              Wrocławska) is a technical university in Wrocław, Poland, founded
              in 1945. Its main campus is near Plac Grunwaldzki, by the Oder
              river.
            </p>
            <p>
              The university is in the 901–1000 band of the Shanghai Ranking
              (ARWU 2021) and third among Polish technical universities. It runs
              14 faculties across engineering, sciences, medicine and social
              sciences. This platform is developed by its Department of
              Artificial Intelligence, which works on machine learning, natural
              language processing and legal informatics.
            </p>
          </Prose>
          <dl className="grid grid-cols-2 gap-6 border-y border-border py-5 sm:grid-cols-4">
            {universityFacts.map((fact) => (
              <div key={fact.label} className="flex flex-col gap-1">
                <dd className="text-2xl font-medium leading-8 tabular-nums text-foreground">{fact.value}</dd>
                <dt className="order-last text-sm text-ink-soft">{fact.label}</dt>
              </div>
            ))}
          </dl>
          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-medium text-ink-soft">International rankings</h3>
            <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm leading-6 text-ink-soft">
              {rankings.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </div>
        </ContentSection>

        <ContentSection
          id="contact"
          title="Contact"
          description="Research questions, collaboration or technical issues"
        >
          <ul className={cn(cardClass, "flex flex-col divide-y divide-border overflow-hidden")}>
            <li>
              <LinkRow
                href="mailto:lukasz.augustyniak@pwr.edu.pl"
                icon={<Mail />}
                title="Email the team"
                detail="lukasz.augustyniak@pwr.edu.pl"
              />
            </li>
            <li>
              <LinkRow
                external
                href="https://github.com/pwr-ai/juddges-app"
                icon={<GithubIcon />}
                title="Source code on GitHub"
                detail="pwr-ai/juddges-app"
              />
            </li>
            <li>
              <LinkRow href="/use-cases" icon={<BookOpen />} title="Use cases" detail="Worked examples" />
            </li>
            <li>
              <LinkRow href="/developers" icon={<Code2 />} title="Developers" detail="Connect via MCP" />
            </li>
          </ul>
        </ContentSection>

        <div className={cn(cardClass, "flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between")}>
          <div className="flex flex-col gap-1">
            <h2 className="text-base font-medium text-foreground">Start searching</h2>
            <p className="text-sm text-ink-soft">Free for academic research.</p>
          </div>
          {user ? (
            <EditorialButton href="/" arrow>
              Go to dashboard
            </EditorialButton>
          ) : (
            <div className="flex flex-wrap gap-2">
              <EditorialButton href="/auth/sign-up" arrow>
                Create free account
              </EditorialButton>
              <EditorialButton href="/auth/login" variant="secondary">
                Sign in
              </EditorialButton>
            </div>
          )}
        </div>
      </DocumentLayout>
    </ContentPage>
  );
}
