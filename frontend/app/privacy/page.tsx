import React from "react";
import {
  ContentPage,
  DocumentLayout,
  PageHeader,
  proseClass,
} from "@/components/landing/content-page";

const toc = [
  { id: "information-we-collect", label: "Information we collect" },
  { id: "how-we-use-your-information", label: "How we use your information" },
  { id: "data-storage-and-security", label: "Data storage and security" },
  { id: "data-sharing-and-disclosure", label: "Data sharing and disclosure" },
  { id: "your-rights-under-gdpr", label: "Your rights under GDPR" },
  { id: "cookies-and-tracking-technologies", label: "Cookies and tracking technologies" },
  { id: "children-s-privacy", label: "Children's privacy" },
  { id: "changes-to-this-policy", label: "Changes to this policy" },
  { id: "contact-us", label: "Contact us" },
];

export default function PrivacyPage(): React.ReactElement {
  return (
    <ContentPage>
      <PageHeader
        eyebrow="Legal"
        title="Privacy policy"
        description="How the JuDDGES platform collects, uses, shares and protects your information."
      />
      <DocumentLayout toc={toc}>
        <p className="text-[15px] leading-7 text-ink-soft">
          Wrocław University of Science and Technology and collaborators (&quot;we&quot;, &quot;our&quot; or &quot;us&quot;) operate the JuDDGES platform.
          This privacy policy explains how we collect, use, disclose and safeguard your information when you
          use our research platform.
        </p>

        <section id="information-we-collect" aria-labelledby="information-we-collect-heading" className="flex scroll-mt-20 flex-col gap-4">
<h2 id="information-we-collect-heading" className="text-lg font-medium leading-7 text-foreground">1. Information we collect</h2>
          <div className={proseClass}>
            <div>
              <h3>1.1 Personal information</h3>
              <p>We may collect the following personal information:</p>
              <ul>
                <li>Email address and name (for account registration)</li>
                <li>University affiliation (for research purposes)</li>
                <li>Authentication credentials</li>
              </ul>
            </div>

            <div>
              <h3>1.2 Usage data</h3>
              <p>We automatically collect certain information when you use our platform:</p>
              <ul>
                <li>Search queries and document interactions</li>
                <li>Chat conversations with AI assistant</li>
                <li>Browser type and version</li>
                <li>IP address and device information</li>
                <li>Usage patterns and timestamps</li>
              </ul>
            </div>

            <div>
              <h3>1.3 Research data</h3>
              <p>As a research platform, we may collect:</p>
              <ul>
                <li>Anonymized usage patterns for research purposes</li>
                <li>Feedback and interaction data</li>
                <li>Document access patterns</li>
              </ul>
            </div>
          </div>
        </section>
        <section id="how-we-use-your-information" aria-labelledby="how-we-use-your-information-heading" className="flex scroll-mt-20 flex-col gap-4">
<h2 id="how-we-use-your-information-heading" className="text-lg font-medium leading-7 text-foreground">2. How we use your information</h2>
          <div className={proseClass}>
            <p>We use the collected information for:</p>
            <ul>
              <li><strong>Platform operation:</strong> To provide and maintain our services</li>
              <li><strong>User authentication:</strong> To verify your identity and manage your account</li>
              <li><strong>Research purposes:</strong> To conduct academic research on judgments analysis systems</li>
              <li><strong>Service improvement:</strong> To analyze usage patterns and improve platform features</li>
              <li><strong>Communication:</strong> To send updates, security alerts, and support messages</li>
              <li><strong>Legal compliance:</strong> To comply with applicable laws and regulations</li>
            </ul>
          </div>
        </section>
        <section id="data-storage-and-security" aria-labelledby="data-storage-and-security-heading" className="flex scroll-mt-20 flex-col gap-4">
<h2 id="data-storage-and-security-heading" className="text-lg font-medium leading-7 text-foreground">3. Data storage and security</h2>
          <div className={proseClass}>
            <div>
              <h3>3.1 Data location</h3>
              <p>
                All data is stored on servers located within the European Union, ensuring compliance with
                GDPR and EU data protection standards.
              </p>
            </div>

            <div>
              <h3>3.2 Security measures</h3>
              <p>We implement industry-standard security measures including:</p>
              <ul>
                <li>SSL/TLS encryption for data in transit</li>
                <li>Encrypted storage for sensitive data</li>
                <li>Regular security audits and updates</li>
                <li>Access controls and authentication</li>
                <li>Regular backups and disaster recovery procedures</li>
              </ul>
            </div>

            <div>
              <h3>3.3 Data retention</h3>
              <p>
                We retain personal data only as long as necessary for the purposes outlined in this policy
                or as required by law. Research data may be retained indefinitely in anonymized form.
              </p>
            </div>
          </div>
        </section>
        <section id="data-sharing-and-disclosure" aria-labelledby="data-sharing-and-disclosure-heading" className="flex scroll-mt-20 flex-col gap-4">
<h2 id="data-sharing-and-disclosure-heading" className="text-lg font-medium leading-7 text-foreground">4. Data sharing and disclosure</h2>
          <div className={proseClass}>
            <p>We do not sell your personal information. We may share data in the following circumstances:</p>
            <ul>
              <li><strong>Research collaborators:</strong> Anonymized data may be shared with academic partners</li>
              <li><strong>Service providers:</strong> Third-party services that help us operate the platform (with appropriate data processing agreements)</li>
              <li><strong>Legal requirements:</strong> When required by law or to protect our legal rights</li>
              <li><strong>University requirements:</strong> As required for institutional research compliance</li>
            </ul>
          </div>
        </section>
        <section id="your-rights-under-gdpr" aria-labelledby="your-rights-under-gdpr-heading" className="flex scroll-mt-20 flex-col gap-4">
<h2 id="your-rights-under-gdpr-heading" className="text-lg font-medium leading-7 text-foreground">5. Your rights under GDPR</h2>
          <div className={proseClass}>
            <p>As an EU-based service, we provide you with the following rights:</p>
            <ul>
              <li><strong>Right to access:</strong> Request a copy of your personal data</li>
              <li><strong>Right to rectification:</strong> Correct inaccurate or incomplete data</li>
              <li><strong>Right to erasure:</strong> Request deletion of your personal data and your account (&quot;right to be forgotten&quot;). Published content such as blog posts is kept without attribution to you</li>
              <li><strong>Right to restriction:</strong> Restrict processing of your data</li>
              <li><strong>Right to data portability:</strong> Receive your data in a structured format</li>
              <li><strong>Right to object:</strong> Object to processing based on legitimate interests</li>
              <li><strong>Right to withdraw consent:</strong> Withdraw consent at any time</li>
            </ul>
            <p>
              To exercise these rights, please contact us at{" "}
              <a href="mailto:lukasz.augustyniak@pwr.edu.pl" >
                lukasz.augustyniak@pwr.edu.pl
              </a>
            </p>
          </div>
        </section>
        <section id="cookies-and-tracking-technologies" aria-labelledby="cookies-and-tracking-technologies-heading" className="flex scroll-mt-20 flex-col gap-4">
<h2 id="cookies-and-tracking-technologies-heading" className="text-lg font-medium leading-7 text-foreground">6. Cookies and tracking technologies</h2>
          <div className={proseClass}>
            <p>We use cookies and similar technologies to:</p>
            <ul>
              <li>Maintain your session and preferences</li>
              <li>Analyze platform usage and performance</li>
              <li>Provide personalized features</li>
            </ul>
            <p>
              For details, see the <a href="/cookies">cookie policy</a>.
            </p>
          </div>
        </section>
        <section id="children-s-privacy" aria-labelledby="children-s-privacy-heading" className="flex scroll-mt-20 flex-col gap-4">
<h2 id="children-s-privacy-heading" className="text-lg font-medium leading-7 text-foreground">7. Children&apos;s privacy</h2>
          <div className={proseClass}>
            <p>
              Our platform is designed for academic and professional use. We do not knowingly collect
              information from children under 16. If you believe we have collected such information,
              please contact us immediately.
            </p>
          </div>
        </section>
        <section id="changes-to-this-policy" aria-labelledby="changes-to-this-policy-heading" className="flex scroll-mt-20 flex-col gap-4">
<h2 id="changes-to-this-policy-heading" className="text-lg font-medium leading-7 text-foreground">8. Changes to this policy</h2>
          <div className={proseClass}>
            <p>
              We may update this Privacy Policy from time to time. We will notify you of any significant
              changes by posting a notice on our platform or sending an email to registered users. Your
              continued use of the platform after such modifications constitutes acceptance of the updated policy.
            </p>
          </div>
        </section>
        <section id="contact-us" aria-labelledby="contact-us-heading" className="flex scroll-mt-20 flex-col gap-4">
<h2 id="contact-us-heading" className="text-lg font-medium leading-7 text-foreground">9. Contact us</h2>
          <div className="rounded-lg border border-border bg-card p-5">
            <p className="mb-3 text-sm text-ink-soft">For questions about this Privacy Policy or to exercise your rights, contact us at:</p>
            <div className="flex flex-col gap-1.5 text-sm text-ink-soft">
              <p>
                <strong>Email:</strong>{" "}
                <a href="mailto:lukasz.augustyniak@pwr.edu.pl" >
                  lukasz.augustyniak@pwr.edu.pl
                </a>
              </p>
              <p>
                <strong>Address:</strong> Wrocław University of Science and Technology, Wybrzeże Wyspiańskiego 27, 50-370 Wrocław, Poland
              </p>
            </div>
          </div>
        </section>

        <p className="border-t border-border pt-6 text-sm text-ink-muted">
          This privacy policy is governed by Polish and EU law. Any disputes shall be resolved in accordance
          with the laws of Poland and the European Union.
        </p>
      </DocumentLayout>
    </ContentPage>
  );
}
