import { FC } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogTrigger } from "@/components/ui/dialog";
import { Plus } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";

interface AddDocumentsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  newDocumentIds: string;
  setNewDocumentIds: (value: string) => void;
  onAddDocuments: () => void;
  isAdding: boolean;
}

/** Dialog (with trigger button) for adding documents to the collection by ID. */
const AddDocumentsDialog: FC<AddDocumentsDialogProps> = ({
  open,
  onOpenChange,
  newDocumentIds,
  setNewDocumentIds,
  onAddDocuments,
  isAdding,
}) => {
  const detected = newDocumentIds.split(/[\n,\s]+/).filter(id => id.trim().length > 0).length;

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        onOpenChange(value);
        if (!value) {
          // Clear input when dialog closes
          setNewDocumentIds("");
        }
      }}
    >
      <DialogTrigger asChild>
        <Button>
          <Plus aria-hidden />
          Add judgments
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-lg font-medium">Add judgments by ID</DialogTitle>
          <DialogDescription>
            Paste judgment IDs or case numbers, separated by commas, spaces or new lines.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          <Label htmlFor="document-ids">IDs</Label>
          <Textarea
            id="document-ids"
            placeholder={"II FSK 1234/21\nII FSK 5678/22\n0111-KDIB1-2.4010.123.2023.1.ANK"}
            value={newDocumentIds}
            onChange={(e) => setNewDocumentIds(e.target.value)}
            rows={6}
            className="resize-none font-mono text-sm"
          />
          <p className="h-5 text-[13px] tabular-nums text-ink-muted" aria-live="polite">
            {newDocumentIds.trim() ? `${detected} ${detected === 1 ? "ID" : "IDs"} detected` : ""}
          </p>
        </div>
        <div className="flex justify-end gap-2">
          <Button
            variant="outline"
            onClick={() => {
              setNewDocumentIds("");
              onOpenChange(false);
            }}
          >
            Cancel
          </Button>
          <Button
            onClick={onAddDocuments}
            disabled={!newDocumentIds.trim() || isAdding}
            className="min-w-32"
          >
            {isAdding ? "Adding…" : "Add judgments"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default AddDocumentsDialog;
