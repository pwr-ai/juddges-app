import React from 'react';
import Link from 'next/link';

export function AuthRequiredAIActionsNotice({
  message,
}: {
  message: string;
}): React.JSX.Element {
  return (
    <p className="text-sm leading-6 text-ink-soft">
      {message}{' '}
      <Link href="/auth/login" className="font-medium text-primary underline underline-offset-4 hover:no-underline">
        Sign in
      </Link>{' '}
      to use AI analysis on this judgment.
    </p>
  );
}
