"use client";

import { useEffect, useRef } from "react";

import { flush, track } from "@/lib/analytics/track";

/** `chat_started` (first message of a conversation) + `chat_message_sent`. */
export function trackChatMessageSent(
  isFirstMessage: boolean,
  messageLength: number
): void {
  if (isFirstMessage) track("chat_started");
  track("chat_message_sent", { message_length: messageLength });
}

/**
 * `chat_abandoned_midstream`: the user left (route change/unmount or page
 * hide) while a response was still streaming. Completion or an explicit stop
 * flips `isStreaming` to false first, so those never count.
 */
export function useChatAbandonTracking(isStreaming: boolean): void {
  const streaming = useRef(false);
  const startedAt = useRef(0);

  useEffect(() => {
    if (isStreaming && !streaming.current) startedAt.current = Date.now();
    streaming.current = isStreaming;
  }, [isStreaming]);

  useEffect(() => {
    const fire = (): void => {
      if (!streaming.current) return;
      streaming.current = false;
      track("chat_abandoned_midstream", {
        elapsed_ms: Date.now() - startedAt.current,
      });
    };
    const onPageHide = (): void => {
      fire();
      flush();
    };
    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      fire();
      flush();
    };
  }, []);
}
