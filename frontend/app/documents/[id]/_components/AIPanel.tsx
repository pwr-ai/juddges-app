import React from 'react';
import { ChevronDown } from 'lucide-react';

import { cn } from '@/lib/utils';

interface AIPanelProps {
  title: string;
  description: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}

/** Collapsible card for the AI tools in the judgment aside. */
export function AIPanel({
  title,
  description,
  open,
  onToggle,
  children,
}: AIPanelProps): React.JSX.Element {
  const bodyId = React.useId();

  return (
    <section className="rounded-lg border border-border bg-card">
      <div className="flex items-start justify-between gap-3 p-4">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 className="text-sm font-medium leading-5 text-foreground">{title}</h2>
          <p className="text-[13px] leading-5 text-ink-muted">{description}</p>
        </div>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={bodyId}
          aria-label={`${open ? 'Collapse' : 'Expand'} ${title}`}
          className="-mr-1 -mt-1 flex size-8 shrink-0 items-center justify-center rounded-md text-ink-muted transition-[background-color,color,transform] duration-150 hover:bg-muted hover:text-foreground active:scale-[0.96] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          <ChevronDown
            className={cn(
              'size-4 transition-transform duration-200 ease-out-editorial motion-reduce:transition-none',
              open && 'rotate-180',
            )}
            aria-hidden
          />
        </button>
      </div>
      <div id={bodyId} hidden={!open} className="border-t border-border p-4">
        {children}
      </div>
    </section>
  );
}

export const aiSelectClass =
  'h-9 w-full rounded-md border border-input bg-card px-3 text-sm text-foreground transition-colors focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50';
