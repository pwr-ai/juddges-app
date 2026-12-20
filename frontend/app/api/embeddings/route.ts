import { NextRequest, NextResponse } from "next/server";

import { getBackendUrl } from "@/app/api/utils/backend-url";
import { logger } from "@/lib/logger";
import { createClient } from "@/lib/supabase/server";
import { rateLimitIdentity } from "@/app/api/utils/rate-limit-identity";

const routeLogger = logger.child("embeddings-api");
const REQUEST_TIMEOUT_MS = 10_000;
// Read-only: the embedding model is fixed at deploy time (EMBEDDING_MODEL_ID).
// There is no switch or test action -- stored vectors are vector(1024) BGE-M3,
// so a runtime model change would silently break semantic search.
const GET_ENDPOINTS = {
  models: "/embeddings/models",
  "models/active": "/embeddings/models/active",
} as const;
const FORWARDED_RESPONSE_HEADERS = [
  "content-type",
  "content-language",
  "retry-after",
  "www-authenticate",
  "x-ratelimit-limit",
  "x-ratelimit-remaining",
  "x-ratelimit-reset",
] as const;

type VerifiedCaller = {
  accessToken: string;
  userId: string;
};

async function verifyCaller(): Promise<VerifiedCaller | NextResponse> {
  const supabase = await createClient();
  const { data: sessionData, error: sessionError } =
    await supabase.auth.getSession();
  const accessToken = sessionData.session?.access_token;
  if (sessionError || !accessToken) {
    return NextResponse.json(
      { detail: "Session expired" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  // Verify the exact token that will be forwarded; getSession() alone only
  // reads local cookie state and is not an authentication boundary.
  const { data: userData, error: userError } =
    await supabase.auth.getUser(accessToken);
  if (userError || !userData.user) {
    return NextResponse.json(
      { detail: "Authentication required" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  return { accessToken, userId: userData.user.id };
}

function invalidSelector(): NextResponse {
  return NextResponse.json(
    { detail: "Invalid embeddings endpoint" },
    { status: 400, headers: { "Cache-Control": "no-store" } },
  );
}

async function proxyRequest(
  request: NextRequest,
  backendPath: string,
  caller: VerifiedCaller,
): Promise<NextResponse> {
  const apiKey = process.env.BACKEND_API_KEY;
  if (!apiKey) {
    routeLogger.error("BACKEND_API_KEY is not configured");
    return NextResponse.json(
      { detail: "Embeddings API is not configured" },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const requestHeaders: Record<string, string> = {
      Accept: request.headers.get("accept") ?? "application/json",
      Authorization: `Bearer ${caller.accessToken}`,
      "X-API-Key": apiKey,
      "X-RateLimit-Identity": rateLimitIdentity(caller.userId),
    };
    const backendUrl = getBackendUrl().replace(/\/$/, "");
    const upstream = await fetch(`${backendUrl}${backendPath}`, {
      method: "GET",
      headers: requestHeaders,
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const responseHeaders = new Headers({ "Cache-Control": "no-store" });
    for (const header of FORWARDED_RESPONSE_HEADERS) {
      const value = upstream.headers.get(header);
      if (value) responseHeaders.set(header, value);
    }

    return new NextResponse(await upstream.arrayBuffer(), {
      status: upstream.status,
      headers: responseHeaders,
    });
  } catch (error) {
    routeLogger.error("Embeddings API proxy request failed", error, {
      path: request.nextUrl.pathname,
    });
    return NextResponse.json(
      { detail: "Embeddings API is unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const endpoint = request.nextUrl.searchParams.get("endpoint");
  if (!endpoint || !Object.hasOwn(GET_ENDPOINTS, endpoint)) {
    return invalidSelector();
  }

  const caller = await verifyCaller();
  if (caller instanceof NextResponse) return caller;

  return proxyRequest(
    request,
    GET_ENDPOINTS[endpoint as keyof typeof GET_ENDPOINTS],
    caller,
  );
}
