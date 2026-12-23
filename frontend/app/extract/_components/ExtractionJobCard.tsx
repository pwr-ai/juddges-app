import { Calendar, FileCode, Clock, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/editorial";
import { cn } from "@/lib/utils";
import { ExtractionJob, formatName, formatTimeFromSeconds } from "./types";

interface ExtractionJobCardProps {
  job: ExtractionJob;
  onOpen: (jobId: string) => void;
  onRetry: (job: ExtractionJob) => void;
}

export function ExtractionJobCard({ job, onOpen, onRetry }: ExtractionJobCardProps) {
  const statusLabel: Record<typeof job.status, string> = {
    completed: 'Completed',
    failed: 'Failed',
    in_progress: 'Running',
  };

  const createdOn = new Date(job.created_at).toLocaleDateString();
  const hasProgress =
    job.completed_documents !== undefined && job.document_count !== undefined && job.document_count > 0;
  const progress = hasProgress ? (job.completed_documents ?? 0) / (job.document_count ?? 1) : 0;
  const progressColor =
    job.status === 'failed' ? 'bg-destructive' : job.status === 'completed' ? 'bg-ink-soft' : 'bg-primary';
  const showEta =
    job.status === 'in_progress' &&
    job.estimated_time_remaining_seconds !== null &&
    job.estimated_time_remaining_seconds !== undefined &&
    job.estimated_time_remaining_seconds > 0;

  return (
    <article
      role="link"
      tabIndex={0}
      onClick={() => onOpen(job.id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onOpen(job.id);
      }}
      className="flex min-h-44 cursor-pointer flex-col gap-4 rounded-lg border border-border bg-card p-5 transition-colors duration-150 hover:border-rule-strong active:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="flex items-start justify-between gap-3">
        <h3 className="line-clamp-2 min-w-0 flex-1 text-base font-medium leading-6 text-foreground">
          {job.collection_name}
        </h3>
        <StatusBadge status={job.status} label={statusLabel[job.status]} size="sm" className="shrink-0" />
      </div>

      <dl className="flex flex-col gap-1.5 text-sm text-ink-soft">
        <div className="flex items-center gap-2">
          <dt className="sr-only">Schema</dt>
          <FileCode className="size-4 shrink-0 text-ink-muted" aria-hidden />
          <dd className="line-clamp-1">{formatName(job.schema_name)}</dd>
        </div>
        <div className="flex items-center gap-2">
          <dt className="sr-only">Started</dt>
          <Calendar className="size-4 shrink-0 text-ink-muted" aria-hidden />
          <dd className="tabular-nums">{createdOn}</dd>
        </div>
      </dl>

      {hasProgress && (
        <div className="mt-auto flex flex-col gap-2 border-t border-border pt-4">
          <div className="flex items-center justify-between text-sm">
            <span className="text-ink-soft">Judgments done</span>
            <span className="tabular-nums text-foreground">
              {job.completed_documents} of {job.document_count}
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div
              className={cn("h-full w-full origin-left transition-transform duration-300 ease-out-editorial", progressColor)}
              style={{ transform: `scaleX(${progress})` }}
            />
          </div>
          {showEta && (
            <p className="flex items-center gap-1.5 text-sm text-ink-muted">
              <Clock className="size-4" aria-hidden />
              <span className="tabular-nums">About {formatTimeFromSeconds(job.estimated_time_remaining_seconds as number)} left</span>
            </p>
          )}
        </div>
      )}

      {job.status === 'failed' && (
        <Button
          variant="outline"
          size="sm"
          className={cn("self-start", !hasProgress && "mt-auto")}
          onClick={(e) => {
            e.stopPropagation();
            onRetry(job);
          }}
        >
          <RefreshCw aria-hidden />
          Retry
        </Button>
      )}
    </article>
  );
}
