import { NextRequest } from "next/server";

import { proxyToBackend } from "@/app/api/utils/backend-proxy";

/**
 * GET /api/compare/pairs/[pairId]/export → backend GET /compare/pairs/{pairId}/export.
 * Streams the CSV through unchanged; filename in `content-disposition`, row count in `x-rows-count`.
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ pairId: string }> },
) {
  const { pairId } = await params;
  return proxyToBackend({
    path: `/compare/pairs/${encodeURIComponent(pairId)}/export`,
    passthroughHeaders: ["content-type", "content-disposition", "x-rows-count"],
  });
}
