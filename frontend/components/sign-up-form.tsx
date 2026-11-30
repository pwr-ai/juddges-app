'use client'

import { cn } from '@/lib/utils'
import { createClient } from '@/lib/supabase/client'
import { VariantButton, LightCard } from '@/lib/styles/components'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Logo } from '@/components/ui/logo'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { track } from '@/lib/analytics/track'
import { Loader2, UserPlus } from 'lucide-react'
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
    <div className={cn('flex flex-col gap-6', className)} {...props}>
      {/* Logo */}
      <div className="flex justify-center mb-2">
        <Logo size="lg" />
      </div>

      <LightCard padding="lg">
        <div className="mb-6">
          <h2 className="text-2xl font-bold mb-2">{t('auth.register')}</h2>
          <p className="text-sm text-muted-foreground">{t('auth.createNewAccount')}</p>
        </div>

        <form onSubmit={handleSignUp}>
          <div className="flex flex-col gap-5">
              <div className="grid gap-2">
                <Label htmlFor="invite-code" className="text-sm font-medium">{t('auth.inviteCode')}</Label>
                <Input
                  id="invite-code"
                  name="invite-code"
                  type="text"
                  required
                  value={inviteCode}
                  onChange={(event) => setInviteCode(event.target.value)}
                  disabled={isLoading}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="email" className="text-sm font-medium">{t('auth.email')}</Label>
                <Input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="m@example.com"
                  required
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value)
                    if (emailError) setEmailError(null)
                  }}
                  onBlur={(e) => validateEmail(e.target.value)}
                  disabled={isLoading}
                  aria-invalid={!!emailError}
                  aria-describedby={emailError ? 'signup-email-error' : undefined}
                />
                {emailError && (
                  <p id="signup-email-error" role="alert" className="text-sm text-destructive">
                    {emailError}
                  </p>
                )}
              </div>
              <div className="grid gap-2">
                <Label htmlFor="password" className="text-sm font-medium">{t('auth.password')}</Label>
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
                  aria-invalid={!!passwordError}
                  aria-describedby={passwordError ? 'signup-password-error' : undefined}
                />
                {passwordError && (
                  <p id="signup-password-error" role="alert" className="text-sm text-destructive">
                    {passwordError}
                  </p>
                )}
              </div>
              <div className="grid gap-2">
                <Label htmlFor="repeat-password" className="text-sm font-medium">{t('auth.confirmPassword')}</Label>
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
                  aria-invalid={!!repeatPasswordError}
                  aria-describedby={
                    repeatPasswordError ? 'signup-repeat-password-error' : undefined
                  }
                />
                {repeatPasswordError && (
                  <p
                    id="signup-repeat-password-error"
                    role="alert"
                    className="text-sm text-destructive"
                  >
                    {repeatPasswordError}
                  </p>
                )}
              </div>

              {error && (
                <p
                  id="signup-form-error"
                  role="alert"
                  aria-live="assertive"
                  className="text-sm text-destructive"
                >
                  {error}
                </p>
              )}
              <VariantButton intent="primary"
                type="submit"
                className="w-full"
                disabled={isLoading}
                icon={isLoading ? undefined : UserPlus}
                size="md"
                aria-label={isLoading ? t('auth.creatingAccount') : t('auth.register')}
              >
                {isLoading ? (
                  <span className="flex items-center gap-2">
                    <Loader2 className="size-4 animate-spin" />
                    <span>{t('auth.creatingAccount')}</span>
                  </span>
                ) : (
                  <span>{t('auth.register')}</span>
                )}
              </VariantButton>
            </div>
            <div className="mt-4 text-center text-sm">
              {t('auth.haveAccount')}{' '}
              <Link
                href="/auth/login"
                className="inline-flex min-h-6 items-center underline underline-offset-4"
              >
                {t('auth.login')}
              </Link>
            </div>
          </form>
      </LightCard>

      {/* Terms and Privacy - Outside the card */}
      <div className="text-center text-xs text-muted-foreground">
        {t('auth.agreeToTerms')}{' '}
        <Link
          href="/terms"
          className="inline-flex min-h-6 items-center text-primary underline underline-offset-4"
        >
          {t('auth.termsOfService')}
        </Link>
        {' '}{t('auth.and')}{' '}
        <Link
          href="/privacy"
          className="inline-flex min-h-6 items-center text-primary underline underline-offset-4"
        >
          {t('auth.privacyPolicy')}
        </Link>
      </div>
    </div>
  )
}
