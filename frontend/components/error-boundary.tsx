'use client';

import { Component, ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import logger from '@/lib/logger';
import { AppError, ErrorCode } from '@/lib/errors';

const errorLogger = logger.child('ErrorBoundary');

interface Props {
 children: ReactNode;
 fallback?: (error: Error, reset: () => void) => ReactNode;
 onError?: (error: Error, errorInfo: React.ErrorInfo) => void;
}

interface State {
 hasError: boolean;
 error?: Error;
}

/**
 * Error Boundary component to catch and handle React component errors.
 *
 * Usage:
 * ```tsx
 * <ErrorBoundary>
 * <MyComponent />
 * </ErrorBoundary>
 * ```
 *
 * With custom fallback:
 * ```tsx
 * <ErrorBoundary fallback={(error, reset) => (
 * <CustomErrorDisplay error={error} onRetry={reset} />
 * )}>
 * <MyComponent />
 * </ErrorBoundary>
 * ```
 */
export class ErrorBoundary extends Component<Props, State> {
 constructor(props: Props) {
 super(props);
 this.state = { hasError: false };
 }

 static getDerivedStateFromError(error: Error): State {
 return { hasError: true, error };
 }

 componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
 // Log to our logger
 errorLogger.error('Component error caught', error, {
 componentStack: errorInfo.componentStack,
 errorType: error.constructor.name
 });

 // Call custom error handler if provided
 this.props.onError?.(error, errorInfo);
 }

 reset = (): void => {
 this.setState({ hasError: false, error: undefined });
 };

 render(): ReactNode {
 if (this.state.hasError && this.state.error) {
 // Use custom fallback if provided
 if (this.props.fallback) {
 return this.props.fallback(this.state.error, this.reset);
 }

 // Default fallback UI
 return (
 <div role="alert" className="flex min-h-[400px] items-center justify-center p-8">
 <div className="w-full max-w-md rounded-lg border border-border bg-card p-6">
 <div className="flex items-start gap-3">
 <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0 text-destructive" />
 <div className="min-w-0 flex-1">
 <h3 className="font-sans text-sm font-medium tracking-normal text-foreground">
 Something went wrong
 </h3>
 <p className="mt-1 text-sm leading-6 text-ink-soft">
 {this.state.error instanceof AppError
 ? this.state.error.message
 : 'This part of the page stopped working. Try again.'}
 </p>
 <button
 type="button"
 onClick={this.reset}
 className="mt-4 inline-flex h-8 items-center rounded-md border border-input bg-card px-3 text-sm font-medium text-foreground transition-[background-color,transform] duration-150 hover:bg-muted active:scale-[0.98] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
 >
 Try again
 </button>
 </div>
 </div>
 </div>
 </div>
 );
 }

 return this.props.children;
 }
}
