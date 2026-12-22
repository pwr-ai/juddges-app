import type { Metadata } from "next";
import Link from "next/link";
import { EditorialButton } from "@/components/editorial";
import {
  ContentPage,
  ContentSection,
  PageHeader,
  cardClass,
  textLinkClass,
} from "@/components/landing/content-page";
import {
  CONTACT_HREF,
  FAQ,
  GENERIC_CONNECTION,
  MCP_ENDPOINT,
  MCP_KEYS_HREF,
  PLANS,
  QUICKSTARTS,
  SETUP_GUIDE_URL,
  TOOLS,
  TOOLS_REFERENCE_URL,
  VALUE_PROPS,
} from "@/lib/developers/content";
import { CodeSnippet } from "./_components/CodeSnippet";

const DESCRIPTION =
  "Connect Claude, Cursor, ElevenLabs or any MCP client to Polish and UK case law. Read-only semantic and keyword search with checkable citations, authenticated by a personal MCP key.";

export const metadata: Metadata = {
  title: "Developers: MCP server for Polish and UK case law",
  description: DESCRIPTION,
  alternates: { canonical: "/developers" },
  openGraph: {
    title: "JuDDGES MCP server for developers",
    description: DESCRIPTION,
    url: "/developers",
    type: "website",
  },
};

/**
 * Public developer landing page for the JuDDGES MCP server (wave 3, MCP
 * product). Static and server-rendered so crawlers see the full copy; the
 * only client island is the copy button on each snippet. Content lives in
 * `lib/developers/content.ts`, which is checked against the tools reference.
 */
