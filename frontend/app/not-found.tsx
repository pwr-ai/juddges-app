"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ErrorPanel, ERROR_PRIMARY, ERROR_SECONDARY } from "@/components/errors/ErrorPanel";

export default function NotFound() {
  const router = useRouter();

  return (
    <ErrorPanel
      code="404"
      title="Page not found"
      message="Nothing lives at this address. The page may have moved, or the link may be wrong."
      actions={
        <>
          <Link href="/search" className={ERROR_PRIMARY}>
            Search judgments
          </Link>
          <button type="button" onClick={() => router.back()} className={ERROR_SECONDARY}>
            Go back
          </button>
        </>
      }
    />
  );
}
