'use client';

import { ErrorBoundary } from './ErrorBoundary';
import { ErrorDetails } from './ErrorPanel';
import { MessageCircle, AlertCircle } from 'lucide-react';
import { EmptyState } from '@/components/ui/empty-state';
import { logger } from "@/lib/logger";

/**
 * Chat Error Fallback Component
 *
 * Specialized error UI for chat functionality.
 * Provides context-specific recovery options.
 */
function ChatErrorFallback({ error, reset }: { error: Error; reset: () => void }) {
 // Check for specific error types
 const isStreamError =
 error.message.includes('stream') ||
 error.message.includes('SSE') ||
 error.message.includes('EventSource');

 const isRateLimitError =
 error.message.includes('rate limit') ||
 error.message.includes('429') ||
 error.message.includes('too many requests');

 const isAuthError =
 error.message.includes('unauthorized') ||
 error.message.includes('401') ||
 error.message.includes('authentication');

 return (
 <div className="p-8">
 <EmptyState
 icon={<AlertCircle />}
 title={
 isAuthError
 ? 'Sign in to use the chat'
 : isRateLimitError
 ? 'Too many messages'
 : isStreamError
 ? 'The answer stopped streaming'
 : 'Chat is unavailable'
 }
 description={
 isAuthError
 ? 'Your session has ended. Sign in again to continue.'
 : isRateLimitError
 ? "Wait a moment before you send another message."
 : isStreamError
 ? "Send your message again."
 : "The chat didn't load. This is usually temporary, so try again."
 }
 action={
 isAuthError
 ? { label: 'Sign in', onClick: () => (window.location.href = '/auth/login') }
 : isRateLimitError
 ? undefined // No action for rate limit - user needs to wait
 : { label: 'Retry', onClick: reset }
 }
 />

 {process.env.NODE_ENV === 'development' && (
 <div className="mx-auto mt-4 max-w-2xl">
 <ErrorDetails error={error} label="Error details (development only)" />
 </div>
 )}
 </div>
 );
}

/**
 * Chat Error Boundary
 *
 * Wraps chat components to catch and handle chat-specific errors.
 * Provides user-friendly error messages and recovery options.
 *
 * @example
 * ```tsx
 * <ChatErrorBoundary>
 * <ChatInterface />
 * </ChatErrorBoundary>
 * ```
 */
export function ChatErrorBoundary({ children }: { children: React.ReactNode }) {
 return (
 <ErrorBoundary
 fallback={ChatErrorFallback}
 onError={(error, errorInfo) => {
 // Log chat-specific errors with context
 logger.error('Chat error:', {
 error: error.message,
 stack: error.stack,
 componentStack: errorInfo.componentStack,
 timestamp: new Date().toISOString(),
 });

 // Track chat errors for analytics
 if (typeof window !== 'undefined') {
 // Example: Track to analytics
 // analytics.track('chat_error', {
 // error_message: error.message,
 // error_type: error.name,
 // });
 }
 }}
 >
 {children}
 </ErrorBoundary>
 );
}
