import type { Metadata } from "next";
import { ContentPage, LinkRow, PageHeader } from "@/components/landing/content-page";

export const metadata: Metadata = {
  title: "Legal",
  description: "Terms, privacy, cookies, accessibility and the legal disclaimer for JuDDGES.",
};

const documents = [
  { href: "/terms", title: "Terms of service", detail: "The terms for using the platform" },
  { href: "/privacy", title: "Privacy policy", detail: "What data we collect and how we use it" },
  { href: "/cookies", title: "Cookie policy", detail: "Cookies and similar technologies" },
  { href: "/legal/disclaimer", title: "Legal disclaimer", detail: "AI-generated content and professional responsibility" },
  { href: "/accessibility", title: "Accessibility statement", detail: "Standards, known limitations and feedback" },
];

export default function LegalPage() {
  return (
    <ContentPage>
      <PageHeader
        eyebrow="Legal"
        title="Legal documents"
        description="The terms and policies that apply to JuDDGES, a research platform of Wrocław University of Science and Technology."
      />
      <ul className="flex max-w-3xl flex-col divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
        {documents.map((doc) => (
          <li key={doc.href}>
            <LinkRow href={doc.href} title={doc.title} detail={doc.detail} />
          </li>
        ))}
      </ul>
    </ContentPage>
  );
}
