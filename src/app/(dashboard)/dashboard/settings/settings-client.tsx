'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import type { Clinic } from '@/types/database'
import { updateClinic } from './actions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { WEEKDAYS, WEEKDAY_LABELS, normalizeHours } from '@/lib/hours'
import { clinicTz } from '@/lib/tz'

const TIMEZONES = [
  { value: 'Africa/Casablanca', label: 'Maroc (Casablanca)' },
  { value: 'Europe/Paris', label: 'France (Paris)' },
  { value: 'Europe/Brussels', label: 'Belgique (Bruxelles)' },
  { value: 'Asia/Dubai', label: 'Émirats (Dubaï)' },
]

interface Props {
  clinic: Clinic
  children?: React.ReactNode
}

export function SettingsClient({ clinic, children }: Props) {
  const router = useRouter()
  const [formError, setFormError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()
  const hours = normalizeHours(clinic.opening_hours)
  const [closed, setClosed] = useState<Record<string, boolean>>(
    Object.fromEntries(WEEKDAYS.map((d) => [d, hours[d] === null])),
  )
  const bookingUrl =
    (typeof window !== 'undefined' ? window.location.origin : '') + `/book/${clinic.slug}`

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setFormError(null)
    const formData = new FormData(e.currentTarget)

    startTransition(async () => {
      const result = await updateClinic(clinic.id, formData)
      if (result.error) {
        setFormError(result.error)
        return
      }
      toast.success('Paramètres enregistrés')
      router.refresh()
    })
  }

  return (
    <div className="flex flex-col gap-8">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Paramètres</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          Informations du centre, horaires et réservation en ligne
        </p>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-6">
        {formError && (
          <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            {formError}
          </div>
        )}

        <div className="rounded-2xl border border-border bg-card p-6 shadow-card">
          <h2 className="mb-4 text-base font-medium">Informations du centre</h2>
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="name">Nom du centre *</Label>
              <Input id="name" name="name" required defaultValue={clinic.name} placeholder="Mon centre esthétique" />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="email">Email</Label>
                <Input id="email" name="email" type="email" defaultValue={clinic.email ?? ''} placeholder="contact@moncentre.ma" />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="phone">Téléphone</Label>
                <Input id="phone" name="phone" type="tel" defaultValue={clinic.phone ?? ''} placeholder="+212 6 00 00 00 00" />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="address">Adresse</Label>
              <Input id="address" name="address" defaultValue={clinic.address ?? ''} placeholder="Adresse, ville" />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="timezone">Fuseau horaire</Label>
              <select
                id="timezone"
                name="timezone"
                defaultValue={clinicTz(clinic.timezone)}
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring cursor-pointer"
              >
                {TIMEZONES.map((tz) => (
                  <option key={tz.value} value={tz.value}>{tz.label}</option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-card p-6 shadow-card">
          <h2 className="mb-1 text-base font-medium">Horaires d’ouverture</h2>
          <p className="mb-4 text-sm text-muted-foreground">
            Les clientes ne peuvent réserver en ligne que pendant ces horaires.
          </p>
          <div className="flex flex-col gap-2">
            {WEEKDAYS.map((d) => (
              <div key={d} className="grid grid-cols-[110px_1fr_1fr_auto] items-center gap-3">
                <span className="text-sm font-medium">{WEEKDAY_LABELS[d]}</span>
                <Input
                  type="time"
                  name={`open_${d}`}
                  step={900}
                  defaultValue={hours[d]?.open ?? '09:30'}
                  disabled={closed[d]}
                />
                <Input
                  type="time"
                  name={`close_${d}`}
                  step={900}
                  defaultValue={hours[d]?.close ?? '19:00'}
                  disabled={closed[d]}
                />
                <label className="flex items-center gap-1.5 text-sm text-muted-foreground">
                  <input
                    type="checkbox"
                    name={`closed_${d}`}
                    checked={closed[d]}
                    onChange={(e) => setClosed((prev) => ({ ...prev, [d]: e.target.checked }))}
                    className="h-4 w-4 rounded border-input accent-primary"
                  />
                  Fermé
                </label>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-card p-6 shadow-card">
          <h2 className="mb-1 text-base font-medium">Réservation en ligne</h2>
          <p className="mb-3 text-sm text-muted-foreground">
            Partagez ce lien : vos clientes choisissent une prestation et un créneau libre. Chaque
            demande arrive dans l’agenda avec le statut « En attente ».
          </p>
          <div className="mb-4 flex items-center gap-2">
            <code className="block flex-1 rounded-lg bg-muted px-3 py-2 text-sm break-all">{bookingUrl}</code>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                navigator.clipboard.writeText(bookingUrl).then(() => toast.success('Lien copié'))
              }}
            >
              Copier
            </Button>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="booking_enabled"
              name="booking_enabled"
              defaultChecked={clinic.booking_enabled}
              className="h-4 w-4 rounded border-input accent-primary"
            />
            <Label htmlFor="booking_enabled">Activer la page de réservation en ligne</Label>
          </div>
        </div>

        <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-6 shadow-card">
          <div>
            <h2 className="font-semibold">Avis clientes</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Après chaque séance, la cliente note sa praticienne (1 à 5 étoiles). Les clientes très satisfaites
              (4 ou 5 étoiles) sont invitées à laisser aussi un avis sur Google.
            </p>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="google_review_url">Lien « Laisser un avis Google » de votre centre</Label>
            <Input
              id="google_review_url"
              name="google_review_url"
              type="url"
              defaultValue={clinic.google_review_url ?? ''}
              placeholder="https://g.page/r/…/review"
              autoComplete="off"
            />
            <p className="text-xs text-muted-foreground">
              Dans Google Business Profile : « Demander des avis » → copiez le lien. Laissez vide pour ne pas proposer Google.
            </p>
          </div>
        </div>

        <div className="flex justify-end">
          <Button type="submit" disabled={isPending}>
            {isPending ? 'Enregistrement…' : 'Enregistrer'}
          </Button>
        </div>
      </form>

      {children}
    </div>
  )
}
