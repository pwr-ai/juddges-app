"use client";

import { useState, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { ONBOARDING_PAGE_PATH, QUICKSTART_GUIDE_URL } from "@/lib/onboarding/links";
import { cn } from "@/lib/utils";

interface WelcomeModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onComplete?: () => void;
  /** When set, finishing the last step navigates here (first run only). */
  finishHref?: string;
}

interface OnboardingStep {
  title: string;
  description: string;
  /** Plain feature lines, or phase/description pairs rendered as a two-column list. */
  features: Array<string | { term: string; detail: string }>;
  note?: "shortcut";
}

const onboardingSteps: OnboardingStep[] = [
  {
    title: "Case law from Poland and England & Wales",
    description:
      "JuDDGES lets you search, read and analyse court judgments from both jurisdictions. The tour takes about a minute.",
    features: [
      "Search judgments by phrase, citation or legal concept",
      "Ask questions and get answers that cite the judgments",
      "Turn judgments into structured data with a coding schema",
      "Compare courts, judges and trends over time",
    ],
  },
  {
    title: "Search",
    description:
      "Find judgments with text, semantic or hybrid search. Write the query the way you would ask a colleague.",
    features: [
      "Text mode matches exact phrases and citations",
      "Semantic mode finds judgments about the same legal concept",
      "Hybrid mode combines both",
      "Filter by jurisdiction, court, date and language",
    ],
  },
  {
    title: "Chat",
    description:
      "Ask about judgments in Polish or English. Each answer links to the judgments it draws on.",
    features: [
      "Ask for summaries, explanations and comparisons",
      "Every answer cites its source judgments",
      "Check answers against the cited judgments before you rely on them",
    ],
  },
  {
    title: "Collections",
    description: "Save judgments into named sets that stay with your account.",
    features: [
      "Group judgments by case, topic or project",
      "Add judgments from search results or the judgment page",
      "Rename and reorder collections in place",
      "Run extraction over a whole collection",
    ],
  },
  {
    title: "Schema extraction",
    description: "Extract structured fields from judgments with a coding schema.",
    features: [
      "Start from the base coding schema or write your own",
      "Extract dates, parties, outcomes and citations",
      "Run it on one judgment or a whole collection",
      "Export the results for analysis",
    ],
  },
  {
    title: "Find your way around",
    description:
      "The sidebar follows the research workflow. Each tool sits in the phase where you use it.",
    features: [
      { term: "Plan", detail: "Collections and the base coding schema" },
      { term: "Search", detail: "Judgments, extracted data, chat and topics" },
      { term: "Analyse", detail: "Precedents, argumentation and judge profiles" },
      { term: "Export", detail: "Compare and export annotated datasets" },
    ],
    note: "shortcut",
  },
  {
    title: "Using AI output in practice",
    description: "JuDDGES helps with research. It does not give legal advice.",
    features: [
      "Check every answer against the primary sources",
      "Keep your professional liability insurance current",
      "Follow your jurisdiction's rules of professional conduct",
    ],
  },
];

const lastStep = onboardingSteps.length - 1;

