"use client";

import { useState } from "react";
import { MapPin, Globe, HelpCircle, Send, CheckCircle, AlertCircle, Loader2 } from "lucide-react";
import { GithubIcon } from "@/components/icons/brand";
import { ContentPage, LinkRow, PageHeader } from "@/components/landing/content-page";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

type FormStatus = "idle" | "submitting" | "success" | "error";

interface FieldErrors {
  name?: string;
  email?: string;
  company?: string;
  message?: string;
}

function validateForm(data: { name: string; email: string; company: string; message: string }): FieldErrors {
  const errors: FieldErrors = {};
  if (data.name.length < 2) errors.name = "Name must be at least 2 characters";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) errors.email = "Please enter a valid email address";
  if (data.company.length < 2) errors.company = "Company must be at least 2 characters";
  if (data.message.length < 10) errors.message = "Message must be at least 10 characters";
  return errors;
}

export default function ContactPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState<FormStatus>("idle");
  const [serverError, setServerError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFieldErrors({});
    setServerError("");

    const errors = validateForm({ name, email, company, message });
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setStatus("submitting");

    try {
      const formData = new FormData(e.currentTarget as HTMLFormElement);
      const website = formData.get("website") as string || undefined;

      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, company, message, website }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        setStatus("error");
        setServerError(data.message || "Something went wrong. Please try again.");
        return;
      }

      setStatus("success");
      setName("");
      setEmail("");
      setCompany("");
      setMessage("");
    } catch {
      setStatus("error");
      setServerError("Network error. Please check your connection and try again.");
    }
  }

  return (
    <ContentPage>
      <PageHeader
        eyebrow="Contact"
        title="Contact the team"
        description="Questions about JuDDGES, research collaboration or a problem with the platform. We reply within 2 to 3 business days."
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-start">
        <section aria-labelledby="contact-form-heading" className="rounded-lg border border-border bg-card p-6">
          <h2 id="contact-form-heading" className="mb-5 text-lg font-medium text-foreground">
            Send a message
          </h2>
            {status === "success" ? (
              <div role="status" className="flex min-h-96 flex-col items-center justify-center gap-2 text-center">
                <CheckCircle className="size-5 text-primary" aria-hidden />
                <p className="mt-2 text-base font-medium text-foreground">Message sent</p>
                <p className="max-w-sm text-sm text-ink-soft">
                  Thank you for writing. We reply within 2 to 3 business days.
                </p>
                <Button
                  variant="outline"
                  className="mt-4"
                  onClick={() => setStatus("idle")}
                >
                  Send another message
                </Button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                <div className="flex flex-col gap-2">
                  <Label htmlFor="name">Name</Label>
                  <Input
                    id="name"
                    placeholder="Your full name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={120}
                    aria-invalid={!!fieldErrors.name}
                  />
                  {fieldErrors.name && (
                    <p className="text-xs text-destructive">{fieldErrors.name}</p>
                  )}
                </div>

                <div className="flex flex-col gap-2">
                  <Label htmlFor="email">Email</Label>
                  <Input
                    id="email"
                    type="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    maxLength={254}
                    aria-invalid={!!fieldErrors.email}
                  />
                  {fieldErrors.email && (
                    <p className="text-xs text-destructive">{fieldErrors.email}</p>
                  )}
                </div>

                <div className="flex flex-col gap-2">
                  <Label htmlFor="company">Organisation</Label>
                  <Input
                    id="company"
                    placeholder="University, court or firm"
                    value={company}
                    onChange={(e) => setCompany(e.target.value)}
                    maxLength={160}
                    aria-invalid={!!fieldErrors.company}
                  />
                  {fieldErrors.company && (
                    <p className="text-xs text-destructive">{fieldErrors.company}</p>
                  )}
                </div>

                <div className="flex flex-col gap-2">
                  <Label htmlFor="message">Message</Label>
                  <Textarea
                    id="message"
                    placeholder="Your question or message"
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    maxLength={5000}
                    rows={5}
                    aria-invalid={!!fieldErrors.message}
                  />
                  {fieldErrors.message && (
                    <p className="text-xs text-destructive">{fieldErrors.message}</p>
                  )}
                </div>

                {/* Honeypot - hidden from users, catches bots */}
                <div className="absolute opacity-0 -z-10" aria-hidden="true" tabIndex={-1}>
                  <input name="website" type="text" autoComplete="off" tabIndex={-1} />
                </div>

                {serverError && (
                  <div role="alert" className="flex items-start gap-2 rounded-md border border-destructive/30 px-3 py-2 text-sm text-destructive">
                    <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
                    <p>{serverError}</p>
                  </div>
                )}

                <Button type="submit" size="lg" className="mt-2 w-full" disabled={status === "submitting"}>
                  {status === "submitting" ? (
                    <>
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                      Sending…
                    </>
                  ) : (
                    <>
                      <Send className="size-4" aria-hidden />
                      Send message
                    </>
                  )}
                </Button>
              </form>
            )}
        </section>

        <div className="flex flex-col gap-6">
          <section aria-labelledby="contact-direct-heading" className="flex flex-col gap-4 rounded-lg border border-border bg-card p-6">
            <h2 id="contact-direct-heading" className="text-lg font-medium text-foreground">Write directly</h2>
            <div className="flex flex-col gap-0.5 text-sm">
              <p className="font-medium text-foreground">Łukasz Augustyniak</p>
              <p className="text-ink-soft">Project lead</p>
              <a
                href="mailto:lukasz.augustyniak@pwr.edu.pl"
                className="mt-1 self-start rounded-sm text-primary underline underline-offset-4 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                lukasz.augustyniak@pwr.edu.pl
              </a>
            </div>
            <div className="flex gap-3 border-t border-border pt-4 text-sm">
              <MapPin className="mt-0.5 size-4 shrink-0 text-ink-muted" aria-hidden />
              <address className="flex flex-col gap-0.5 not-italic">
                <span className="font-medium text-foreground">Wrocław University of Science and Technology</span>
                <span className="text-ink-soft">Wybrzeże Wyspiańskiego 27</span>
                <span className="text-ink-soft">50-370 Wrocław, Poland</span>
              </address>
            </div>
          </section>

          <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
            <li>
              <LinkRow external href="https://github.com/pwr-ai/juddges-app" icon={<GithubIcon />} title="GitHub repository" detail="Source code, issues and contributions" />
            </li>
            <li>
              <LinkRow external href="https://pwr.edu.pl" icon={<Globe />} title="University website" detail="pwr.edu.pl" />
            </li>
            <li>
              <LinkRow href="/help" icon={<HelpCircle />} title="Help centre" detail="Answers to common questions" />
            </li>
          </ul>
        </div>
      </div>

      <section aria-labelledby="contact-faq-heading" className="flex flex-col gap-4">
        <h2 id="contact-faq-heading" className="text-lg font-medium text-foreground">Common questions</h2>
        <dl className="grid grid-cols-1 gap-x-10 gap-y-6 md:grid-cols-2">
          {[
            {
              q: "How quickly will I get a reply?",
              a: "We aim to answer every message within 2 to 3 business days.",
            },
            {
              q: "Can I collaborate on research?",
              a: "Yes. Write to Dr. Augustyniak with your research proposal and background.",
            },
            {
              q: "Can I use the platform commercially?",
              a: "JuDDGES is a research platform. For commercial use or licensing, write to lukasz.augustyniak@pwr.edu.pl.",
            },
            {
              q: "How do I report a bug?",
              a: "Email lukasz.augustyniak@pwr.edu.pl or open an issue in the GitHub repository.",
            },
          ].map((item) => (
            <div key={item.q} className="flex flex-col gap-1.5 border-t border-border pt-4">
              <dt className="text-[15px] font-medium text-foreground">{item.q}</dt>
              <dd className="text-sm leading-6 text-ink-soft">{item.a}</dd>
            </div>
          ))}
        </dl>
      </section>
    </ContentPage>
  );
}
