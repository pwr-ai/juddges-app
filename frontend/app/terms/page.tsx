import React from "react";
import {
  ContentPage,
  DocumentLayout,
  PageHeader,
  proseClass,
} from "@/components/landing/content-page";

const toc = [
  { id: "acceptance-of-terms", label: "Acceptance of terms" },
  { id: "platform-purpose-and-scope", label: "Platform purpose and scope" },
  { id: "user-eligibility-and-accounts", label: "User eligibility and accounts" },
  { id: "acceptable-use-policy", label: "Acceptable use policy" },
  { id: "intellectual-property", label: "Intellectual property" },
  { id: "disclaimers-and-limitations-of-liability", label: "Disclaimers and limitations of liability" },
  { id: "data-and-privacy", label: "Data and privacy" },
  { id: "modification-and-termination", label: "Modification and termination" },
  { id: "governing-law-and-jurisdiction", label: "Governing law and jurisdiction" },
  { id: "miscellaneous", label: "Miscellaneous" },
  { id: "contact-information", label: "Contact information" },
];

export default function TermsPage(): React.ReactElement {
  return (
    <ContentPage>
      <PageHeader
        eyebrow="Legal"
        title="Terms of service"
        description="The terms for using the JuDDGES research platform."
      />
      <DocumentLayout toc={toc}>
        <p className="text-[15px] leading-7 text-ink-soft">
          These terms of service (&quot;Terms&quot;) govern your access to and use of the JuDDGES platform operated by
          Wrocław University of Science and Technology and collaborators. By accessing or using the platform, you agree to be
          bound by these Terms.
        </p>
        <aside className="flex flex-col gap-1 rounded-lg border border-border bg-card p-5">
          <h2 className="text-[15px] font-medium text-foreground">Not legal advice</h2>
          <p className="text-sm leading-6 text-ink-soft">
            JuDDGES is a research platform that provides AI-assisted legal information for education and research
            only. It does not provide legal advice and is not a substitute for consulting a qualified lawyer.
            Consult a licensed legal professional about your specific legal matter.
          </p>
        </aside>

 <section id="acceptance-of-terms" aria-labelledby="acceptance-of-terms-heading" className="flex scroll-mt-20 flex-col gap-4">
<h2 id="acceptance-of-terms-heading" className="text-lg font-medium leading-7 text-foreground">1. Acceptance of terms</h2>
 <div className={proseClass}>
 <p>
 By creating an account or using the JuDDGES platform, you acknowledge that you have read,
 understood, and agree to be bound by these Terms and our Privacy Policy. If you do not agree
 to these Terms, you must not access or use the platform.
 </p>
 </div>
 </section>
 <section id="platform-purpose-and-scope" aria-labelledby="platform-purpose-and-scope-heading" className="flex scroll-mt-20 flex-col gap-4">
<h2 id="platform-purpose-and-scope-heading" className="text-lg font-medium leading-7 text-foreground">2. Platform purpose and scope</h2>
 <div className={proseClass}>
 <div>
 <h3>2.1 Research platform</h3>
 <p>
 JuDDGES is an academic research platform designed to support legal research and education through
 AI-powered analysis of court judgments and legal documents.
 </p>
 </div>

 <div>
 <h3>2.2 Not legal advice</h3>
 <p>
 The platform provides information and analysis tools but does not provide legal advice, opinions,
 or recommendations. All content is for informational and educational purposes only.
 </p>
 </div>

 <div>
 <h3>2.3 AI-generated content</h3>
 <p>
 AI-generated summaries, analyses, and responses may contain errors, inaccuracies, or outdated
 information. Users must independently verify all information before relying on it.
 </p>
 </div>
 </div>
 </section>
 <section id="user-eligibility-and-accounts" aria-labelledby="user-eligibility-and-accounts-heading" className="flex scroll-mt-20 flex-col gap-4">
<h2 id="user-eligibility-and-accounts-heading" className="text-lg font-medium leading-7 text-foreground">3. User eligibility and accounts</h2>
 <div className={proseClass}>
 <div>
 <h3>3.1 Eligibility</h3>
 <p>
 To use this platform, you must be at least 18 years old and capable of forming a binding contract.
 By using the platform, you represent that you meet these requirements.
 </p>
 </div>

 <div>
 <h3>3.2 Account registration</h3>
 <p>You agree to:</p>
 <ul>
 <li>Provide accurate and complete registration information</li>
 <li>Maintain the security of your account credentials</li>
 <li>Notify us immediately of any unauthorized access</li>
 <li>Be responsible for all activities under your account</li>
 </ul>
 </div>

 <div>
 <h3>3.3 Account termination</h3>
 <p>
 We reserve the right to suspend or terminate accounts that violate these Terms or engage in
 inappropriate conduct.
 </p>
 </div>
 </div>
 </section>
 <section id="acceptable-use-policy" aria-labelledby="acceptable-use-policy-heading" className="flex scroll-mt-20 flex-col gap-4">
<h2 id="acceptable-use-policy-heading" className="text-lg font-medium leading-7 text-foreground">4. Acceptable use policy</h2>
 <div className={proseClass}>
 <p>You agree not to:</p>
 <ul>
 <li>Use the platform for any unlawful purpose or in violation of any regulations</li>
 <li>Attempt to gain unauthorized access to any part of the platform</li>
 <li>Interfere with or disrupt the platform&apos;s operation or security</li>
 <li>Use automated tools to scrape or download bulk data without permission</li>
 <li>Misrepresent your identity or affiliation</li>
 <li>Upload malicious code, viruses, or harmful content</li>
 <li>Reverse engineer or attempt to extract source code</li>
 <li>Use the platform to provide legal services to third parties</li>
 <li>Redistribute or resell access to the platform</li>
 </ul>
 </div>
 </section>
 <section id="intellectual-property" aria-labelledby="intellectual-property-heading" className="flex scroll-mt-20 flex-col gap-4">
<h2 id="intellectual-property-heading" className="text-lg font-medium leading-7 text-foreground">5. Intellectual property</h2>
 <div className={proseClass}>
 <div>
 <h3>5.1 Platform ownership</h3>
 <p>
 All content, features, and functionality of the JuDDGES platform, including but not limited to
 software, text, graphics, logos, and design, are owned by Wrocław University of Science and
 Technology and collaborators and are protected by copyright and other intellectual property laws.
 </p>
 </div>

 <div>
 <h3>5.2 Legal documents</h3>
 <p>
 Court judgments and legal documents available on the platform are public domain or used with
 appropriate permissions. Original database compilation, AI analysis, and platform features are
 proprietary.
 </p>
 </div>

 <div>
 <h3>5.3 Open source components</h3>
 <p>
 Certain components of the platform are open source. See our{" "}
 <a href="https://github.com/pwr-ai/juddges-app"target="_blank"rel="noopener noreferrer">
 GitHub repository
 </a>
 {" "}for licenses and attribution.
 </p>
 </div>

 <div>
 <h3>5.4 User-generated content</h3>
 <p>
 By using the platform, you grant us a non-exclusive, worldwide license to use, store, and process
 your queries and interactions for research and platform improvement purposes.
 </p>
 </div>
 </div>
 </section>
 <section id="disclaimers-and-limitations-of-liability" aria-labelledby="disclaimers-and-limitations-of-liability-heading" className="flex scroll-mt-20 flex-col gap-4">
<h2 id="disclaimers-and-limitations-of-liability-heading" className="text-lg font-medium leading-7 text-foreground">6. Disclaimers and limitations of liability</h2>
 <div className={proseClass}>
 <div>
 <h3>6.1 &quot;As is&quot; provision</h3>
 <p>
 The platform is provided &quot;as is&quot; and &quot;as available&quot; without warranties of any kind, either express
 or implied, including but not limited to warranties of merchantability, fitness for a particular
 purpose, or non-infringement.
 </p>
 </div>

 <div>
 <h3>6.2 No warranty of accuracy</h3>
 <p>
 We do not warrant that:
 </p>
 <ul>
 <li>The platform will be error-free or uninterrupted</li>
 <li>Information provided is accurate, complete, or current</li>
 <li>AI-generated content is reliable or suitable for your purposes</li>
 <li>Defects will be corrected</li>
 </ul>
 </div>

 <div>
 <h3>6.3 Limitation of liability</h3>
 <p>
 To the maximum extent permitted by law, Wrocław University of Science and Technology shall not be
 liable for any indirect, incidental, special, consequential, or punitive damages resulting from
 your use or inability to use the platform.
 </p>
 </div>

 <div>
 <h3>6.4 Research platform</h3>
 <p>
 This is an experimental research platform. Features may change, be discontinued, or contain errors.
 Use at your own risk.
 </p>
 </div>
 </div>
 </section>
 <section id="data-and-privacy" aria-labelledby="data-and-privacy-heading" className="flex scroll-mt-20 flex-col gap-4">
<h2 id="data-and-privacy-heading" className="text-lg font-medium leading-7 text-foreground">7. Data and privacy</h2>
 <div className={proseClass}>
 <p>
 Your use of the platform is subject to our{" "}
 <a href="/privacy">Privacy Policy</a>, which is incorporated
 into these Terms by reference. By using the platform, you consent to our collection and use of data
 as described in the Privacy Policy.
 </p>
 <p>
 For research purposes, we may use anonymized usage data and interaction patterns. This data helps
 improve AI systems and contributes to academic research in legal technology.
 </p>
 </div>
 </section>
 <section id="modification-and-termination" aria-labelledby="modification-and-termination-heading" className="flex scroll-mt-20 flex-col gap-4">
<h2 id="modification-and-termination-heading" className="text-lg font-medium leading-7 text-foreground">8. Modification and termination</h2>
 <div className={proseClass}>
 <div>
 <h3>8.1 Changes to terms</h3>
 <p>
 We reserve the right to modify these Terms at any time. We will notify users of material changes
 via email or platform notice. Continued use after changes constitutes acceptance of the modified Terms.
 </p>
 </div>

 <div>
 <h3>8.2 Platform changes</h3>
 <p>
 We may modify, suspend, or discontinue any aspect of the platform at any time without prior notice.
 </p>
 </div>

 <div>
 <h3>8.3 Termination</h3>
 <p>
 Either party may terminate your access to the platform at any time. Upon termination, your right
 to use the platform ceases immediately.
 </p>
 </div>
 </div>
 </section>
 <section id="governing-law-and-jurisdiction" aria-labelledby="governing-law-and-jurisdiction-heading" className="flex scroll-mt-20 flex-col gap-4">
<h2 id="governing-law-and-jurisdiction-heading" className="text-lg font-medium leading-7 text-foreground">9. Governing law and jurisdiction</h2>
 <div className={proseClass}>
 <p>
 These Terms are governed by the laws of Poland and the European Union, without regard to conflict
 of law principles. Any disputes arising from these Terms or your use of the platform shall be subject
 to the exclusive jurisdiction of the courts of Wrocław, Poland.
 </p>
 </div>
 </section>
 <section id="miscellaneous" aria-labelledby="miscellaneous-heading" className="flex scroll-mt-20 flex-col gap-4">
<h2 id="miscellaneous-heading" className="text-lg font-medium leading-7 text-foreground">10. Miscellaneous</h2>
 <div className={proseClass}>
 <div>
 <h3>10.1 Entire agreement</h3>
 <p>
 These Terms, together with the Privacy Policy, constitute the entire agreement between you and
 Wrocław University of Science and Technology regarding the platform.
 </p>
 </div>

 <div>
 <h3>10.2 Severability</h3>
 <p>
 If any provision of these Terms is found to be unenforceable, the remaining provisions will remain
 in full force and effect.
 </p>
 </div>

 <div>
 <h3>10.3 No waiver</h3>
 <p>
 Our failure to enforce any provision of these Terms shall not constitute a waiver of that provision
 or any other provision.
 </p>
 </div>

 <div>
 <h3>10.4 Assignment</h3>
 <p>
 You may not assign or transfer these Terms or your rights under them without our prior written consent.
 </p>
 </div>
 </div>
 </section>
 <section id="contact-information" aria-labelledby="contact-information-heading" className="flex scroll-mt-20 flex-col gap-4">
<h2 id="contact-information-heading" className="text-lg font-medium leading-7 text-foreground">11. Contact information</h2>
 <div className={proseClass}>
 <p>For questions about these Terms, contact us at:</p>
 <div className="rounded-lg border border-border bg-card p-5">
 <div className="flex flex-col gap-1.5 text-sm text-ink-soft">
 <p><strong>Email:</strong> <a href="mailto:lukasz.augustyniak@pwr.edu.pl">lukasz.augustyniak@pwr.edu.pl</a></p>
 <p><strong>Address:</strong> Wrocław University of Science and Technology, Wybrzeże Wyspiańskiego 27, 50-370 Wrocław, Poland</p>
 </div>
 </div>
 </div>
 </section>

        <div className="flex flex-col gap-1 border-t border-border pt-6">
          <h2 className="text-[15px] font-medium text-foreground">Acknowledgment</h2>
          <p className="text-sm leading-6 text-ink-soft">
            By using the JuDDGES platform, you confirm that you have read these Terms of Service and agree to be
            bound by them. If you do not agree, stop using the platform.
          </p>
        </div>
      </DocumentLayout>
    </ContentPage>
  );
}
