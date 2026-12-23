import { FC } from "react";
import { Plus, Search } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";

interface EmptyCollectionStateProps {
  newDocumentIds: string;
  setNewDocumentIds: (value: string) => void;
  onAddDocuments: () => void;
  isAdding: boolean;
  onGoToSearch: () => void;
}

/** Empty-state shown when the collection has no documents, with search + add-by-ID tips. */
const EmptyCollectionState: FC<EmptyCollectionStateProps> = ({
  newDocumentIds,
  setNewDocumentIds,
  onAddDocuments,
  isAdding,
  onGoToSearch,
}) => {
  return (
    <section className="col-span-full flex flex-col gap-8 rounded-lg border border-border bg-card p-6 sm:p-10">
      <div className="flex max-w-xl flex-col gap-1">
        <h2 className="text-lg font-medium text-foreground">This collection is empty</h2>
        <p className="text-sm leading-6 text-ink-soft">
          Add judgments from search results, or paste their IDs here.
        </p>
      </div>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(18rem,1fr))] gap-6">
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <h3 className="text-sm font-medium text-foreground">From search</h3>
            <p className="text-sm leading-6 text-ink-soft">
              Select results on the search page and save them to this collection.
            </p>
          </div>
          <Button variant="outline" onClick={onGoToSearch} className="self-start">
            <Search aria-hidden />
            Go to search
          </Button>
        </div>

        <div className="flex flex-col gap-3">
          <label htmlFor="empty-collection-ids" className="flex flex-col gap-1">
            <span className="text-sm font-medium text-foreground">By ID</span>
            <span className="text-sm leading-6 text-ink-soft">
              One per line, or separated by commas
            </span>
          </label>
          <Textarea
            id="empty-collection-ids"
            placeholder={"II FSK 1234/21\nII FSK 5678/22"}
            value={newDocumentIds}
            onChange={(e) => setNewDocumentIds(e.target.value)}
            rows={3}
            className="resize-none font-mono text-sm"
          />
          <Button
            onClick={onAddDocuments}
            disabled={!newDocumentIds.trim() || isAdding}
            className="min-w-36 self-start"
          >
            <Plus aria-hidden />
            {isAdding ? "Adding…" : "Add judgments"}
          </Button>
        </div>
      </div>
    </section>
  );
};

export default EmptyCollectionState;
