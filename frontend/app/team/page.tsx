"use client";

import { useState } from "react";
import Image from "next/image";
import { Mail } from "lucide-react";
import { LinkedinIcon } from "@/components/icons/brand";
import { EditorialButton } from "@/components/editorial";
import { ContentPage, PageHeader, cardClass } from "@/components/landing/content-page";
import { getInitials, teamMembers, type TeamMember } from "@/lib/project-content";
import { cn } from "@/lib/utils";

const contactLinkClass =
  "inline-flex h-8 items-center gap-2 rounded-md border border-border bg-card px-3 text-sm font-medium text-foreground transition-[background-color,border-color,transform] duration-150 hover:border-input hover:bg-muted active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

function TeamMemberCard({ member }: { member: TeamMember }) {
  const [imageError, setImageError] = useState(false);
  const initials = getInitials(member.name);

  return (
    <li className={cn(cardClass, "flex flex-col gap-4 p-5")}>
      <div className="flex items-center gap-4">
        <div className="relative size-14 shrink-0 overflow-hidden rounded-full bg-muted">
          {member.image && !imageError ? (
            <Image
              src={member.image}
              alt=""
              fill
              className="object-cover"
              sizes="56px"
              onError={() => setImageError(true)}
            />
          ) : (
            <span className="flex size-full items-center justify-center text-base font-medium text-ink-soft">
              {initials}
            </span>
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 className="text-base font-medium leading-6 text-foreground">{member.name}</h2>
          <p className="text-sm text-ink-soft">{member.role}</p>
        </div>
      </div>
      <p className="flex-1 text-sm leading-6 text-ink-soft">{member.description}</p>
      {(member.linkedin || member.email) && (
        <div className="flex flex-wrap gap-2">
          {member.linkedin && (
            <a
              href={member.linkedin}
              target="_blank"
              rel="noopener noreferrer"
              className={contactLinkClass}
              aria-label={`${member.name} on LinkedIn`}
            >
              <LinkedinIcon className="size-4 text-ink-muted" aria-hidden />
              LinkedIn
            </a>
          )}
          {member.email && (
            <a
              href={`mailto:${member.email}`}
              className={contactLinkClass}
              aria-label={`Email ${member.name}`}
            >
              <Mail className="size-4 text-ink-muted" aria-hidden />
              Email
            </a>
          )}
        </div>
      )}
    </li>
  );
}

export default function TeamPage() {
  return (
    <ContentPage width="wide">
      <PageHeader
        eyebrow="Team"
        title="Research team"
        description="Researchers and engineers from Wrocław University of Science and Technology and partner institutions who build JuDDGES."
      />

      <ul className="grid grid-cols-[repeat(auto-fill,minmax(20rem,1fr))] gap-4">
        {teamMembers.map((member) => (
          <TeamMemberCard key={member.name} member={member} />
        ))}
      </ul>

      <div className={cn(cardClass, "flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between")}>
        <div className="flex max-w-2xl flex-col gap-1">
          <h2 className="text-base font-medium text-foreground">Join the team</h2>
          <p className="text-sm leading-6 text-ink-soft">
            We work with researchers and engineers interested in language
            technology and law. If that is you, write to us.
          </p>
        </div>
        <EditorialButton href="/contact" variant="secondary" arrow className="shrink-0">
          Get in touch
        </EditorialButton>
      </div>
    </ContentPage>
  );
}
