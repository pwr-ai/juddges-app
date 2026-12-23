'use client';

import React from 'react';
import { RefreshCw } from 'lucide-react';
import { ErrorDetails, ErrorPanel } from './ErrorPanel';
import { Button } from '@/components/ui/button';
import { logger } from "@/lib/logger";
import { track } from '@/lib/analytics/track';

interface ErrorBoundaryProps {
 children: React.ReactNode;
 fallback?: React.ComponentType<{ error: Error; reset: () => void }>;
 onError?: (error: Error, errorInfo: React.ErrorInfo) => void;
}

interface ErrorBoundaryState {
 hasError: boolean;
 error: Error | null;
}

/**
 * Global Error Boundary Component
 *
 * Catches React errors in the component tree and displays a fallback UI.
 * Features:
 * - Custom fallback components per use case
 * - Error logging to console and optional error tracking service
 * - Reset functionality to recover from errors
 * - Development-friendly error details
 *
 * @example
 * ```tsx
 * <ErrorBoundary>
 * <YourComponent />
 * </ErrorBoundary>
 * ```
 *
 * @example Custom fallback
 * ```tsx
 * <ErrorBoundary fallback={CustomErrorFallback}>
 * <YourComponent />
 * </ErrorBoundary>
 * ```
 */
export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
 constructor(props: ErrorBoundaryProps) {
 super(props);
 this.state = { hasError: false, error: null };
 }

 static getDerivedStateFromError(error: Error): ErrorBoundaryState {
 // Update state so the next render will show the fallback UI
 return { hasError: true, error };
 }

 componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
 // Log error details to console
 logger.error('Error caught by ErrorBoundary:', error, errorInfo);

 track('error_boundary_triggered', {
 error_name: error.name,
 message: error.message?.slice(0, 200),
 });

 // Call custom error handler if provided
 if (this.props.onError) {
 this.props.onError(error, errorInfo);
 }

 // Log to error tracking service (e.g., Sentry)
 if (typeof window !== 'undefined') {
 // Example: Sentry integration
 // window.Sentry?.captureException(error, {
 // extra: errorInfo,
 // tags: { component: 'ErrorBoundary' }
 // });

 // Example: Custom error tracking
 // analytics.trackError({
 // error: error.message,
 // stack: error.stack,
 // componentStack: errorInfo.componentStack
 // });
 }
 }

 reset = () => {
 this.setState({ hasError: false, error: null });
 };

 render() {
 if (this.state.hasError && this.state.error) {
 // Use custom fallback if provided
 if (this.props.fallback) {
 const FallbackComponent = this.props.fallback;
 return <FallbackComponent error={this.state.error} reset={this.reset} />;
 }

 // Otherwise use default fallback
 return <DefaultErrorFallback error={this.state.error} reset={this.reset} />;
 }

 return this.props.children;
 }
}

/**
 * Default Error Fallback Component
 *
 * Displays a user-friendly error message with recovery options.
 * Shows error details in development mode.
 */
function DefaultErrorFallback({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <ErrorPanel
      as="h2"
      title="Something went wrong"
      message={error.message || 'An unexpected error stopped this view from rendering.'}
      actions={
        <>
          <Button onClick={reset}>
            <RefreshCw aria-hidden />
            Try again
          </Button>
          <Button variant="outline" onClick={() => window.location.href = '/'}>
            Go home
          </Button>
        </>
      }
    >
      {process.env.NODE_ENV === 'development' && <ErrorDetails error={error} />}
    </ErrorPanel>
  );
}
