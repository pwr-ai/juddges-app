'use client'

import { cn } from '@/lib/utils'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { AuthBrand, AuthFrame, AuthHeading, AUTH_LINK } from '@/components/layouts/AuthFrame'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useState } from 'react'
import logger from '@/lib/logger'
import { sanitizeNextPath } from '@/lib/auth/next-path'
import { useOptionalTranslation } from '@/contexts/LanguageContext'
import {
  AlertCircle,
  ArrowRight,
  FileJson,
  FolderOpen,
  Loader2,
  Search,
  ShieldCheck,
} from 'lucide-react'

export function LoginFormEnhanced({
  className,
  ...props
}: React.ComponentPropsWithoutRef<'div'>): React.ReactElement {
  const pageLogger = logger.child('LoginFormEnhanced')
  const { t } = useOptionalTranslation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [rememberMe, setRememberMe] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [emailError, setEmailError] = useState<string | null>(null)
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const router = useRouter()
  const searchParams = useSearchParams()
  const nextPath = sanitizeNextPath(searchParams?.get('next'))

  pageLogger.info('LoginFormEnhanced component mounted')

  const validateEmail = (email: string): boolean => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (!email) {
      setEmailError(t('auth.emailRequired'))
      return false
    }
    if (!emailRegex.test(email)) {
      setEmailError(t('auth.emailInvalid'))
      return false
    }
    setEmailError(null)
    return true
  }

  const validatePassword = (password: string): boolean => {
    if (!password) {
      setPasswordError(t('auth.passwordRequired'))
      return false
    }
    setPasswordError(null)
    return true
  }

  // Validate on blur so a bad field is reported before the user submits.
  const handleEmailBlur = (): void => {
    if (email) {
      validateEmail(email)
    }
  }

  const handlePasswordBlur = (): void => {
    validatePassword(password)
  }

  const handleLogin = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    const supabase = createClient()
    setIsLoading(true)
    setError(null)
    setEmailError(null)
    setPasswordError(null)

    // Validate every field before submission so each message lands next to the
    // input that produced it rather than in a single generic form-level line.
    const emailValid = validateEmail(email)
    const passwordValid = validatePassword(password)
    if (!emailValid || !passwordValid) {
      setIsLoading(false)
      return
    }

    pageLogger.info('Login attempt initiated', {
      email,
      hasPassword: !!password,
      passwordLength: password.length,
      rememberMe,
    })

    try {
      const { error, data } = await supabase.auth.signInWithPassword({
        email,
        password,
      })

      if (error) throw error

      pageLogger.info('Login successful', {
        email,
        userId: data.user?.id,
        userEmail: data.user?.email,
        sessionId: data.session?.access_token ? 'present' : 'missing',
      })

      // Required for App Router + @supabase/ssr: refresh() invalidates the
      // RSC cache so Server Components and middleware see the new auth
      // cookies on the next navigation. Without it, router.push() can be
      // served from a pre-login cache and middleware will bounce the user
      // back to /auth/login on the first protected route.
      router.refresh()
      router.push(nextPath)
    } catch (error: unknown) {
      const isInvalidCredentials =
        (error as { code?: string } | null)?.code === 'invalid_credentials' ||
        (error instanceof Error && error.message === 'Invalid login credentials')
      const errorMessage = isInvalidCredentials
        ? t('auth.invalidCredentials')
        : error instanceof Error
          ? error.message
          : t('auth.genericError')
      pageLogger.error('Login failed', error, {
        email,
        errorMessage,
        context: 'handleLogin',
      })
      setError(errorMessage)
    } finally {
      setIsLoading(false)
      pageLogger.debug('Login process completed', { email })
    }
  }

  const features = [
    {
      icon: Search,
      title: t('auth.featureSearchTitle'),
      description: t('auth.featureSearchDescription'),
    },
    {
      icon: FileJson,
      title: t('auth.featureAiTitle'),
      description: t('auth.featureAiDescription'),
    },
    {
      icon: FolderOpen,
      title: t('auth.featureSecureTitle'),
      description: t('auth.featureSecureDescription'),
    },
    {
      icon: ShieldCheck,
      title: t('auth.featureFastTitle'),
      description: t('auth.featureFastDescription'),
    },
  ]

  const aside = (
    <>
      <AuthBrand />
      <div className="my-auto max-w-md space-y-10 py-12">
        <div className="space-y-3">
          <p className="text-2xl font-medium leading-snug text-foreground">
            {t('auth.heroTitle')}
          </p>
          <p className="text-base leading-7 text-ink-soft">
            {t('auth.heroDescription')}
          </p>
        </div>

        <ul className="space-y-5">
          {features.map((feature) => (
            <li key={feature.title} className="flex gap-3">
              <feature.icon className="mt-0.5 size-4 shrink-0 text-ink-muted" aria-hidden />
              <div className="space-y-0.5">
                <p className="text-sm font-medium text-foreground">{feature.title}</p>
                <p className="text-sm leading-6 text-ink-soft">{feature.description}</p>
              </div>
            </li>
          ))}
        </ul>

        <Link
          href="/use-cases"
          className="group inline-flex min-h-8 items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline"
        >
          {t('auth.useCasesTitle')}
          <ArrowRight
            className="size-4 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none"
            aria-hidden
          />
        </Link>
      </div>
      <p className="text-xs text-ink-muted">{t('auth.gdprCompliant')}</p>
    </>
  )

  return (
    <div className={cn('flex w-full', className)} {...props}>
      <AuthFrame aside={aside}>
        <AuthHeading title={t('auth.welcomeBack')} description={t('auth.signInToContinue')} />

        <form onSubmit={handleLogin} className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="email">{t('auth.emailAddress')}</Label>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="name@example.com"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value)
                if (emailError) setEmailError(null)
              }}
              onBlur={handleEmailBlur}
              required
              disabled={isLoading}
              className="h-10"
              aria-invalid={!!emailError}
              aria-describedby={emailError ? 'email-error' : undefined}
            />
            {emailError && (
              <p id="email-error" className="text-sm text-destructive" role="alert">
                {emailError}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="password">{t('auth.password')}</Label>
              {/* Was tabIndex={-1}, which made password recovery unreachable
                  by keyboard. Kept in the tab order with a 24px hit area. */}
              <Link href="/auth/forgot-password" className={cn(AUTH_LINK, 'text-sm font-normal')}>
                {t('auth.forgotPassword')}
              </Link>
            </div>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value)
                if (passwordError) setPasswordError(null)
              }}
              onBlur={handlePasswordBlur}
              required
              disabled={isLoading}
              className="h-10"
              aria-invalid={!!passwordError}
              aria-describedby={passwordError ? 'password-error' : undefined}
            />
            {passwordError && (
              <p id="password-error" className="text-sm text-destructive" role="alert">
                {passwordError}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2">
            <Checkbox
              id="remember"
              name="remember"
              checked={rememberMe}
              onCheckedChange={(checked) => setRememberMe(checked === true)}
              disabled={isLoading}
              // Radix renders the checkbox as a <button>, so keep an explicit
              // name that matches the visible label text verbatim (SC 2.5.3).
              aria-label={t('auth.rememberMe')}
              // The glyph stays 16px; the ::after pseudo-element extends the
              // pointer target to 28px so it clears the 24px WCAG 2.5.8 floor.
              className="relative after:absolute after:-inset-1.5 after:content-['']"
            />
            <Label
              htmlFor="remember"
              className="flex min-h-6 cursor-pointer select-none items-center font-normal text-ink-soft"
            >
              {t('auth.rememberMe')}
            </Label>
          </div>

          {error && (
            <div
              id="login-form-error"
              className="flex items-start gap-2 rounded-md border border-destructive/30 bg-card px-3 py-2.5 text-sm text-destructive"
              role="alert"
              aria-live="assertive"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
              <p>{error}</p>
            </div>
          )}

          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={isLoading}
            aria-label={isLoading ? t('auth.signingIn') : t('auth.signIn')}
          >
            {isLoading && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {isLoading ? t('auth.signingIn') : t('auth.signIn')}
          </Button>
        </form>

        <p className="mt-6 text-sm text-ink-soft">
          {t('auth.noAccount')}{' '}
          <Link href="/auth/sign-up" className={AUTH_LINK}>
            {t('auth.register')}
          </Link>
        </p>
      </AuthFrame>
    </div>
  )
}
