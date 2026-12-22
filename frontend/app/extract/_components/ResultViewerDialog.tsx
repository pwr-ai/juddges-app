import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ExtractionResult } from "./types";

interface ResultViewerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedResult: ExtractionResult | null;
}

export function ResultViewerDialog({ open, onOpenChange, selectedResult }: ResultViewerDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[80vh] max-w-4xl overflow-y-auto p-6">
        <DialogHeader>
          <DialogTitle className="text-lg font-medium text-foreground">
            Extraction result
          </DialogTitle>
        </DialogHeader>
        {selectedResult && (
          <div className="space-y-4">
            <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
              <div className="flex flex-col gap-1">
                <dt className="text-ink-muted">Judgment</dt>
                <dd className="font-mono text-foreground">
                  {selectedResult.documents
                    ? `Case ${selectedResult.documents.volume_number} (${selectedResult.documents.document_date})`
                    : selectedResult.document_id
                  }
                </dd>
              </div>
              <div className="flex flex-col gap-1">
                <dt className="text-ink-muted">Completed</dt>
                <dd className="tabular-nums text-foreground">
                  {selectedResult.completed_at
                    ? new Date(selectedResult.completed_at).toLocaleString()
                    : 'Not yet'
                  }
                </dd>
              </div>
            </dl>
            <div>
              <h4 className="mb-2 text-sm font-medium text-foreground">Extracted data</h4>
              <pre className="max-h-96 overflow-auto rounded-md border border-border bg-muted p-4 font-mono text-sm text-foreground">
                {JSON.stringify(selectedResult.extracted_data, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
