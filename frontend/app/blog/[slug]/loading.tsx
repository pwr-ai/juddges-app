export default function BlogPostLoading() {
  return (
    <div className="min-h-screen w-full bg-background py-8 lg:py-12">
      <div
        role="status"
        aria-live="polite"
        className="mx-auto flex w-full max-w-3xl flex-col px-6 lg:px-8"
      >
        <span className="sr-only">Loading article…</span>
        <div className="h-8 w-24 animate-pulse rounded-md bg-muted" />
        <div className="mt-6 h-5 w-28 animate-pulse rounded-sm bg-muted" />
        <div className="mt-3 h-10 w-4/5 animate-pulse rounded-sm bg-muted" />
        <div className="mt-3 h-7 w-3/5 animate-pulse rounded-sm bg-muted" />
        <div className="mt-6 h-12 w-full animate-pulse rounded-sm bg-muted" />
        <div className="mt-8 aspect-[2/1] w-full animate-pulse rounded-lg bg-muted" />
      </div>
    </div>
  );
}
