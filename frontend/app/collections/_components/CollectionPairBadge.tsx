import Link from "next/link";
import { GitCompareArrows } from "lucide-react";

import type { CollectionPairRef } from "@/types/collection";

/**
 * Links a collection that is one side of a PL/UK pair (backend
 * `CollectionPairRef`, Task 10) to its comparison at `/compare/{pair.id}`.
 * Rendered inside a clickable collection card, so clicks must not bubble
 * into the card's own navigation.
 */
export function CollectionPairBadge({ pair }: { pair: CollectionPairRef }) {
  return (
    <Link
      href={`/compare/${pair.id}`}
      onClick={(e) => e.stopPropagation()}
      className="inline-flex h-6 items-center gap-1 rounded-md bg-muted px-2 text-xs text-foreground transition-colors hover:bg-accent"
    >
      <GitCompareArrows className="size-3 text-ink-muted" aria-hidden />
      {pair.name} &middot; {pair.role}
    </Link>
  );
}
