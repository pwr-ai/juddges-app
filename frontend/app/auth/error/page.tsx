"use client";

import Link from 'next/link';
import { use } from 'react';
import { Button } from '@/components/ui/button';
import { AuthFrame, AuthHeading } from '@/components/layouts/AuthFrame';

export default function Page({ searchParams }: { searchParams: Promise<{ error: string }> }) {
  const params = use(searchParams);

  return (
    <AuthFrame>
      <AuthHeading
        title="Couldn't sign you in"
        description="The link may have expired or already been used. Sign in again, or ask for a new link."
      />
      {params?.error && (
        <p className="mb-6 rounded-md border border-border bg-card px-3 py-2.5 text-sm text-ink-soft">
          <span className="text-ink-muted">Error code </span>
          <code className="font-mono text-foreground">{params.error}</code>
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button asChild size="lg">
          <Link href="/auth/login">Sign in again</Link>
        </Button>
        <Button asChild size="lg" variant="outline">
          <Link href="/">Go to the home page</Link>
        </Button>
      </div>
    </AuthFrame>
  );
}
