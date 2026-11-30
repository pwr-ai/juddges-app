import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export type DeletionRequestStatus = "pending" | "in_progress" | "completed" | "failed";
export type DeletionStatusFilter = DeletionRequestStatus | "all";

export interface AdminDeletionRequest {
  id: string;
  user_id: string;
  request_type: "full_deletion" | "partial_deletion" | "anonymization";
  data_types: string[];
  status: DeletionRequestStatus;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
  processed_by: string | null;
  deletion_summary: Record<string, string> | null;
  error_message: string | null;
}

export interface AdminDeletionRequestList {
  requests: AdminDeletionRequest[];
  total: number;
}

const QUERY_KEY = ["admin", "data-deletion-requests"] as const;

/** Erasure requests, oldest first. Defaults to the operator's pending queue. */
export function useAdminDeletionRequests(status: DeletionStatusFilter = "pending") {
  return useQuery({
    queryKey: [...QUERY_KEY, status],
    queryFn: async (): Promise<AdminDeletionRequestList> => {
      const res = await fetch(`/api/admin/data-deletion-requests?status=${status}`, {
        headers: { Accept: "application/json" },
      });
      if (!res.ok) throw new Error(`Admin API error: ${res.status}`);
      return res.json();
    },
    staleTime: 15_000,
  });
}

/** Carry out one request. Irreversible; callers must confirm first. */
export function useProcessDeletionRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (requestId: string) => {
      const res = await fetch(
        `/api/admin/data-deletion-requests/${encodeURIComponent(requestId)}/process`,
        { method: "POST", headers: { Accept: "application/json" } },
      );
      if (!res.ok) throw new Error(`Admin API error: ${res.status}`);
      return res.json();
    },
    // A failed attempt also changes the row (status -> failed), so refresh either way.
    onSettled: () => queryClient.invalidateQueries({ queryKey: QUERY_KEY }),
  });
}
