"use client";

import { useAuth } from "@/contexts/AuthContext";

export default function useCurrentUserImage() {
  const { user } = useAuth();

  if (!user || !user.email) {
    return null;
  }

  // Use the user's email to generate a random avatar
  const hash = encodeURIComponent(user.email);
  return `https://api.dicebear.com/7.x/identicon/svg?seed=${hash}`;
}
