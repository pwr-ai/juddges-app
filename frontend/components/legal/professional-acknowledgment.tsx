"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
 Dialog,
 DialogContent,
 DialogDescription,
 DialogFooter,
 DialogHeader,
 DialogTitle,
} from "@/components/ui/dialog";
import { createClient } from "@/lib/supabase/client";
import { toast } from "sonner";
import logger from "@/lib/logger";

interface ProfessionalAcknowledgmentProps {
 open: boolean;
 onOpenChange?: (open: boolean) => void;
}

export function ProfessionalAcknowledgment({
 open,
 onOpenChange,
}: ProfessionalAcknowledgmentProps) {
 const [accepted, setAccepted] = useState(false);
 const [isLoading, setIsLoading] = useState(false);
 const router = useRouter();
 const modalLogger = logger.child("ProfessionalAcknowledgment");

 const handleAccept = async () => {
 if (!accepted) {
 toast.error("Accept the terms to continue");
 return;
 }

 setIsLoading(true);
 modalLogger.info("User accepting professional acknowledgment");

 try {
 const supabase = createClient();
 const {
 data: { user },
 } = await supabase.auth.getUser();

 if (!user) {
 throw new Error("User not authenticated");
 }

 // Update user metadata to record acknowledgment
 const { error } = await supabase.auth.updateUser({
 data: {
 professional_acknowledgment_accepted: true,
 professional_acknowledgment_accepted_at: new Date().toISOString(),
 },
 });

 if (error) throw error;

 modalLogger.info("Professional acknowledgment accepted", { userId: user.id });
 toast.success("Terms accepted");

 // Close modal and refresh
 onOpenChange?.(false);
 router.refresh();
 } catch (error) {
 modalLogger.error("Error accepting acknowledgment", error);
 toast.error("The acknowledgment could not be saved. Try again.");
 } finally {
 setIsLoading(false);
 }
 };

  const terms = [
    {
      title: "Research assistance, not legal advice",
      description:
        "This tool assists with research and analysis. It does not give legal advice and does not replace professional judgment.",
    },
    {
      title: "You are responsible for the output",
      description:
        "Verify every AI-generated output before you use it in a professional or legal context.",
    },
    {
      title: "No attorney-client privilege",
      description:
        "Using this tool does not create an attorney-client relationship. What you enter may not be privileged or confidential.",
    },
    {
      title: "Verification is required",
      description:
        "AI-generated content can be incomplete, wrong or out of date. Check it against primary sources.",
    },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[90vh] max-w-xl gap-4 overflow-y-auto"
        onInteractOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
      >
        <DialogHeader className="gap-1.5">
          <DialogTitle className="text-lg font-medium text-foreground">
            Before you start
          </DialogTitle>
          <DialogDescription className="text-sm leading-6 text-ink-soft">
            JuDDGES is a research tool. Read and accept these terms for professional use.
          </DialogDescription>
        </DialogHeader>

        <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
          {terms.map((term) => (
            <li key={term.title} className="flex flex-col gap-0.5 px-4 py-2.5">
              <h3 className="text-sm font-medium text-foreground">{term.title}</h3>
              <p className="text-sm leading-5 text-ink-soft">{term.description}</p>
            </li>
          ))}
        </ul>

        <div className="flex flex-col gap-1.5 rounded-md bg-muted px-4 py-3">
          <p className="text-sm font-medium text-foreground">Keep in mind</p>
          <ul className="flex list-disc flex-col gap-0.5 pl-5 text-sm leading-5 text-ink-soft">
            <li>AI output is for research and reference only</li>
            <li>Check information against primary sources</li>
            <li>Keep professional liability insurance</li>
            <li>Follow the professional conduct rules of your jurisdiction</li>
          </ul>
        </div>

        <div className="flex items-start gap-3">
          <Checkbox
            id="accept-terms"
            checked={accepted}
            onCheckedChange={(checked) => setAccepted(checked === true)}
            disabled={isLoading}
            aria-label="Accept professional acknowledgment terms"
            className="mt-0.5"
          />
          <Label
            htmlFor="accept-terms"
            className="cursor-pointer select-none text-sm font-normal leading-6 text-foreground"
          >
            I understand that this tool gives AI assistance, not legal advice, that I am
            responsible for verifying its output, that attorney-client privilege may not apply,
            and that it does not replace my professional judgment.
          </Label>
        </div>

        <DialogFooter>
          <Button
            type="button"
            size="lg"
            onClick={handleAccept}
            disabled={!accepted || isLoading}
            className="w-full min-w-44 sm:w-auto"
          >
            {isLoading ? "Saving…" : "Accept and continue"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
