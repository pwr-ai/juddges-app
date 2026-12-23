"use client";

import { useState } from "react";
import Link from "next/link";
import { BookOpen, Compass, FileText, Mail, MessageSquare } from "lucide-react";
import { SearchInput } from "@/lib/styles/components/search-input";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/lib/styles/components/accordion";
import { EditorialButton } from "@/components/editorial";
import { ContentPage, DocumentLayout, PageHeader } from "@/components/landing/content-page";
import { QUICKSTART_GUIDE_URL } from "@/lib/onboarding/links";
import { useTourStore } from "@/lib/store/tourStore";

const categories = [
  {
    id: "getting-started",
    title: "Getting started",
    questions: [
      {
        q: "I'm new. Where should I start?",
        a: "Take the onboarding tour at /onboarding. It is a three-step walk-through with screenshots covering search, collections and the base coding schema, and takes about 20 minutes. A longer version is in the documentation under Tutorials, First 30 minutes. For a task-by-task walk-through (search, collections, extraction schemas, citation checks, feedback) read the Quickstart guide, linked at the bottom of this page.",
      },
      {
        q: "What is JuDDGES?",
        a: "JuDDGES (Judicial Decision Data Gathering, Encoding and Sharing) is an open-source research platform from Wrocław University of Science and Technology for searching and analysing court judgments from Poland and England & Wales. It combines language models with a database of judgments.",
      },
      {
        q: "How do I create an account?",
        a: "Use Create free account on the home page or the sign-in page. For research collaboration or extended access, write to lukasz.augustyniak@pwr.edu.pl with your affiliation and research interests.",
      },
      {
        q: "Is JuDDGES free to use?",
        a: "Yes. JuDDGES is free for academic and research use. It is funded as part of the JuDDGES research project at Wrocław University of Science and Technology.",
      },
      {
        q: "What kind of legal documents can I find?",
        a: "There are two search modes. Polish native searches the full corpus of about 2.7 million Polish judgments from common courts and administrative courts (NSA), with hybrid semantic and keyword search tuned for Polish. Comparative works on a curated set of Polish and England & Wales judgments with structured extractions.",
      },
    ],
  },
  {
    id: "search",
    title: "Search",
    questions: [
      {
        q: "What is the difference between the Rabbit and Thinking search modes?",
        a: "Rabbit runs fast keyword searches for quick lookups. Thinking uses a language model to interpret complex queries and their context. Use Rabbit for straightforward searches and Thinking for complex legal research questions.",
      },
      {
        q: "How do I search for specific document types?",
        a: "Use the filters on the search page to narrow results by document type, jurisdiction, date range and language. You can also use search operators in your query.",
      },
      {
        q: "Can I save search results?",
        a: "Yes. Save individual judgments to collections, and organise collections by topic, case or research project.",
      },
      {
        q: "How recent is the database?",
        a: "The database is updated regularly. The home page shows statistics, including the date of the latest update. New judgments are usually added within 1 to 2 weeks of publication.",
      },
    ],
  },
  {
    id: "data-extraction",
    title: "Data extraction and schemas",
    questions: [
      {
        q: "What is data extraction?",
        a: "Data extraction fills in structured fields from judgments using a schema, for example party names, dates, legal citations or specific clauses.",
      },
      {
        q: "How do I create a custom schema?",
        a: "Open Schemas and create a schema by defining the fields you want. For each field you set a type (text, date, number), a description and validation rules. Extraction then fills these fields for the judgments you select.",
      },
      {
        q: "Can I export extracted data?",
        a: "Yes. Extracted data can be exported as CSV, JSON or XML for analysis in other tools.",
      },
      {
        q: "Which languages does extraction support?",
        a: "The platform mainly supports Polish legal documents. Extraction can also work in other languages, depending on the model configuration.",
      },
    ],
  },
  {
    id: "features",
    title: "Platform features",
    questions: [
      {
        q: "What are collections?",
        a: "Collections group judgments by topic, case or research project. You can create several, add judgments to them and share them with collaborators.",
      },
      {
        q: "How do document summaries work?",
        a: "Summaries give a short overview of a judgment: the key points, the decision and the legal reasoning. They are generated when you open a document.",
      },
      {
        q: "Can I compare several judgments?",
        a: "Yes. Ask the assistant a comparison question about the judgments. A side-by-side comparison view is planned.",
      },
      {
        q: "Which citation formats are supported?",
        a: "Documents carry standard citations following Polish legal citation conventions. You can export citations in several academic formats.",
      },
    ],
  },
  {
    id: "privacy",
    title: "Privacy and security",
    questions: [
      {
        q: "Is my data secure?",
        a: "Data is stored on servers in the EU with SSL encryption, following GDPR requirements. See the privacy policy for details.",
      },
      {
        q: "What data do you collect?",
        a: "Account information (email, name), usage data (searches) and research data (anonymised usage patterns). We use it to improve the platform and for academic research.",
      },
      {
        q: "Are my searches private?",
        a: "Your searches are linked to your account for personalisation and research, and are not shared publicly. Anonymised search patterns may be used in research.",
      },
      {
        q: "Can I delete my account and data?",
        a: "Yes. Under GDPR you can ask for your account and personal data to be deleted. Write to lukasz.augustyniak@pwr.edu.pl.",
      },
    ],
  },
  {
    id: "technical",
    title: "Technical support",
    questions: [
      {
        q: "The platform is loading slowly. What can I do?",
        a: "Slow loading can come from the network or from server load. Refresh the page, clear the browser cache or try again later. If it continues, write to lukasz.augustyniak@pwr.edu.pl.",
      },
      {
        q: "I found a bug. How do I report it?",
        a: "Email lukasz.augustyniak@pwr.edu.pl or open an issue at github.com/pwr-ai/juddges-app. Include the steps to reproduce, what you expected and any error messages.",
      },
      {
        q: "Which browsers are supported?",
        a: "Current versions of Chrome, Firefox, Safari and Edge.",
      },
      {
        q: "Can I use the platform on a phone?",
        a: "Yes, the layout adapts to small screens, though some features work best on a desktop or tablet.",
      },
    ],
  },
];