export default function DevelopersPage(): React.JSX.Element {
  return (
    <ContentPage width="wide" className="gap-12">
      <PageHeader
        eyebrow="Developers · Model Context Protocol"
        title="Polish and UK case law, inside your AI tools"
        description="The JuDDGES MCP server gives Claude, Cursor, ElevenLabs agents and any other MCP client read-only access to court judgments from Poland and England & Wales: search by meaning or keyword, read the full text, and cite it back with the court, case number and source."
        actions={
          <>
            <EditorialButton href={MCP_KEYS_HREF} arrow>
              Get an MCP key
            </EditorialButton>
            <EditorialButton href={TOOLS_REFERENCE_URL} variant="secondary" external>
              Read the tools reference
            </EditorialButton>
          </>
        }
      />

      <dl className={`${cardClass} grid max-w-3xl grid-cols-1 divide-y divide-border sm:grid-cols-3 sm:divide-x sm:divide-y-0`}>
        {[
          ["Endpoint", "Streamable HTTP"],
          ["Auth", "Bearer MCP key"],
          ["Access", `Read-only, ${TOOLS.length} tools`],
        ].map(([term, value]) => (
          <div key={term} className="px-4 py-3">
            <dt className="text-[13px] font-medium text-ink-soft">{term}</dt>
            <dd className="mt-1 text-[15px] text-foreground">{value}</dd>
          </div>
        ))}
      </dl>

      <ContentSection id="why" title="Case law your agent can cite">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {VALUE_PROPS.map((prop) => (
            <div key={prop.title} className={`${cardClass} p-5`}>
              <h3 className="text-[15px] font-medium text-foreground">{prop.title}</h3>
              <p className="mt-2 text-[15px] leading-6 text-ink-soft">{prop.body}</p>
            </div>
          ))}
        </div>
      </ContentSection>

      <ContentSection
        id="tools"
        title="Six read-only tools"
        description={
          <>
            Search, then read. Argument types, return shapes and error messages
            are in the{" "}
            <a
              href={TOOLS_REFERENCE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={textLinkClass}
            >
              MCP tools reference
            </a>
            .
          </>
        }
      >
        <ul className={`${cardClass} divide-y divide-border`}>
          {TOOLS.map((tool) => (
            <li
              key={tool.name}
              className="grid grid-cols-1 gap-2 px-4 py-3 md:grid-cols-12 md:gap-6"
            >
              <h3 className="font-mono text-sm text-foreground md:col-span-4">{tool.name}</h3>
              <p className="text-[15px] leading-6 text-ink-soft md:col-span-8">
                {tool.summary}
              </p>
            </li>
          ))}
        </ul>
      </ContentSection>

      <ContentSection
        id="quickstart"
        title="Connect your client"
        description={
          <>
            Every client needs the same two things: the endpoint{" "}
            <code className="font-mono text-[13px]">{MCP_ENDPOINT}</code> and
            your MCP key as a Bearer token in the <code className="font-mono text-[13px]">Authorization</code>{" "}
            header. Treat the key like a password: keep it out of committed
            files, chat logs and screenshots.
          </>
        }
      >
        <div className="flex flex-col gap-8">
          {QUICKSTARTS.map((qs) => (
            <article key={qs.id} id={qs.id} aria-labelledby={`${qs.id}-title`} className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-8">
              <div className="flex flex-col gap-2 lg:col-span-4">
                <h3 id={`${qs.id}-title`} className="text-[15px] font-medium text-foreground">
                  {qs.client}
                </h3>
                <p className="text-[15px] leading-6 text-ink-soft">{qs.where}</p>
                {qs.notes.map((note) => (
                  <p key={note} className="text-sm leading-6 text-ink-muted">
                    {note}
                  </p>
                ))}
              </div>
              <CodeSnippet
                code={qs.code}
                label={`${qs.client} configuration`}
                language={qs.language}
                className="lg:col-span-8"
              />
            </article>
          ))}
          <article aria-labelledby="other-clients-title" className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-8">
            <div className="flex flex-col gap-2 lg:col-span-4">
              <h3 id="other-clients-title" className="text-[15px] font-medium text-foreground">
                Any other MCP client
              </h3>
              <p className="text-[15px] leading-6 text-ink-soft">
                Field names differ between clients. Point it at the URL and send the header; the{" "}
                <a
                  href={SETUP_GUIDE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={textLinkClass}
                >
                  setup guide
                </a>{" "}
                has the details.
              </p>
            </div>
            <CodeSnippet
              code={GENERIC_CONNECTION}
              label="generic connection settings"
              language="text"
              className="lg:col-span-8"
            />
          </article>
        </div>
      </ContentSection>

      <ContentSection
        id="access"
        title="Get a key"
        description="Keys belong to your account and search the corpus as you. Generate one in under a minute."
      >
        <div className={`${cardClass} flex flex-col gap-5 p-5`}>
          <ol className="flex flex-col gap-3 text-[15px] leading-6 text-foreground">
            <li>
              <span className="font-mono text-ink-muted">1.</span> Sign in, or create a free account.
            </li>
            <li>
              <span className="font-mono text-ink-muted">2.</span> Open <strong className="font-medium">Settings</strong>, then the{" "}
              <strong className="font-medium">MCP access</strong> section, and click <strong className="font-medium">Generate key</strong>.
            </li>
            <li>
              <span className="font-mono text-ink-muted">3.</span> Copy the key straight away. It is shown once: only a
              hash is stored, and nobody can recover it later.
            </li>
          </ol>
          <div className="flex flex-wrap items-center gap-4 border-t border-border pt-5">
            <EditorialButton href={MCP_KEYS_HREF} arrow>
              Sign in to get your key
            </EditorialButton>
            <p className="text-sm text-ink-soft">
              No account yet?{" "}
              <Link href="/auth/sign-up" className={textLinkClass}>
                Sign up
              </Link>
              .
            </p>
          </div>
        </div>
      </ContentSection>

      <ContentSection
        id="plans"
        title="Plans and pricing"
        description="Plan details are being finalised. Pro and Enterprise are arranged directly with the team and invoiced; contact us for pricing."
      >
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {PLANS.map((plan, index) => (
            <div key={plan.name} className={`${cardClass} flex flex-col p-5`}>
              <p className="text-[13px] font-medium text-ink-soft">{plan.audience}</p>
              <h3 className="mt-1 text-[15px] font-medium text-foreground">{plan.name}</h3>
              <p className="mb-4 mt-1 text-sm text-ink-muted">{plan.availability}</p>
              <ul className="mb-6 flex flex-col gap-2 text-[15px] leading-6 text-ink-soft">
                {plan.features.map((feature) => (
                  <li key={feature} className="flex gap-2">
                    <span aria-hidden className="mt-2.5 inline-block size-1 shrink-0 rounded-full bg-ink-muted" />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-auto">
                <EditorialButton
                  href={plan.cta.href}
                  variant={index === 0 ? "primary" : "secondary"}
                  size="sm"
                  arrow
                >
                  {plan.cta.href === CONTACT_HREF ? `${plan.cta.label} about ${plan.name}` : plan.cta.label}
                </EditorialButton>
              </div>
            </div>
          ))}
        </div>
      </ContentSection>

      <ContentSection id="faq" title="Frequently asked questions">
        <div className={`${cardClass} divide-y divide-border`}>
          {FAQ.map((entry) => (
            <div key={entry.question} className="grid grid-cols-1 gap-2 px-4 py-4 md:grid-cols-12 md:gap-6">
              <h3 className="text-[15px] font-medium text-foreground md:col-span-5">
                {entry.question}
              </h3>
              <p className="text-[15px] leading-6 text-ink-soft md:col-span-7">{entry.answer}</p>
            </div>
          ))}
        </div>
      </ContentSection>

      <section aria-label="Contact" className="flex flex-col items-start gap-3 border-t border-border pt-8">
        <p className="text-[15px] font-medium text-foreground">Questions about an integration?</p>
        <p className="max-w-2xl text-[15px] leading-6 text-ink-soft">
          Tell us what you are building and which jurisdictions matter to you.
        </p>
        <EditorialButton href={CONTACT_HREF} variant="secondary" arrow>
          Contact the team
        </EditorialButton>
      </section>
    </ContentPage>
  );
}
