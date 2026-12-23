"use client";

import React, { Suspense } from "react";

import { SchemaStudio } from "@/components/schema-studio/SchemaStudio";

// useSearchParams() inside the studio opts the page out of static
// prerendering unless it sits under a Suspense boundary (#481).
export default function NewSchemaPage(): React.JSX.Element {
  return (
    <Suspense fallback={<div className="flex-1" />}>
      <SchemaStudio />
    </Suspense>
  );
}