const quickLinks = [
  {
    href: "/contact",
    title: "Contact support",
    text: "Write to the team",
    icon: MessageSquare,
    external: false,
  },
  {
    href: "/about",
    title: "About the project",
    text: "The JuDDGES research project",
    icon: BookOpen,
    external: false,
  },
  {
    href: "https://github.com/pwr-ai/juddges-app",
    title: "Documentation",
    text: "Technical documentation on GitHub",
    icon: FileText,
    external: true,
  },
];

export default function HelpPage() {
  const [searchQuery, setSearchQuery] = useState("");
  const openTour = useTourStore((s) => s.openTour);

  const filteredCategories = categories
    .map((category) => ({
      ...category,
      questions: category.questions.filter(
        (q) =>
          searchQuery === "" ||
          q.q.toLowerCase().includes(searchQuery.toLowerCase()) ||
          q.a.toLowerCase().includes(searchQuery.toLowerCase())
      ),
    }))
    .filter((category) => category.questions.length > 0);

  return (
    <ContentPage>
      <PageHeader
        eyebrow="Help"
        title="Help centre"
        description="Answers to common questions about JuDDGES. If yours is not here, contact the team."
      />

      <div className="flex flex-col gap-6">
        <div className="max-w-2xl">
          <SearchInput
            placeholder="Search help"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            size="lg"
            showGlow={false}
          />
        </div>

        <ul className="grid grid-cols-[repeat(auto-fit,minmax(16rem,1fr))] gap-4">
          {quickLinks.map((link) => {
            const Icon = link.icon;
            return (
              <li
                key={link.href}
                className="relative flex flex-col gap-1 rounded-lg border border-border bg-card p-5 transition-[border-color,transform] duration-150 focus-within:border-input hover:border-input active:scale-[0.99]"
              >
                <Icon className="mb-2 size-4 text-ink-muted" aria-hidden />
                <h2 className="text-[15px] font-medium text-foreground">
                  <Link
                    href={link.href}
                    {...(link.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                    className="after:absolute after:inset-0 after:rounded-lg after:content-[''] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
                  >
                    {link.title}
                  </Link>
                </h2>
                <p className="text-sm text-ink-soft">{link.text}</p>
              </li>
            );
          })}
        </ul>
      </div>

      <DocumentLayout toc={filteredCategories.map((c) => ({ id: c.id, label: c.title }))}>
        {filteredCategories.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-lg border border-border bg-card px-6 py-12 text-center">
            <h2 className="text-lg font-medium text-foreground">No answers match your search</h2>
            <p className="text-sm text-ink-soft">
              Try other words or{" "}
              <Link href="/contact" className="text-primary underline underline-offset-4 hover:text-foreground">
                contact support
              </Link>
              .
            </p>
          </div>
        ) : (
          filteredCategories.map((category) => (
            <section
              key={category.id}
              id={category.id}
              aria-labelledby={`${category.id}-heading`}
              className="flex scroll-mt-20 flex-col gap-3"
            >
              <h2 id={`${category.id}-heading`} className="text-lg font-medium leading-7 text-foreground">
                {category.title}
              </h2>
              <Accordion
                type="multiple"
                className="flex flex-col divide-y divide-border overflow-hidden rounded-lg border border-border bg-card"
              >
                {category.questions.map((question, idx) => (
                  <AccordionItem
                    key={question.q}
                    value={`${category.id}-${idx}`}
                    className="border-0 px-5"
                  >
                    <AccordionTrigger className="py-4 text-left hover:no-underline">
                      <span className="text-[15px] font-medium text-foreground">{question.q}</span>
                    </AccordionTrigger>
                    <AccordionContent className="pb-4 text-[15px] leading-7 text-ink-soft">
                      {question.a}
                    </AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>
            </section>
          ))
        )}

        <div className="flex flex-col gap-4 rounded-lg border border-border bg-card p-6">
          <div className="flex flex-col gap-1">
            <h2 className="text-base font-medium text-foreground">Still need help?</h2>
            <p className="text-sm leading-6 text-ink-soft">
              Write to the team, or take the tour of the main features again.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <EditorialButton href="/contact">Contact support</EditorialButton>
            <EditorialButton variant="secondary" onClick={() => openTour()}>
              <span className="inline-flex items-center gap-2">
                <Compass className="size-4 text-ink-muted" aria-hidden />
                Show tour
              </span>
            </EditorialButton>
            <EditorialButton href={QUICKSTART_GUIDE_URL} external variant="secondary">
              Quickstart guide
            </EditorialButton>
            <EditorialButton href="mailto:lukasz.augustyniak@pwr.edu.pl" variant="secondary">
              <span className="inline-flex items-center gap-2">
                <Mail className="size-4 text-ink-muted" aria-hidden />
                Email us
              </span>
            </EditorialButton>
          </div>
        </div>
      </DocumentLayout>
    </ContentPage>
  );
}
