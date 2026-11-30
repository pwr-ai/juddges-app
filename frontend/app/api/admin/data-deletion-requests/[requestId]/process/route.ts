import { NextRequest, NextResponse } from 'next/server';

import { proxyAdminRequest } from '../../../_proxy';

/**
 * Carry out one erasure request. Always an explicit operator action: the
 * backend never processes a request on submit.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ requestId: string }> },
): Promise<NextResponse> {
  const { requestId } = await params;
  return proxyAdminRequest(
    request,
    `/api/admin/data-deletion-requests/${encodeURIComponent(requestId)}/process`,
    'POST',
  );
}
