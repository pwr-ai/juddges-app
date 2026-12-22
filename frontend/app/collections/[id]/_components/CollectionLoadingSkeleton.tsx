import { FC } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { PageContainer } from "@/lib/styles/components";

/** Full-page loading skeleton shown while the collection is being fetched. */
const CollectionLoadingSkeleton: FC = () => {
  return (
    <PageContainer width="standard" fillViewport>
      <div className="flex flex-col gap-4">
        <Skeleton className="h-5 w-28" />
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex flex-col gap-2">
            <Skeleton className="h-9 w-72 max-w-full" />
            <Skeleton className="h-6 w-96 max-w-full" />
          </div>
          <div className="flex gap-2">
            <Skeleton className="h-9 w-20" />
            <Skeleton className="h-9 w-36" />
          </div>
        </div>
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(20rem,1fr))] gap-4">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <Skeleton key={i} className="h-56 rounded-lg" />
        ))}
      </div>
    </PageContainer>
  );
};

export default CollectionLoadingSkeleton;
