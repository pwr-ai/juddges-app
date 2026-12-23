'use client'

import { cn } from '@/lib/utils'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { AuthHeading } from '@/components/layouts/AuthFrame'
import { useState } from 'react'
import { useOptionalTranslation } from '@/contexts/LanguageContext'

export function UpdatePasswordForm({ className, ...props }: React.ComponentPropsWithoutRef<'div'>) {
  const { t } = useOptionalTranslation()
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const router = useRouter()

  const validatePassword = (value: string): boolean => {
    if (!value) {
      setPasswordError(t('auth.passwordRequired'))
      return false
    }
    if (value.length < 6) {
      setPasswordError(t('auth.passwordMinLength', { min: 6 }))
      return false
    }
    setPasswordError(null)
    return true
  }

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault()
    const supabase = createClient()
    setIsLoading(true)
    setError(null)

    // Report a too-short password next to the field rather than round-tripping
    // to Supabase for a generic form-level message.
    if (!validatePassword(password)) {
      setIsLoading(false)
      return
    }

    try {
      const { error } = await supabase.auth.updateUser({ password })
      if (error) throw error
      // Redirect to the main dashboard after password update
      router.push('/')
    } catch (error: unknown) {
      setError(error instanceof Error ? error.message : t('auth.genericError'))
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className={cn('flex flex-col', className)} {...props}>
      <AuthHeading title={t('auth.resetPassword')} description={t('auth.enterNewPassword')} />
      <form onSubmit={handleForgotPassword} className="space-y-5">
        <div className="space-y-2">
          <Label htmlFor="password">{t('auth.newPassword')}</Label>
          <Input
            id="password"
            name="new-password"
            type="password"
            autoComplete="new-password"
            required
            value={password}
            onChange={(e) => {
              setPassword(e.target.value)
              if (passwordError) setPasswordError(null)
            }}
            onBlur={(e) => validatePassword(e.target.value)}
            className="h-10"
            aria-invalid={!!passwordError}
            aria-describedby={passwordError ? 'update-password-error' : undefined}
          />
          {passwordError && (
            <p id="update-password-error" role="alert" className="text-sm text-destructive">
              {passwordError}
            </p>
          )}
        </div>
        {error && (
          <p
            id="update-password-form-error"
            role="alert"
            aria-live="assertive"
            className="rounded-md border border-destructive/30 bg-card px-3 py-2.5 text-sm text-destructive"
          >
            {error}
          </p>
        )}
        <Button type="submit" size="lg" className="w-full" disabled={isLoading}>
          {isLoading && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {isLoading ? t('auth.saving') : t('auth.saveNewPassword')}
        </Button>
      </form>
    </div>
  )
}
