'use client';

import { ErrorBoundary } from './ErrorBoundary';
import { ErrorDetails } from './ErrorPanel';
import { Search, AlertCircle } from 'lucide-react';
import { EmptyState } from '@/components/ui/empty-state';
import { Button } from '@/components/ui/button';
/**
 * Search Error Fallback Component
 *
 * Specialized error UI for search functionality.
 * Provides context-specific recovery options.
 */
function SearchErrorFallback({ error, reset }: { error: Error; reset: () => void }) {
 // Check if it's a network error
 const isNetworkError =
 error.message.includes('fetch') ||
 error.message.includes('network') ||
 error.message.includes('Failed to fetch');

 // Check if it's a timeout error
 const isTimeoutError = error.message.includes('timeout') || error.message.includes('aborted');

 return (
 <div className="p-8">
 <EmptyState
 icon={<AlertCircle />}
 title={
 isNetworkError
 ? 'Connection issue'
 : isTimeoutError
 ? 'Search took too long'
 : 'Search temporarily unavailable'
 }
 description={
 isNetworkError
 ? "Can't reach the search service. Check your internet connection and try again."
 : isTimeoutError
 ? "The search ran out of time. Try simplifying your query or using more specific terms."
 : "The results didn't load. This is usually temporary, so try again."
 }
 action={{ label: 'Retry search', onClick: reset }}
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
 * Search Error Boundary
 *
 * Wraps search components to catch and handle search-specific errors.
 * Provides user-friendly error messages and recovery options.
 *
 * @example
 * ```tsx
 * <SearchErrorBoundary>
 * <SearchResults />
 * </SearchErrorBoundary>
 * ```
 */
export function SearchErrorBoundary({ children }: { children: React.ReactNode }) {
 return (
 <ErrorBoundary
 fallback={SearchErrorFallback}
 onError={(error, errorInfo) => {
 // Log search-specific errors with context
 // eslint-disable-next-line no-console
 console.error('Search error:', {
 error: error.message,
 stack: error.stack,
 componentStack: errorInfo.componentStack,
 timestamp: new Date().toISOString(),
 });

 // Track search errors for analytics
 if (typeof window !== 'undefined') {
 // Example: Track to analytics
 // analytics.track('search_error', {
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
