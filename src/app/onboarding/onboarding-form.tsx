'use client'

import { useActionState, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { createClinic } from './actions'

type State = { error?: string; success?: boolean } | undefined

export function OnboardingForm() {
  const [state, action, pending] = useActionState<State, FormData>(createClinic, undefined)
  const [slug, setSlug] = useState('')
  const [slugTouched, setSlugTouched] = useState(false)
  const [origin, setOrigin] = useState('')
  useEffect(() => setOrigin(window.location.host), [])

  useEffect(() => {
    if (state?.success) {
      // Hard navigation bypasses the Next.js Router Cache, which would otherwise
      // serve the stale /dashboard RSC payload from before the clinic existed.
      window.location.href = '/dashboard'
    }
  }, [state])

  return (
    <form action={action} className="flex flex-col gap-5">
      {state?.error && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {state.error}
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="name">Nom du centre</Label>
        <Input
          id="name"
          name="name"
          placeholder="Jeunesse Éternelle"
          required
          onChange={(e) => {
            if (!slugTouched) setSlug(slugify(e.target.value))
          }}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="slug">
          Lien de réservation
          <span className="ml-2 text-xs text-muted-foreground">
            {origin}/book/<em>{slug || 'mon-centre'}</em>
          </span>
        </Label>
        <Input
          id="slug"
          name="slug"
          placeholder="mon-centre"
          pattern="[a-z0-9-]+"
          title="Lettres minuscules, chiffres et tirets uniquement"
          required
          value={slug}
          onChange={(e) => { setSlugTouched(true); setSlug(slugify(e.target.value)) }}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="email">Email du centre (optionnel)</Label>
        <Input
          id="email"
          name="email"
          type="email"
          placeholder="contact@moncentre.ma"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="phone">Téléphone du centre (optionnel)</Label>
        <Input
          id="phone"
          name="phone"
          type="tel"
          placeholder="+212 6 00 00 00 00"
        />
      </div>

      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? 'Création du centre…' : 'Créer le centre et continuer'}
      </Button>
    </form>
  )
}

function slugify(v: string): string {
  return v
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
}
