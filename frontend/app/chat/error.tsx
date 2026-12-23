"use client";

import { useEffect } from "react";
import { MessageSquare } from "lucide-react";
import { useRouter } from "next/navigation";
import logger from "@/lib/logger";
import { ErrorCard } from "@/lib/styles/components";

interface ErrorProps {
 error: Error & { digest?: string };
 reset: () => void;
}

export default function ChatError({ error, reset }: ErrorProps): React.JSX.Element {
 const router = useRouter();
 const errorLogger = logger.child("ChatErrorBoundary");

 useEffect(() => {
 errorLogger.error("Chat page error caught", error, {
 digest: error.digest,
 message: error.message,
 stack: error.stack,
 });
 }, [error, errorLogger]);

 return (
 <div className="min-h-full flex items-center justify-center px-4 py-16">
 <div className="w-full max-w-2xl">
 <ErrorCard
 title="The chat stopped working"
 message="Something went wrong in the chat. Your saved conversations are not affected."
 onRetry={reset}
 retryLabel="Reload chat"
 secondaryAction={{
 label: "New chat",
 onClick: () => router.push("/chat"),
 icon: MessageSquare,
 }}
 className="p-8 md:p-12"
 >
 {process.env.NODE_ENV === "development"&& (
 <div className="mx-auto max-w-md rounded-md border-l-2 border-l-destructive bg-muted p-4 text-left">
 <p className="text-sm font-mono text-destructive break-all">
 {error.message}
 </p>
 {error.digest && (
 <p className="mt-2 text-xs text-ink-muted">
 Error ID <span className="font-mono">{error.digest}</span>
 </p>
 )}
 </div>
 )}
 </ErrorCard>
 <p className="mt-4 text-center text-sm text-ink-muted">
 If it keeps happening, clear the browser cache or contact support.
 </p>
 </div>
 </div>
 );
}
