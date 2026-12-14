"use client";

import Link from "next/link";
import { Compass } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ONBOARDING_PAGE_PATH, QUICKSTART_GUIDE_URL } from "@/lib/onboarding/links";
import { useTourStore } from "@/lib/store/tourStore";

export function OnboardingSection(): React.JSX.Element {
  const openTour = useTourStore((s) => s.openTour);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Getting started</CardTitle>
        <CardDescription>Replay the product tour or open the guides.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="outline" onClick={() => openTour()} className="gap-2">
          <Compass className="h-4 w-4" />
          Show tour
        </Button>
        <Button asChild variant="outline">
          <Link href={ONBOARDING_PAGE_PATH}>Getting started page</Link>
        </Button>
        <Button asChild variant="outline">
          <a href={QUICKSTART_GUIDE_URL} target="_blank" rel="noopener noreferrer">
            Quickstart guide
          </a>
        </Button>
      </CardContent>
    </Card>
  );
}
