'use client'

import { cn } from '@/lib/utils'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import Link from 'next/link'
import { Loader2 } from 'lucide-react'
import { AuthHeading, AUTH_LINK } from '@/components/layouts/AuthFrame'
import { useState } from 'react'
import { useOptionalTranslation } from '@/contexts/LanguageContext'

export function ForgotPasswordForm({ className, ...props }: React.ComponentPropsWithoutRef<'div'>) {
  const { t } = useOptionalTranslation()
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [emailError, setEmailError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)
  const [isLoading, setIsLoading] = useState(false)

  const validateEmail = (value: string): boolean => {
    if (!value) {
      setEmailError(t('auth.emailRequired'))
      return false
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      setEmailError(t('auth.emailInvalid'))
      return false
    }
    setEmailError(null)
    return true
  }

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault()
    const supabase = createClient()
    setIsLoading(true)
    setError(null)

    // Report a malformed address next to the field instead of waiting for the
    // API to answer with a generic form-level message.
    if (!validateEmail(email)) {
      setIsLoading(false)
      return
    }

    try {
      // The url which will be included in the email. This URL needs to be configured in your redirect URLs in the Supabase dashboard at https://supabase.com/dashboard/project/_/auth/url-configuration
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/auth/update-password`,
      })
      if (error) throw error
      setSuccess(true)
    } catch (error: unknown) {
      setError(error instanceof Error ? error.message : t('auth.genericError'))
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className={cn('flex flex-col', className)} {...props}>
      {success ? (
        <div role="status">
          <AuthHeading title={t('auth.checkYourEmail')} description={t('auth.passwordResetSent')} />
          <p className="text-sm leading-6 text-ink-soft">{t('auth.passwordResetNotice')}</p>
        </div>
      ) : (
        <>
          <AuthHeading title={t('auth.resetPassword')} description={t('auth.resetPrompt')} />
          <form onSubmit={handleForgotPassword} className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="email">{t('auth.email')}</Label>
              <Input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                placeholder="name@example.com"
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value)
                  if (emailError) setEmailError(null)
                }}
                onBlur={(e) => validateEmail(e.target.value)}
                className="h-10"
                aria-invalid={!!emailError}
                aria-describedby={emailError ? 'forgot-email-error' : undefined}
              />
              {emailError && (
                <p id="forgot-email-error" role="alert" className="text-sm text-destructive">
                  {emailError}
                </p>
              )}
            </div>
            {error && (
              <p
                id="forgot-form-error"
                role="alert"
                aria-live="assertive"
                className="rounded-md border border-destructive/30 bg-card px-3 py-2.5 text-sm text-destructive"
              >
                {error}
              </p>
            )}
            <Button type="submit" size="lg" className="w-full" disabled={isLoading}>
              {isLoading && <Loader2 className="size-4 animate-spin" aria-hidden />}
              {isLoading ? t('auth.sending') : t('auth.sendResetEmail')}
            </Button>
          </form>
        </>
      )}
      <p className="mt-6 text-sm text-ink-soft">
        {t('auth.haveAccount')}{' '}
        <Link href="/auth/login" className={AUTH_LINK}>
          {t('auth.login')}
        </Link>
      </p>
    </div>
  )
}
