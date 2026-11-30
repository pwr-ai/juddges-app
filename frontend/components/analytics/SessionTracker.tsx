"use client";

import { useEffect } from "react";

import { startSessionTracking } from "@/lib/analytics/session";

/** Emits session_started / return_session_started / session_ended. Renders nothing. */
export function SessionTracker(): null {
  useEffect(() => startSessionTracking(), []);
  return null;
}
