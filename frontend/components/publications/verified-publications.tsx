import type { Publication } from "@/lib/project-content";

const externalLinkProps = {
  target: "_blank",
  rel: "noopener noreferrer",
} as const;

/**
 * One verified publication from `lib/project-content.ts`, linking out to its
 * canonical URL. Shared by the landing page and `/publications` (#762).
 */
export function PublicationItem({ publication }: { publication: Publication }) {
  return (
    <li className="flex flex-col gap-1 border-b border-border py-4 last:border-b-0">
      <a
        href={publication.url}
        className="rounded-sm text-[15px] font-medium leading-6 text-foreground underline decoration-border underline-offset-4 transition-colors hover:text-primary hover:decoration-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        {...externalLinkProps}
      >
        {publication.title}
      </a>
      <p className="text-sm leading-5 text-ink-soft">{publication.authors}</p>
      <p className="text-[13px] leading-5 text-ink-muted">
        {publication.venue}, <span className="tabular-nums">{publication.year}</span>
      </p>
    </li>
  );
}

export function PublicationList({
  publications,
}: {
  publications: Publication[];
}) {
  return (
    <ul className="flex flex-col">
      {publications.map((publication) => (
        <PublicationItem key={publication.url} publication={publication} />
      ))}
    </ul>
  );
}
