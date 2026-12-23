import { NextResponse } from "next/server";
import { createClient } from '@/lib/supabase/server';
import { getBackendUrl } from '@/app/api/utils/backend-url';
import { logger } from "@/lib/logger";
import { rateLimitIdentity } from "@/app/api/utils/rate-limit-identity";

const API_BASE_URL = getBackendUrl();
const API_KEY = process.env.BACKEND_API_KEY as string;

/**
 * GET /api/mcp-usage -> backend GET /mcp/usage.
 *
 * The caller's MCP plan, today/month against its limits, and the last 30
 * days by day, tool and key. Like /api/mcp-keys, the backend authenticates
 * the user's Supabase JWT; an MCP key never reaches this route.
 */
export async function GET() {
  try {
    const supabase = await createClient();
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError || !userData?.user) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }
    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token;
    if (!accessToken) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    const response = await fetch(`${API_BASE_URL}/mcp/usage`, {
      headers: {
        'X-API-Key': API_KEY,
        'Authorization': `Bearer ${accessToken}`,
        'X-RateLimit-Identity': rateLimitIdentity(userData.user.id),
      },
    });

    if (!response.ok) {
      logger.error(`Backend API returned error status: ${response.status}`);
      return NextResponse.json(
        { error: "Failed to load MCP usage" },
        { status: response.status }
      );
    }

    return NextResponse.json(await response.json());
  } catch (error) {
    logger.error("Error in GET mcp-usage: ", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
