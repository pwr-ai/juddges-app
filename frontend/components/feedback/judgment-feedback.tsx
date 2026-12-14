"use client";

import React from "react";

import { ItemFeedback } from "@/lib/styles/components/item-feedback";

interface JudgmentFeedbackProps {
  judgmentId: string;
  signedIn: boolean;
}

export function JudgmentFeedback({
  judgmentId,
  signedIn,
}: JudgmentFeedbackProps): React.JSX.Element | null {
  if (!signedIn) return null;

  return (
    <div className="flex items-center gap-3">
      <span className="font-mono text-xs text-ink-soft">Was this judgment useful?</span>
      <ItemFeedback itemId={judgmentId} itemType="document" />
    </div>
  );
}
