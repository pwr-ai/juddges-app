'use client'

import { cn } from '@/lib/utils'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { AuthHeading, AUTH_LINK } from '@/components/layouts/AuthFrame'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { track } from '@/lib/analytics/track'
import { Loader2 } from 'lucide-react'
import { useOptionalTranslation } from '@/contexts/LanguageContext'

export function SignUpForm({ className, ...props }: React.ComponentPropsWithoutRef<'div'>): React.ReactElement {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [repeatPassword, setRepeatPassword] = useState('')
  const [inviteCode, setInviteCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [emailError, setEmailError] = useState<string | null>(null)
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [repeatPasswordError, setRepeatPasswordError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const router = useRouter()
  const { t } = useOptionalTranslation()

  useEffect(() => {
    track('auth_signup_started')
  }, [])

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

  const validatePassword = (value: string): boolean => {
    if (!value) {
      setPasswordError(t('auth.passwordRequired'))
      return false
    }
    if (value.length < 12) {
      setPasswordError(t('auth.passwordMinLength', { min: 12 }))
      return false
    }
    setPasswordError(null)
    return true
  }

  const validateRepeatPassword = (value: string, original: string): boolean => {
    if (!value) {
      setRepeatPasswordError(t('auth.repeatPasswordRequired'))
      return false
    }
    if (value !== original) {
      setRepeatPasswordError(t('auth.passwordsDoNotMatch'))
      return false
    }
    setRepeatPasswordError(null)
    return true
  }

  const handleSignUp = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    const supabase = createClient()
    setIsLoading(true)
    setError(null)

    // Validate on submit as well as on blur, so each message stays attached to
    // the field that produced it instead of a single generic form-level line.
    const emailValid = validateEmail(email)
    const passwordValid = validatePassword(password)
    const repeatValid = validateRepeatPassword(repeatPassword, password)
    if (!emailValid || !passwordValid || !repeatValid) {
      setIsLoading(false)
      return
    }

    try {
      const response = await fetch('/api/auth/redeem-invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: inviteCode, email, password }),
      })

      if (!response.ok) {
        // A 429 can come from either the per-email limiter (which has a
        // detail.message) or the slowapi decorator's own handler (which
        // returns {"error": "..."} with no detail at all) — check the
        // status before falling back to the body shape, so a rate-limited
        // invitee is told to wait rather than that their code is bad.
        if (response.status === 429) {
          setError(t('auth.tooManyAttempts'))
          return
        }
        const body = await response.json()
        setError(body?.detail?.message ?? t('auth.registrationFailed'))
        return
      }

      // The account exists and is confirmed; sign in immediately.
      const { error: signInError } = await supabase.auth.signInWithPassword({ email, password })
      if (signInError) {
        router.push('/auth/login')
        return
      }
      router.push('/')
    } catch (error: unknown) {
      setError(error instanceof Error ? error.message : t('auth.genericError'))
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className={cn('flex flex-col', className)} {...props}>
      <AuthHeading title={t('auth.register')} description={t('auth.createNewAccount')} />

      <form onSubmit={handleSignUp} className="space-y-5">
        <div className="space-y-2">
          <Label htmlFor="invite-code">{t('auth.inviteCode')}</Label>
          <Input
            id="invite-code"
            name="invite-code"
            type="text"
            autoComplete="off"
            spellCheck={false}
            required
            value={inviteCode}
            onChange={(event) => setInviteCode(event.target.value)}
            disabled={isLoading}
            className="h-10 font-mono"
          />
        </div>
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
            disabled={isLoading}
            className="h-10"
            aria-invalid={!!emailError}
            aria-describedby={emailError ? 'signup-email-error' : undefined}
          />
          {emailError && (
            <p id="signup-email-error" role="alert" className="text-sm text-destructive">
              {emailError}
            </p>
          )}
        </div>
        <div className="space-y-2">
          <Label htmlFor="password">{t('auth.password')}</Label>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            required
            value={password}
            onChange={(e) => {
              setPassword(e.target.value)
              if (passwordError) setPasswordError(null)
            }}
            onBlur={(e) => validatePassword(e.target.value)}
            disabled={isLoading}
            className="h-10"
            aria-invalid={!!passwordError}
            aria-describedby={passwordError ? 'signup-password-error' : undefined}
          />
          {passwordError && (
            <p id="signup-password-error" role="alert" className="text-sm text-destructive">
              {passwordError}
            </p>
          )}
        </div>
        <div className="space-y-2">
          <Label htmlFor="repeat-password">{t('auth.confirmPassword')}</Label>
          <Input
            id="repeat-password"
            name="repeat-password"
            type="password"
            autoComplete="new-password"
            required
            value={repeatPassword}
            onChange={(e) => {
              setRepeatPassword(e.target.value)
              if (repeatPasswordError) setRepeatPasswordError(null)
            }}
            onBlur={(e) => validateRepeatPassword(e.target.value, password)}
            disabled={isLoading}
            className="h-10"
            aria-invalid={!!repeatPasswordError}
            aria-describedby={repeatPasswordError ? 'signup-repeat-password-error' : undefined}
          />
          {repeatPasswordError && (
            <p id="signup-repeat-password-error" role="alert" className="text-sm text-destructive">
              {repeatPasswordError}
            </p>
          )}
        </div>

        {error && (
          <p
            id="signup-form-error"
            role="alert"
            aria-live="assertive"
            className="rounded-md border border-destructive/30 bg-card px-3 py-2.5 text-sm text-destructive"
          >
            {error}
          </p>
        )}
        <Button
          type="submit"
          size="lg"
          className="w-full"
          disabled={isLoading}
          aria-label={isLoading ? t('auth.creatingAccount') : t('auth.register')}
        >
          {isLoading && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {isLoading ? t('auth.creatingAccount') : t('auth.register')}
        </Button>
      </form>

      <p className="mt-6 text-sm text-ink-soft">
        {t('auth.haveAccount')}{' '}
        <Link href="/auth/login" className={AUTH_LINK}>
          {t('auth.login')}
        </Link>
      </p>

      <p className="mt-4 text-xs leading-5 text-ink-muted">
        {t('auth.agreeToTerms')}{' '}
        <Link href="/terms" className="underline underline-offset-4 hover:text-foreground">
          {t('auth.termsOfService')}
        </Link>
        {' '}{t('auth.and')}{' '}
        <Link href="/privacy" className="underline underline-offset-4 hover:text-foreground">
          {t('auth.privacyPolicy')}
        </Link>
      </p>
    </div>
  )
}
