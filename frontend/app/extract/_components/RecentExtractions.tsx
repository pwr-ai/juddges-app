import { ExtractionJob } from "./types";
import { ExtractionJobCard } from "./ExtractionJobCard";

interface RecentExtractionsProps {
  jobs: ExtractionJob[];
  onOpen: (jobId: string) => void;
  onRetry: (job: ExtractionJob) => void;
}

export function RecentExtractions({ jobs, onOpen, onRetry }: RecentExtractionsProps) {
  return (
    <section aria-labelledby="recent-extractions-title" className="flex flex-col gap-4">
      <h2 id="recent-extractions-title" className="text-base font-medium text-foreground">
        Recent extractions
      </h2>
      {jobs.length > 0 ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] gap-4">
          {jobs.map((job) => (
            <ExtractionJobCard
              key={job.id}
              job={job}
              onOpen={onOpen}
              onRetry={onRetry}
            />
          ))}
        </div>
      ) : (
        <p className="rounded-lg border border-dashed border-border px-6 py-8 text-center text-sm text-ink-muted">
          Extractions you start appear here with their progress.
        </p>
      )}
    </section>
  );
}
