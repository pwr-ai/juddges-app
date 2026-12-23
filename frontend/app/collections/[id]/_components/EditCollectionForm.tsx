import { FC } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";

interface EditCollectionFormProps {
  editName: string;
  setEditName: (value: string) => void;
  editDescription: string;
  setEditDescription: (value: string) => void;
  isClosing: boolean;
  onSave: () => void;
  onCancel: () => void;
}

/** Inline editing card for a collection's name and description. */
const EditCollectionForm: FC<EditCollectionFormProps> = ({
  editName,
  setEditName,
  editDescription,
  setEditDescription,
  isClosing: _isClosing,
  onSave,
  onCancel,
}) => {
  return (
    <section className="flex max-w-2xl flex-col gap-4 rounded-lg border border-border bg-card p-6">
      <h2 className="text-base font-medium text-foreground">Edit collection</h2>
      <div className="flex flex-col gap-2">
        <Label htmlFor="edit-name">
          Name
          <span className="sr-only"> (required)</span>
        </Label>
        <Input
          id="edit-name"
          value={editName}
          onChange={(e) => setEditName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && editName.trim()) {
              onSave();
            }
          }}
          placeholder="Collection name"
          autoFocus
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="edit-description">
          Description <span className="font-normal text-ink-muted">optional</span>
        </Label>
        <Textarea
          id="edit-description"
          value={editDescription}
          onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setEditDescription(e.target.value)}
          placeholder="What the collection is for, the research question or its scope"
          rows={3}
          className="resize-none"
        />
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button onClick={onSave} disabled={!editName.trim()}>
          Save changes
        </Button>
      </div>
    </section>
  );
};

export default EditCollectionForm;
