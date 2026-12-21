"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";

export default function useCurrentUserImage() {
  const { user } = useAuth();
  const [imageSrc, setImageSrc] = useState<string | null>(null);

  useEffect(() => {
    // Only a real profile picture from the auth provider; otherwise the avatar
    // shows initials. Generated identicons added random colour to the chrome.
    const url = user?.user_metadata?.avatar_url ?? user?.user_metadata?.picture;
    setImageSrc(typeof url === "string" && url ? url : null);
  }, [user]);

  return imageSrc;
}
