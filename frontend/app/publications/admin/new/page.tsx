"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ArrowLeft } from "lucide-react";
import { PublicationForm } from "@/components/publications/admin/publication-form";
import { Headline } from "@/components/editorial";

export default function NewPublicationPage() {
  return (
    <div className="mx-auto w-full max-w-4xl px-6 py-8 lg:px-8 lg:py-12">
      <div className="flex items-center gap-4 mb-6">
        <Button asChild variant="ghost" size="icon">
          <Link href="/publications/admin" aria-label="Back to publications">
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <div>
          <Headline as="h1">New publication</Headline>
          <p className="text-muted-foreground">
            Add a new research publication
          </p>
        </div>
      </div>

      <PublicationForm />
    </div>
  );
}
