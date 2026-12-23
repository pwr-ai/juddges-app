import React from "react";
import {
  ContentPage,
  ContentSection,
  DocumentLayout,
  PageHeader,
  Prose,
} from "@/components/landing/content-page";

const toc = [
  { id: "what-are-cookies", label: "What are cookies" },
  { id: "how-we-use-cookies", label: "How we use cookies" },
  { id: "your-choices", label: "Your cookie choices" },
  { id: "third-party-services", label: "Third-party services" },
  { id: "updates", label: "Updates to this policy" },
  { id: "contact", label: "Contact" },
];

const cookieTypes = [
  {
    title: "Essential cookies",
    text: "Needed for the site to work, so they cannot be switched off. They are usually set in response to something you do, such as setting privacy preferences, signing in or filling in forms.",
  },
  {
    title: "Performance cookies",
    text: "Count visits and traffic sources so we can measure and improve the site, for example which pages are used most and how visitors move between them.",
  },
  {
    title: "Functional cookies",
    text: "Enable extra functionality and personalisation. They may be set by us or by third-party providers whose services we use on our pages.",
  },
];

export default function CookiePolicyPage() {
  return (
    <ContentPage>
      <PageHeader
        eyebrow="Legal"
        title="Cookie policy"
        description="How JuDDGES uses cookies and similar technologies, why, and how you can control them."
      />
      <DocumentLayout toc={toc}>
        <ContentSection id="what-are-cookies" title="What are cookies">
          <Prose>
            <p>
              Cookies are small data files placed on your computer or mobile
              device when you visit a website. Website owners use them to make
              their sites work, to make them work more efficiently and to get
              reporting information.
            </p>
          </Prose>
        </ContentSection>

        <ContentSection id="how-we-use-cookies" title="How we use cookies">
          <ul className="flex flex-col divide-y divide-border rounded-lg border border-border bg-card">
            {cookieTypes.map((type) => (
              <li key={type.title} className="flex flex-col gap-1 p-5">
                <h3 className="text-[15px] font-medium text-foreground">{type.title}</h3>
                <p className="text-sm leading-6 text-ink-soft">{type.text}</p>
              </li>
            ))}
          </ul>
        </ContentSection>

        <ContentSection id="your-choices" title="Your cookie choices">
          <Prose>
            <p>
              You can decide whether to accept or reject cookies, using the
              opt-out links in the cookie banner or your browser settings.
            </p>
            <p>
              Most browsers let you control cookies in their settings. If you
              block all cookies, including essential ones, parts of the site may
              stop working.
            </p>
          </Prose>
        </ContentSection>

        <ContentSection id="third-party-services" title="Third-party services">
          <Prose>
            <p>These third-party services may set cookies:</p>
            <ul>
              <li><strong>Supabase:</strong> authentication and user management</li>
              <li><strong>Analytics:</strong> how visitors use the website</li>
            </ul>
            <p>Each service has its own cookie policy, which we recommend reading.</p>
          </Prose>
        </ContentSection>

        <ContentSection id="updates" title="Updates to this policy">
          <Prose>
            <p>
              We may update this cookie policy to reflect changes in the cookies
              we use, or for operational, legal or regulatory reasons. Check this
              page from time to time to stay informed.
            </p>
          </Prose>
        </ContentSection>

        <ContentSection id="contact" title="Contact">
          <div className="flex flex-col gap-1.5 rounded-lg border border-border bg-card p-5 text-sm text-ink-soft">
            <p>Questions about cookies or similar technologies:</p>
            <p>
              <span className="font-medium text-foreground">Email</span>{" "}
              <a
                href="mailto:privacy@juddges.augustyniak.ai"
                className="text-primary underline underline-offset-4 hover:text-foreground"
              >
                privacy@juddges.augustyniak.ai
              </a>
            </p>
            <p>
              <span className="font-medium text-foreground">Institution</span>{" "}
              Wrocław University of Science and Technology
            </p>
          </div>
        </ContentSection>
      </DocumentLayout>
    </ContentPage>
  );
}
