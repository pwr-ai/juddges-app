"use client";

import { useAuth } from "@/contexts/AuthContext";

export default function useCurrentUserName() {
  const { user } = useAuth();

  return user?.email || null;
}
