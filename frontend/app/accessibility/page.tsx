import React from "react";
import {
  ContentPage,
  ContentSection,
  DocumentLayout,
  PageHeader,
  Prose,
} from "@/components/landing/content-page";

const toc = [
  { id: "commitment", label: "Our commitment" },
  { id: "features", label: "Accessibility features" },
  { id: "standards", label: "Standards" },
  { id: "limitations", label: "Known limitations" },
  { id: "assistive-technologies", label: "Assistive technologies" },
  { id: "feedback", label: "Feedback and contact" },
  { id: "assessment", label: "Assessment and testing" },
  { id: "improvement", label: "Continuous improvement" },
];

const features = [
  {
    title: "Keyboard navigation",
    text: "Every interactive element can be reached with the keyboard. Tab moves forward, Shift+Tab moves back, and Enter or Space activates.",
  },
  {
    title: "Screen readers",
    text: "The site is built to work with JAWS, NVDA and VoiceOver, using semantic HTML and ARIA labels so content is announced correctly.",
  },
  {
    title: "Responsive layout",
    text: "Pages adapt to different screen sizes and devices.",
  },
  {
    title: "Clear structure",
    text: "A consistent heading hierarchy, clear labels and descriptive text help you understand the content and move around the site.",
  },
];

export default function AccessibilityPage() {
  return (
    <ContentPage>
      <PageHeader
        eyebrow="Legal"
        title="Accessibility statement"
        description="Wrocław University of Science and Technology wants JuDDGES to be usable by everyone, including people with disabilities."
      />
      <DocumentLayout toc={toc}>
        <ContentSection id="commitment" title="Our commitment">
          <Prose>
            <p>
              JuDDGES aims to make its services accessible to people with
              disabilities. We keep improving the experience for every user and
              apply the relevant accessibility standards, because accessibility
              work helps all users.
            </p>
          </Prose>
        </ContentSection>

        <ContentSection
          id="features"
          title="Accessibility features"
          description="What the platform does to be easier to use"
        >
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {features.map((f) => (
              <li key={f.title} className="flex flex-col gap-1 rounded-lg border border-border bg-card p-5">
                <h3 className="text-[15px] font-medium text-foreground">{f.title}</h3>
                <p className="text-sm leading-6 text-ink-soft">{f.text}</p>
              </li>
            ))}
          </ul>
        </ContentSection>

        <ContentSection id="standards" title="Standards">
          <Prose>
            <p>
              JuDDGES aims to conform to the Web Content Accessibility Guidelines
              (WCAG) 2.1 at level AA. The guidelines explain how to make web
              content more accessible for people with disabilities and easier to
              use for everyone.
            </p>
            <p>
              We monitor the site against these standards and fix the
              accessibility issues we find.
            </p>
          </Prose>
        </ContentSection>

        <ContentSection id="limitations" title="Known limitations">
          <Prose>
            <ul>
              <li>Some complex charts may not be fully accessible to screen reader users</li>
              <li>PDF documents uploaded by users may not meet accessibility standards</li>
              <li>Some third-party integrations have their own accessibility limitations</li>
            </ul>
            <p>We are working to address these in future updates.</p>
          </Prose>
        </ContentSection>

        <ContentSection id="assistive-technologies" title="Assistive technologies">
          <Prose>
            <p>JuDDGES is designed to work with:</p>
            <ul>
              <li>Screen readers (JAWS, NVDA, VoiceOver)</li>
              <li>Screen magnification software</li>
              <li>Speech recognition software</li>
              <li>Alternative input devices</li>
            </ul>
            <p>We test the platform with these technologies.</p>
          </Prose>
        </ContentSection>

        <ContentSection
          id="feedback"
          title="Feedback and contact"
          description="Tell us about any accessibility barrier you meet, so we can fix it"
        >
          <div className="flex flex-col gap-1.5 rounded-lg border border-border bg-card p-5 text-sm text-ink-soft">
            <p>
              <span className="font-medium text-foreground">Email</span>{" "}
              <a
                href="mailto:accessibility@juddges.augustyniak.ai"
                className="text-primary underline underline-offset-4 hover:text-foreground"
              >
                accessibility@juddges.augustyniak.ai
              </a>
            </p>
            <p>
              <span className="font-medium text-foreground">Response time</span>{" "}
              We aim to reply within 5 business days.
            </p>
            <p>
              <span className="font-medium text-foreground">Institution</span>{" "}
              Wrocław University of Science and Technology
            </p>
          </div>
        </ContentSection>

        <ContentSection id="assessment" title="Assessment and testing">
          <Prose>
            <p>JuDDGES is assessed for accessibility with:</p>
            <ul>
              <li>Automated testing tools</li>
              <li>Manual testing with assistive technologies</li>
              <li>User testing with people with disabilities</li>
              <li>Regular accessibility audits by third-party experts</li>
            </ul>
          </Prose>
        </ContentSection>

        <ContentSection id="improvement" title="Continuous improvement">
          <Prose>
            <p>We review the site regularly and make improvements based on:</p>
            <ul>
              <li>User feedback and reports</li>
              <li>Changes in accessibility standards and practice</li>
              <li>New assistive technology capabilities</li>
              <li>Accessibility audits and testing</li>
            </ul>
          </Prose>
        </ContentSection>
      </DocumentLayout>
    </ContentPage>
  );
}
