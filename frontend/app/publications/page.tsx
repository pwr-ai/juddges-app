import type { Metadata } from "next";
import { PublicationList } from "@/components/publications/verified-publications";
import {
  partnerPublications,
  publications as projectPublications,
} from "@/lib/project-content";
import { Eyebrow, Headline, PaperBackground } from "@/components/editorial";

const DESCRIPTION =
  "Research publications from the JuDDGES project for court judgment analysis and extraction.";

export const metadata: Metadata = {
  title: "Publications",
  description: DESCRIPTION,
  alternates: { canonical: "/publications" },
  openGraph: {
    title: "JuDDGES publications",
    description: DESCRIPTION,
    url: "/publications",
    type: "website",
  },
};

/**
 * Static list of verified project and partner publications. The content lives
 * in `lib/project-content.ts`, shared with the landing page (#762); there is
 * no database-backed catalog any more.
 */
export default function PublicationsPage() {
  return (
    <PaperBackground className="min-h-screen">
      <div className="container mx-auto max-w-[1200px] px-6 py-10 md:px-8 lg:px-12">
        <header className="mb-10">
          <Eyebrow as="p" tone="oxblood" className="mb-3">
            Research archive
          </Eyebrow>
          <Headline as="h1" size="md" className="mb-4">
            Publications
          </Headline>
          <p className="max-w-3xl text-lg leading-relaxed text-[color:var(--ink-soft)]">
            {DESCRIPTION}
          </p>
        </header>

        <section aria-labelledby="project-publications-heading">
          <Headline id="project-publications-heading" as="h2" size="sm" className="mb-2">
            Project publications
          </Headline>
          <PublicationList publications={projectPublications} />

          <Headline
            id="partner-publications-heading"
            as="h2"
            size="sm"
            className="mb-2 mt-14"
          >
            Partner publications
          </Headline>
          <PublicationList publications={partnerPublications} />
        </section>

        <div className="mt-12 border-t border-[color:var(--rule)] pt-6 text-center text-sm text-[color:var(--ink-soft)]">
          <p>
            For citations, please refer to the publication venue or contact the authors directly.
          </p>
        </div>
      </div>
    </PaperBackground>
  );
}
