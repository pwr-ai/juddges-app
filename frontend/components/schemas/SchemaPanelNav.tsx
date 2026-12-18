import Link from "next/link";

import { cn } from "@/lib/utils";
import { schemaStudioHref } from "@/lib/schemas/studio-url";

type SchemaPanel = "overview" | "studio";

interface SchemaPanelNavProps {
  /** Schema the panels belong to; null for the blank studio at `/schemas/new`. */
  schemaId: string | null;
  active: SchemaPanel;
  /** Hide the Studio entry (e.g. the viewer may not edit this schema). */
  showStudio?: boolean;
  className?: string;
}

const itemClass =
  "inline-flex items-center h-8 px-1 font-mono text-[11px] font-medium uppercase tracking-[0.18em] border-b-2 transition-colors";
const activeClass = "border-[color:var(--oxblood)] text-ink";
const idleClass = "border-transparent text-ink-soft hover:text-ink hover:border-rule-strong";

/**
 * Switch between the panels of a schema page: the read-only overview at
 * `/schemas/<id>` and the editor at `/schemas/<id>?view=studio`. Plain links,
 * so the studio's unsaved-changes guard sees them like any other link.
 */
export function SchemaPanelNav({
  schemaId,
  active,
  showStudio = true,
  className,
}: SchemaPanelNavProps): React.JSX.Element {
  const items: { panel: SchemaPanel; label: string; href: string }[] = schemaId
    ? [
        { panel: "overview", label: "Overview", href: `/schemas/${encodeURIComponent(schemaId)}` },
        ...(showStudio
          ? [{ panel: "studio" as const, label: "Studio", href: schemaStudioHref(schemaId) }]
          : []),
      ]
    : [{ panel: "studio", label: "New schema", href: schemaStudioHref(null) }];

  return (
    <nav aria-label="Schema views" className={cn("flex items-center gap-5", className)}>
      <Link href="/schemas" className={cn(itemClass, idleClass)}>
        All schemas
      </Link>
      <span aria-hidden="true" className="h-4 w-px bg-rule" />
      {items.map((item) => {
        const isActive = item.panel === active;
        return (
          <Link
            key={item.panel}
            href={item.href}
            aria-current={isActive ? "page" : undefined}
            className={cn(itemClass, isActive ? activeClass : idleClass)}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
