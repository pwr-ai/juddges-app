import { NextRequest, NextResponse } from "next/server";

import { proxyToBackend } from "@/app/api/utils/backend-proxy";

/** POST /api/collections/from-filter → backend POST /collections/from-filter (Foundation). */
export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  return proxyToBackend({ path: "/collections/from-filter", method: "POST", body });
}