function StepBody({ step, active, isLast }: { step: OnboardingStep; active: boolean; isLast: boolean }) {
  const Title = active ? DialogTitle : "h2";
  const Description = active ? DialogDescription : "p";

  return (
    <div
      aria-hidden={!active}
      className={cn(
        "col-start-1 row-start-1 flex flex-col gap-6 transition-opacity duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]",
        active ? "visible opacity-100" : "invisible opacity-0",
      )}
    >
      <div className="flex flex-col gap-2 pr-8">
        <Title className="font-display text-2xl font-normal leading-tight text-foreground">
          {step.title}
        </Title>
        <Description className="text-[15px] leading-6 text-ink-soft">{step.description}</Description>
      </div>

      <ul className="flex flex-col gap-3">
        {step.features.map((feature) =>
          typeof feature === "string" ? (
            <li key={feature} className="flex items-start gap-3 text-sm leading-5 text-foreground">
              <Check className="mt-0.5 size-4 shrink-0 text-ink-muted" aria-hidden />
              {feature}
            </li>
          ) : (
            <li key={feature.term} className="grid grid-cols-[5rem_1fr] gap-3 text-sm leading-5">
              <span className="font-medium text-foreground">{feature.term}</span>
              <span className="text-ink-soft">{feature.detail}</span>
            </li>
          ),
        )}
      </ul>

      {isLast && (
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
          <a
            href={ONBOARDING_PAGE_PATH}
            tabIndex={active ? undefined : -1}
            className="font-medium text-foreground underline underline-offset-4 hover:text-ink-soft"
          >
            Open the full walkthrough
          </a>
          <a
            href={QUICKSTART_GUIDE_URL}
            target="_blank"
            rel="noopener noreferrer"
            tabIndex={active ? undefined : -1}
            className="font-medium text-foreground underline underline-offset-4 hover:text-ink-soft"
          >
            Read the quickstart guide
          </a>
        </div>
      )}

      {step.note === "shortcut" && (
        <p className="flex items-center gap-2 text-sm text-ink-soft">
          Press
          <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded-xs border border-input bg-card px-1.5 font-mono text-xs text-foreground">
            ⌘K
          </kbd>
          to search from any page
        </p>
      )}
    </div>
  );
}

export function WelcomeModal({ open, onOpenChange, onComplete, finishHref }: WelcomeModalProps) {
  const router = useRouter();
  const [currentStep, setCurrentStep] = useState(0);

  // Replaying the tour starts from step one, not wherever it was closed.
  const handleOpenChange = (next: boolean) => {
    if (!next) setCurrentStep(0);
    onOpenChange(next);
  };

  const handleComplete = () => {
    onComplete?.();
    handleOpenChange(false);
  };

  const handleNext = () => {
    if (currentStep < lastStep) {
      setCurrentStep(currentStep + 1);
    } else {
      handleComplete();
      if (finishHref) router.push(finishHref);
    }
  };

  const handlePrevious = () => {
    if (currentStep > 0) {
      setCurrentStep(currentStep - 1);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowRight" && currentStep < lastStep) {
      event.preventDefault();
      setCurrentStep(currentStep + 1);
    } else if (event.key === "ArrowLeft" && currentStep > 0) {
      event.preventDefault();
      setCurrentStep(currentStep - 1);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="gap-8 p-8 sm:max-w-xl" onKeyDown={handleKeyDown}>
        {/* Every step is laid out in the same grid cell, so the body is always as
            tall as the longest step and the footer never moves between steps. */}
        <div className="grid">
          {onboardingSteps.map((step, index) => (
            <StepBody key={step.title} step={step} active={index === currentStep} isLast={index === lastStep} />
          ))}
        </div>

        <div className="flex flex-col gap-6">
          <div className="flex items-center gap-3">
            <div className="flex flex-1 gap-1" role="group" aria-label="Tour steps">
              {onboardingSteps.map((step, index) => (
                <button
                  key={step.title}
                  type="button"
                  onClick={() => setCurrentStep(index)}
                  aria-label={`Go to step ${index + 1}: ${step.title}`}
                  aria-current={index === currentStep ? "step" : undefined}
                  className="group flex h-6 flex-1 items-center"
                >
                  <span
                    className={cn(
                      "h-1 w-full rounded-full transition-colors duration-200",
                      index <= currentStep ? "bg-primary" : "bg-muted group-hover:bg-rule-strong",
                    )}
                  />
                </button>
              ))}
            </div>
            <span className="shrink-0 text-xs tabular-nums text-ink-muted">
              Step {currentStep + 1} of {onboardingSteps.length}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Button type="button" variant="ghost" onClick={handleComplete} className="-ml-3 text-ink-soft">
              Skip tour
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={handlePrevious}
              disabled={currentStep === 0}
              className="ml-auto"
            >
              <ChevronLeft aria-hidden />
              Previous
            </Button>
            <Button type="button" onClick={handleNext} className="min-w-28">
              {currentStep < lastStep ? (
                <>
                  Next
                  <ChevronRight aria-hidden />
                </>
              ) : (
                "Start"
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
