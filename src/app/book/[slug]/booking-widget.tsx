'use client'

import { useEffect, useMemo, useState, useTransition } from 'react'
import { CheckCircle2, ChevronLeft, Clock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { getAvailableSlots, createPublicBooking } from './actions'

type ServiceItem = {
  id: string
  name: string
  description: string | null
  duration: number
  price: number
  category: string | null
  hex: string
}

const DAY_NAMES = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.']
const WEEKDAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']

function fmtPrice(n: number) {
  return `${n.toLocaleString('fr-FR')} DH`
}

// Next 21 calendar days in the clinic's time zone.
function upcomingDays(tz: string, openDays: string[]) {
  const out: { key: string; label: string; sub: string; open: boolean }[] = []
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' })
  const now = new Date()
  for (let i = 0; i < 21; i++) {
    const d = new Date(now.getTime() + i * 86400000)
    const key = fmt.format(d) // YYYY-MM-DD
    const [y, m, day] = key.split('-').map(Number)
    const wd = new Date(Date.UTC(y, m - 1, day)).getUTCDay()
    out.push({
      key,
      label: i === 0 ? 'Aujourd’hui' : i === 1 ? 'Demain' : DAY_NAMES[wd],
      sub: `${day} ${MONTHS[m - 1]}`,
      open: openDays.includes(WEEKDAY_KEYS[wd]),
    })
  }
  return out
}

export function BookingWidget({
  slug,
  tz,
  openDays,
  services,
}: {
  slug: string
  tz: string
  openDays: string[]
  services: ServiceItem[]
}) {
  const [step, setStep] = useState<'service' | 'slot' | 'details' | 'done'>('service')
  const [service, setService] = useState<ServiceItem | null>(null)
  const days = useMemo(() => upcomingDays(tz, openDays), [tz, openDays])
  const [day, setDay] = useState<string>(() => days.find((d) => d.open)?.key ?? days[0].key)
  const [slots, setSlots] = useState<string[] | null>(null)
  const [time, setTime] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  useEffect(() => {
    if (step !== 'slot' || !service) return
    let cancelled = false
    setSlots(null)
    setTime(null)
    getAvailableSlots(slug, service.id, day).then((r) => {
      if (cancelled) return
      if ('error' in r) { setError(r.error); setSlots([]) }
      else setSlots(r.slots)
    })
    return () => { cancelled = true }
  }, [step, service, day, slug])

  const grouped = useMemo(() => {
    const g: Record<string, ServiceItem[]> = {}
    for (const s of services) (g[s.category ?? ''] ??= []).push(s)
    return g
  }, [services])

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!service || !time) return
    const fd = new FormData(e.currentTarget)
    setError(null)
    startTransition(async () => {
      const r = await createPublicBooking({
        slug,
        serviceId: service.id,
        date: day,
        time,
        name: String(fd.get('name') ?? ''),
        phone: String(fd.get('phone') ?? ''),
        email: String(fd.get('email') ?? ''),
        notes: String(fd.get('notes') ?? ''),
        website: String(fd.get('website') ?? ''),
      })
      if ('error' in r) {
        setError(r.error)
        if (r.error.includes('créneau')) setStep('slot')
        return
      }
      setStep('done')
    })
  }

  if (services.length === 0) {
    return (
      <div className="rounded-2xl border border-border bg-card py-16 text-center text-sm text-muted-foreground shadow-card">
        Aucune prestation n’est disponible en ligne pour le moment.
      </div>
    )
  }

  if (step === 'done' && service && time) {
    const d = days.find((x) => x.key === day)
    return (
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-card px-6 py-14 text-center shadow-card">
        <CheckCircle2 className="h-12 w-12 text-emerald-500" />
        <h2 className="text-lg font-semibold">Demande de rendez-vous envoyée</h2>
        <p className="text-sm text-muted-foreground">
          {service.name} — {d?.label} {d?.sub} à {time}
        </p>
        <p className="max-w-sm text-sm text-muted-foreground">
          Le centre va confirmer votre rendez-vous très rapidement. Merci pour votre confiance !
        </p>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      {error && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      )}

      {step === 'service' && (
        <>
          <h2 className="text-lg font-semibold">1. Choisissez une prestation</h2>
          {Object.entries(grouped).map(([category, items]) => (
            <div key={category} className="flex flex-col gap-3">
              {category && (
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{category}</h3>
              )}
              {items.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => { setService(s); setError(null); setStep('slot') }}
                  className="flex items-center justify-between gap-4 rounded-2xl border border-border bg-card p-5 text-left shadow-sm transition hover:border-primary/40 hover:shadow-md"
                >
                  <div className="flex items-center gap-4">
                    <div className="h-10 w-1 shrink-0 rounded-full" style={{ backgroundColor: s.hex }} />
                    <div>
                      <p className="font-medium">{s.name}</p>
                      {s.description && <p className="mt-0.5 text-sm text-muted-foreground line-clamp-2">{s.description}</p>}
                      <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                        <Clock className="h-3 w-3" /> {s.duration} min
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-full bg-muted px-3 py-1 text-sm font-semibold">{fmtPrice(s.price)}</span>
                </button>
              ))}
            </div>
          ))}
        </>
      )}

      {step === 'slot' && service && (
        <>
          <button type="button" onClick={() => setStep('service')} className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ChevronLeft className="h-4 w-4" /> {service.name}
          </button>
          <h2 className="text-lg font-semibold">2. Choisissez le jour et l’heure</h2>
          <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-2">
            {days.map((d) => (
              <button
                key={d.key}
                type="button"
                disabled={!d.open}
                onClick={() => setDay(d.key)}
                className={`flex min-w-[76px] flex-col items-center rounded-xl border px-3 py-2 text-sm transition ${
                  d.key === day
                    ? 'border-primary bg-primary text-primary-foreground'
                    : d.open
                      ? 'border-border bg-card hover:border-primary/40'
                      : 'border-border bg-muted/50 text-muted-foreground/50'
                }`}
              >
                <span className="font-medium capitalize">{d.label}</span>
                <span className="text-xs opacity-80">{d.open ? d.sub : 'Fermé'}</span>
              </button>
            ))}
          </div>
          {slots === null ? (
            <p className="text-sm text-muted-foreground">Recherche des créneaux disponibles…</p>
          ) : slots.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border bg-card px-4 py-6 text-center text-sm text-muted-foreground">
              Aucun créneau disponible ce jour-là. Essayez un autre jour.
            </p>
          ) : (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {slots.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => { setTime(t); setError(null); setStep('details') }}
                  className="rounded-xl border border-border bg-card py-2.5 text-sm font-medium tabular-nums transition hover:border-primary hover:bg-primary/5"
                >
                  {t}
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {step === 'details' && service && time && (
        <>
          <button type="button" onClick={() => setStep('slot')} className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ChevronLeft className="h-4 w-4" /> Changer de créneau
          </button>
          <div className="rounded-2xl border border-primary/20 bg-primary/5 px-4 py-3 text-sm">
            <p className="font-medium">{service.name} · {fmtPrice(service.price)}</p>
            <p className="text-muted-foreground">
              {days.find((d) => d.key === day)?.label} {days.find((d) => d.key === day)?.sub} à {time} · {service.duration} min
            </p>
          </div>
          <h2 className="text-lg font-semibold">3. Vos coordonnées</h2>
          <form onSubmit={submit} className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5 shadow-sm">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="name">Nom et prénom *</Label>
              <Input id="name" name="name" required autoComplete="name" />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="phone">Téléphone (WhatsApp) *</Label>
              <Input id="phone" name="phone" type="tel" required autoComplete="tel" placeholder="06 00 00 00 00" />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="email">Email (optionnel)</Label>
              <Input id="email" name="email" type="email" autoComplete="email" />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="notes">Message (optionnel)</Label>
              <Textarea id="notes" name="notes" rows={2} />
            </div>
            <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />
            <Button type="submit" disabled={isPending} className="h-11">
              {isPending ? 'Envoi…' : 'Confirmer la demande'}
            </Button>
          </form>
        </>
      )}
    </div>
  )
}
