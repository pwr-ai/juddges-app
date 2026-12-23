import { SignUpForm } from '@/components/sign-up-form'
import { AuthFrame } from '@/components/layouts/AuthFrame'
import React from 'react'

export default function Page(): React.ReactElement {
  return (
    <AuthFrame>
      <SignUpForm />
    </AuthFrame>
  )
}
