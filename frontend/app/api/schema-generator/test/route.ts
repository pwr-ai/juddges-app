import { NextRequest, NextResponse } from "next/server";

import { proxyToBackend } from "@/app/api/utils/backend-proxy";

/**
 * POST /api/schema-generator/test → backend POST /schema-generator/test.
 *
 * Runs the real InformationExtractor on the given judgments. The backend caps
 * the batch and applies the shared LLM budget; this route only authenticates
 * (via proxyToBackend) and forwards.
 */
export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  // collection_id is only logged by the backend; keep callers that omit it working.
  if (body && typeof body === "object" && body.collection_id === undefined) {
    body = { ...body, collection_id: "schema-test" };
  }
  return proxyToBackend({
    path: "/schema-generator/test",
    method: "POST",
    body,
    timeoutMs: 120_000,
  });
}
