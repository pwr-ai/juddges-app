import { NextResponse } from "next/server";
import { createClient } from '@/lib/supabase/server';
import { getBackendUrl } from '@/app/api/utils/backend-url';
import { logger } from "@/lib/logger";
import { rateLimitIdentity } from "@/app/api/utils/rate-limit-identity";

const API_BASE_URL = getBackendUrl();
const API_KEY = process.env.BACKEND_API_KEY as string;

async function getAccessToken(): Promise<{ accessToken: string; userId: string } | null> {
  const supabase = await createClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData?.user) {
    return null;
  }
  const { data: sessionData } = await supabase.auth.getSession();
  const accessToken = sessionData.session?.access_token;
  return accessToken ? { accessToken, userId: userData.user.id } : null;
}

function backendHeaders(accessToken: string, userId: string): HeadersInit {
  return {
    'X-API-Key': API_KEY,
    'Authorization': `Bearer ${accessToken}`,
    'X-RateLimit-Identity': rateLimitIdentity(userId),
    'Content-Type': 'application/json',
  };
}

const NO_STORE = { 'Cache-Control': 'no-store' };

/** The caller's own GDPR erasure requests and their status. */
export async function GET() {
  try {
    const auth = await getAccessToken();
    if (!auth) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    const response = await fetch(`${API_BASE_URL}/api/legal/data-deletion-requests`, {
      headers: backendHeaders(auth.accessToken, auth.userId),
      cache: 'no-store',
    });

    if (!response.ok) {
      logger.error(`Backend API returned error status: ${response.status}`);
      return NextResponse.json(
        { error: "Failed to list data deletion requests" },
        { status: response.status },
      );
    }

    return NextResponse.json(await response.json(), { headers: NO_STORE });
  } catch (error) {
    logger.error("Error in GET data-deletion: ", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/** Record a GDPR erasure request. Nothing is deleted until an operator processes it. */
export async function POST(request: Request) {
  try {
    const auth = await getAccessToken();
    if (!auth) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    const body = await request.text();
    const response = await fetch(`${API_BASE_URL}/api/legal/data-deletion`, {
      method: 'POST',
      headers: backendHeaders(auth.accessToken, auth.userId),
      body,
    });

    if (!response.ok) {
      logger.error(`Backend API returned error status: ${response.status}`);
      return NextResponse.json(
        { error: "Failed to submit data deletion request" },
        { status: response.status },
      );
    }

    return NextResponse.json(await response.json(), { status: response.status, headers: NO_STORE });
  } catch (error) {
    logger.error("Error in POST data-deletion: ", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
