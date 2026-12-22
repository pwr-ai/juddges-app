import { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  ContentPage,
  DocumentLayout,
  PageHeader,
  proseClass,
} from "@/components/landing/content-page";

const toc = [
  { id: "no-legal-or-tax-advice", label: "No legal or tax advice" },
  { id: "professional-responsibility-and-liability", label: "Professional responsibility and liability" },
  { id: "no-attorney-client-relationship-or-privilege", label: "No attorney-client relationship or privilege" },
  { id: "ai-system-limitations-and-risks", label: "AI system limitations and risks" },
  { id: "data-usage-and-privacy", label: "Data usage and privacy" },
  { id: "jurisdiction-specific-notices", label: "Jurisdiction-specific notices" },
  { id: "limitation-of-liability", label: "Limitation of liability" },
  { id: "questions-or-concerns", label: "Questions or concerns" },
];


export const metadata: Metadata = {
 title: "Legal Disclaimer",
 description:
"Important legal disclaimers and limitations regarding the use of JuDDGES platform.",
};

export default function DisclaimerPage() {
 const lastUpdated ="October 12, 2025";

 return (
 <ContentPage>
      <PageHeader
        eyebrow="Legal"
        title="Legal disclaimer"
        description="What AI-generated content on JuDDGES is, what it is not, and your professional responsibilities."
        meta={<>Last updated <span className="tabular-nums">{lastUpdated}</span></>}
      />
      <DocumentLayout toc={toc}>
        <aside className="flex flex-col gap-1 rounded-lg border border-border bg-card p-5">
          <h2 className="text-[15px] font-medium text-foreground">Professional notice</h2>
          <p className="text-sm leading-6 text-ink-soft">
            This platform uses artificial intelligence to assist with legal research. Qualified
            professionals must verify all AI-generated content before relying on it. This tool does
            not provide legal or tax advice.
          </p>
        </aside>

 <section id="no-legal-or-tax-advice" aria-labelledby="no-legal-or-tax-advice-heading" className="flex scroll-mt-20 flex-col gap-4">
<h2 id="no-legal-or-tax-advice-heading" className="text-lg font-medium leading-7 text-foreground">No legal or tax advice</h2>
<div className={proseClass}>
 <p>
 The JuDDGES platform provides <strong>information and research tools only</strong>.
 Nothing provided by this platform constitutes legal advice, tax advice, or professional
 counsel of any kind.
 </p>
 <p>
 You should not rely on AI-generated content as a substitute for professional advice from
 a qualified attorney, tax professional, or other licensed professional. The AI system:
 </p>
 <ul>
 <li>Cannot understand the full context of your specific situation</li>
 <li>May produce outdated, incomplete, or incorrect information</li>
 <li>Does not take into account jurisdiction-specific rules or recent changes</li>
 <li>Cannot replace human professional judgment and expertise</li>
 </ul>
 </div>
</section>

 <section id="professional-responsibility-and-liability" aria-labelledby="professional-responsibility-and-liability-heading" className="flex scroll-mt-20 flex-col gap-4">
<h2 id="professional-responsibility-and-liability-heading" className="text-lg font-medium leading-7 text-foreground">Professional responsibility and liability</h2>
<div className={proseClass}>
 <p>
 <strong>You are solely responsible</strong> for verifying all AI-generated content
 before using it in any professional, legal, or tax-related context. This includes:
 </p>
 <ul>
 <li>Independently verifying all citations, case law, and statutory references</li>
 <li>Checking for recent updates, amendments, or changes in law</li>
 <li>Ensuring compliance with applicable professional conduct rules</li>
 <li>Maintaining appropriate professional liability insurance</li>
 <li>Exercising independent professional judgment in all matters</li>
 </ul>
 <div className="rounded-md bg-muted px-4 py-3">
 <p className="font-medium text-foreground">For legal professionals</p>
 <p className="text-sm">
 Use of this tool does not diminish your professional responsibilities under
 applicable rules of professional conduct. You remain fully responsible for the
 competence, diligence, and quality of your work product.
 </p>
 </div>
 </div>
</section>

 <section id="no-attorney-client-relationship-or-privilege" aria-labelledby="no-attorney-client-relationship-or-privilege-heading" className="flex scroll-mt-20 flex-col gap-4">
<h2 id="no-attorney-client-relationship-or-privilege-heading" className="text-lg font-medium leading-7 text-foreground">No attorney-client relationship or privilege</h2>
<div className={proseClass}>
 <p>
 Use of this platform <strong>does not create</strong> an attorney-client relationship
 between you and the platform operators, developers, or any associated parties.
 </p>
 <p className="text-destructive font-medium">
 Attorney-client privilege does not apply to information shared on this platform.
 </p>
 <p>Do not submit:</p>
 <ul>
 <li>Confidential client information without proper authorization</li>
 <li>Attorney work product or privileged communications</li>
 <li>Sensitive personal or financial information</li>
 <li>Trade secrets or proprietary business information</li>
 </ul>
 <p>
 Ensure compliance with your jurisdiction&apos;s confidentiality and data protection
 requirements before uploading any documents or information.
 </p>
 </div>
</section>

 <section id="ai-system-limitations-and-risks" aria-labelledby="ai-system-limitations-and-risks-heading" className="flex scroll-mt-20 flex-col gap-4">
<h2 id="ai-system-limitations-and-risks-heading" className="text-lg font-medium leading-7 text-foreground">AI system limitations and risks</h2>
<div className={proseClass}>
 <p>Artificial intelligence systems have inherent limitations. Our AI may:</p>
 <ul>
 <li>
 <strong>Generate hallucinations:</strong> Create plausible-sounding but entirely
 false information, citations, or case law
 </li>
 <li>
 <strong>Misinterpret context:</strong> Fail to understand nuances or specific
 circumstances of your query
 </li>
 <li>
 <strong>Provide outdated information:</strong> Reference laws, regulations, or cases
 that have been modified or overturned
 </li>
 <li>
 <strong>Miss jurisdiction-specific rules:</strong> Fail to account for local laws,
 regulations, or court rules
 </li>
 <li>
 <strong>Exhibit bias:</strong> Reflect biases present in training data
 </li>
 </ul>
 <div className="rounded-md border border-destructive/30 px-4 py-3">
 <p className="font-medium text-destructive">Verify against primary sources</p>
 <p className="text-sm">
 Always verify AI outputs against primary sources. Never rely solely on AI-generated
 content for legal or tax decisions.
 </p>
 </div>
 </div>
</section>

 <section id="data-usage-and-privacy" aria-labelledby="data-usage-and-privacy-heading" className="flex scroll-mt-20 flex-col gap-4">
<h2 id="data-usage-and-privacy-heading" className="text-lg font-medium leading-7 text-foreground">Data usage and privacy</h2>
<div className={proseClass}>
 <p>
 Information you submit to this platform may be processed, stored, and used to improve
 our services. Please review our{" "}
 <Link href="/privacy">
 Privacy Policy
 </Link>{" "}
 for details on data handling.
 </p>
 <p>
 <strong>Important:</strong> Do not upload confidential, privileged, or sensitive
 information unless you have obtained appropriate consent and ensured compliance with
 applicable data protection laws (GDPR, CCPA, etc.).
 </p>
 </div>
</section>

 <section id="jurisdiction-specific-notices" aria-labelledby="jurisdiction-specific-notices-heading" className="flex scroll-mt-20 flex-col gap-4">
<h2 id="jurisdiction-specific-notices-heading" className="text-lg font-medium leading-7 text-foreground">Jurisdiction-specific notices</h2>
<div className={proseClass}>
 <p>
 Legal and tax requirements vary significantly by jurisdiction. This platform may
 reference laws from multiple jurisdictions, but:
 </p>
 <ul>
 <li>Information may not be applicable to your specific jurisdiction</li>
 <li>Local rules and regulations always take precedence</li>
 <li>You must verify compliance with local professional conduct rules</li>
 <li>Unauthorized practice of law regulations may apply in your jurisdiction</li>
 </ul>
 <p>
 Consult with a licensed professional in your jurisdiction before taking any action
 based on information from this platform.
 </p>
 </div>
</section>

 <section id="limitation-of-liability" aria-labelledby="limitation-of-liability-heading" className="flex scroll-mt-20 flex-col gap-4">
<h2 id="limitation-of-liability-heading" className="text-lg font-medium leading-7 text-foreground">Limitation of liability</h2>
<div className={proseClass}>
 <p>
 To the fullest extent permitted by law, the operators of this platform disclaim all
 liability for:
 </p>
 <ul>
 <li>Errors, omissions, or inaccuracies in AI-generated content</li>
 <li>Reliance on information provided by the platform</li>
 <li>Professional misconduct or malpractice claims arising from platform use</li>
 <li>Losses or damages resulting from use of the platform</li>
 </ul>
 <p>
 <strong>You use this platform at your own risk.</strong> We strongly recommend
 maintaining appropriate professional liability insurance.
 </p>
 </div>
</section>

 <section id="questions-or-concerns" aria-labelledby="questions-or-concerns-heading" className="flex scroll-mt-20 flex-col gap-4">
<h2 id="questions-or-concerns-heading" className="text-lg font-medium leading-7 text-foreground">Questions or concerns</h2>
<div className={proseClass}>
 <p>
 If you have questions about this disclaimer or the appropriate use of our platform,
 please contact us or consult with a qualified professional.
 </p>
 </div>
 <div className="flex flex-wrap gap-2">
 <Button asChild variant="default">
 <Link href="/contact">Contact us</Link>
 </Button>
 <Button asChild variant="outline">
 <Link href="/terms">Terms of service</Link>
 </Button>
 </div>
</section>
        <p className="border-t border-border pt-6 text-sm text-ink-muted">
          By using the JuDDGES platform, you confirm that you have read, understood and agree to be
          bound by this disclaimer.
        </p>
      </DocumentLayout>
    </ContentPage>
  );
}
