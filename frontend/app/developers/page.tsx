import type { Metadata } from "next";
import Link from "next/link";
import {
  EditorialButton,
  EditorialCard,
  Eyebrow,
  Headline,
  Masthead,
  Rule,
  Section,
} from "@/components/editorial";
import { PageContainer } from "@/lib/styles/components";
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
    <PageContainer width="standard" className="py-8">
      {/* Hero */}
      <header className="mb-16 flex flex-col gap-6">
        <Masthead badge="Developers" meta="Model Context Protocol" />
        <Headline as="h1" size="lg" className="max-w-4xl">
          Polish and UK case law, <em>inside your AI tools</em>
        </Headline>
        <p className="max-w-3xl text-[17px] leading-[1.65] text-pwr-black">
          The JuDDGES MCP server gives Claude, Cursor, ElevenLabs agents and
          any other MCP client read-only access to court judgments from Poland
          and England &amp; Wales: search by meaning or keyword, read the full
          text, and cite it back with the court, case number and source.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <EditorialButton href={MCP_KEYS_HREF} arrow>
            Get an MCP key
          </EditorialButton>
          <EditorialButton href={TOOLS_REFERENCE_URL} variant="secondary" external>
            Read the tools reference
          </EditorialButton>
        </div>
        <dl className="mt-2 grid max-w-3xl grid-cols-1 gap-px border border-pwr-line bg-pwr-line sm:grid-cols-3">
          {[
            ["Endpoint", "Streamable HTTP"],
            ["Auth", "Bearer MCP key"],
            ["Access", `Read-only, ${TOOLS.length} tools`],
          ].map(([term, value]) => (
            <div key={term} className="bg-pwr-paper px-4 py-3">
              <dt className="font-mono text-[11px] uppercase tracking-[0.18em] text-pwr-grey">
                {term}
              </dt>
              <dd className="mt-1 text-[15px] text-pwr-black">{value}</dd>
            </div>
          ))}
        </dl>
      </header>

      <Section
        numeral="01"
        eyebrow="Why JuDDGES"
        title={<>Case law your agent <em>can cite</em></>}
      >
        <div className="grid grid-cols-1 gap-px bg-pwr-line md:grid-cols-2">
          {VALUE_PROPS.map((prop, index) => (
            <div key={prop.title} className="bg-pwr-paper">
              <EditorialCard flat={index !== 0} featured={index === 0} title={prop.title} className="h-full">
                <p className="text-[15px] leading-[1.65] text-pwr-black">{prop.body}</p>
              </EditorialCard>
            </div>
          ))}
        </div>
      </Section>

      <Section
        numeral="02"
        eyebrow="Tools"
        title="Six read-only tools"
        description={
          <>
            Search, then read. Argument types, return shapes and error messages
            are in the{" "}
            <a
              href={TOOLS_REFERENCE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-pwr-red underline underline-offset-2 hover:text-pwr-red-deep"
            >
              MCP tools reference
            </a>
            .
          </>
        }
      >
        <ul className="flex flex-col border-t border-pwr-black">
          {TOOLS.map((tool) => (
            <li
              key={tool.name}
              className="grid grid-cols-1 gap-2 border-b border-pwr-line py-4 md:grid-cols-12 md:gap-6"
            >
              <h3 className="font-mono text-[15px] text-pwr-red md:col-span-4">{tool.name}</h3>
              <p className="text-[15px] leading-[1.65] text-pwr-black md:col-span-8">
                {tool.summary}
              </p>
            </li>
          ))}
        </ul>
      </Section>

      <Section
        numeral="03"
        eyebrow="Quickstart"
        title="Connect your client"
        description={
          <>
            Every client needs the same two things: the endpoint{" "}
            <code className="font-mono text-[15px]">{MCP_ENDPOINT}</code> and
            your MCP key as a Bearer token in the <code className="font-mono text-[15px]">Authorization</code>{" "}
            header. Treat the key like a password: keep it out of committed
            files, chat logs and screenshots.
          </>
        }
      >
        <div className="flex flex-col gap-10">
          {QUICKSTARTS.map((qs) => (
            <article key={qs.id} id={qs.id} aria-labelledby={`${qs.id}-title`} className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-8">
              <div className="flex flex-col gap-2 lg:col-span-4">
                <h3 id={`${qs.id}-title`} className="font-display text-2xl leading-tight text-pwr-black">
                  {qs.client}
                </h3>
                <p className="text-[15px] leading-[1.6] text-pwr-black">{qs.where}</p>
                {qs.notes.map((note) => (
                  <p key={note} className="text-sm leading-[1.6] text-pwr-grey">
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
              <h3 id="other-clients-title" className="font-display text-2xl leading-tight text-pwr-black">
                Any other MCP client
              </h3>
              <p className="text-[15px] leading-[1.6] text-pwr-black">
                Field names differ between clients. Point it at the URL and send the header; the{" "}
                <a
                  href={SETUP_GUIDE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-pwr-red underline underline-offset-2 hover:text-pwr-red-deep"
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
      </Section>

      <Section
        numeral="04"
        eyebrow="Access"
        title="Get a key"
        description="Keys belong to your account and search the corpus as you. Generate one in under a minute."
      >
        <EditorialCard featured>
          <ol className="flex flex-col gap-3 text-[15px] leading-[1.6] text-pwr-black">
            <li>
              <span className="font-mono text-pwr-red">1.</span> Sign in, or create a free account.
            </li>
            <li>
              <span className="font-mono text-pwr-red">2.</span> Open <strong>Settings</strong>, then the{" "}
              <strong>MCP access</strong> section, and click <strong>Generate key</strong>.
            </li>
            <li>
              <span className="font-mono text-pwr-red">3.</span> Copy the key straight away. It is shown once: only a
              hash is stored, and nobody can recover it later.
            </li>
          </ol>
          <Rule weight="hairline" className="my-5" />
          <div className="flex flex-wrap items-center gap-4">
            <EditorialButton href={MCP_KEYS_HREF} arrow>
              Sign in to get your key
            </EditorialButton>
            <p className="text-sm text-pwr-grey">
              No account yet?{" "}
              <Link href="/auth/sign-up" className="text-pwr-red underline underline-offset-2 hover:text-pwr-red-deep">
                Sign up
              </Link>
              .
            </p>
          </div>
        </EditorialCard>
      </Section>

      <Section
        numeral="05"
        eyebrow="Plans"
        title="Plans and pricing"
        description="Plan details are being finalised. Pro and Enterprise are arranged directly with the team and invoiced; contact us for pricing."
      >
        <div className="grid grid-cols-1 gap-px bg-pwr-line lg:grid-cols-3">
          {PLANS.map((plan, index) => (
            <div key={plan.name} className="bg-pwr-paper">
              <EditorialCard
                flat={index !== 0}
                featured={index === 0}
                eyebrow={plan.audience}
                title={plan.name}
                className="h-full"
              >
                <p className="mb-4 font-mono text-[11px] uppercase tracking-[0.18em] text-pwr-red">
                  {plan.availability}
                </p>
                <ul className="mb-6 flex flex-col gap-2 text-[15px] leading-[1.6] text-pwr-black">
                  {plan.features.map((feature) => (
                    <li key={feature} className="flex gap-2">
                      <span aria-hidden className="mt-2 inline-block size-1.5 shrink-0 bg-pwr-red" />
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
              </EditorialCard>
            </div>
          ))}
        </div>
      </Section>

      <Section numeral="06" eyebrow="FAQ" title="Frequently asked questions">
        <div className="flex flex-col border-t border-pwr-black">
          {FAQ.map((entry) => (
            <div key={entry.question} className="grid grid-cols-1 gap-2 border-b border-pwr-line py-5 md:grid-cols-12 md:gap-6">
              <h3 className="font-display text-xl leading-snug text-pwr-black md:col-span-5">
                {entry.question}
              </h3>
              <p className="text-[15px] leading-[1.65] text-pwr-black md:col-span-7">{entry.answer}</p>
            </div>
          ))}
        </div>
      </Section>

      <section aria-label="Contact" className="flex flex-col items-start gap-4 border-t border-pwr-black pt-8">
        <Eyebrow tone="oxblood">Questions about an integration?</Eyebrow>
        <p className="max-w-2xl text-[17px] leading-[1.65] text-pwr-black">
          Tell us what you are building and which jurisdictions matter to you.
        </p>
        <EditorialButton href={CONTACT_HREF} variant="secondary" arrow>
          Contact the team
        </EditorialButton>
      </section>
    </PageContainer>
  );
}
