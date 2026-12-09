'use client'

import { useActionState } from 'react'
import { AlertCircle, MailCheck } from 'lucide-react'

import { signUp } from '@/lib/actions/auth'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { PasswordInput } from '@/components/ui/password-input'

export function SignupForm() {
  const [state, action, pending] = useActionState(signUp, undefined)

  if (state?.success) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex items-start gap-2 rounded-lg border border-primary/30 bg-primary/10 px-4 py-3 text-sm text-primary"
      >
        <MailCheck className="mt-0.5 h-4 w-4 shrink-0" />
        <span>{state.success}</span>
      </div>
    )
  }

  return (
    <form action={action} className="flex flex-col gap-5">
      {state?.error && (
        <div
          role="alert"
          aria-live="polite"
          className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{state.error}</span>
        </div>
      )}

      <div className="flex flex-col gap-2">
        <Label htmlFor="full_name" className="text-xs font-medium">Nom complet</Label>
        <Input
          id="full_name"
          name="full_name"
          type="text"
          placeholder="Jane Smith"
          autoComplete="name"
          required
          className="h-10 px-3 text-sm"
        />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="email" className="text-xs font-medium">Email</Label>
        <Input
          id="email"
          name="email"
          type="email"
          placeholder="you@example.com"
          autoComplete="email"
          required
          className="h-10 px-3 text-sm"
        />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="password" className="text-xs font-medium">Mot de passe</Label>
        <PasswordInput
          id="password"
          name="password"
          placeholder="8 caractères minimum"
          autoComplete="new-password"
          minLength={8}
          required
          className="h-10 px-3 text-sm"
        />
      </div>

      <Button type="submit" className="mt-1 h-10 w-full text-sm" disabled={pending}>
        {pending ? 'Création du compte…' : 'Créer un compte'}
      </Button>
    </form>
  )
}
