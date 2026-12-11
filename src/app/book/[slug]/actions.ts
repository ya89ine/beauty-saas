'use server'

import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { normalizeHours, toMinutes, type Weekday } from '@/lib/hours'
import { clinicTz, zonedParts, zonedToUtc } from '@/lib/tz'
import { pushAppointmentToGhl } from '@/lib/ghl/sync'
import { notifyClinic, formatWhen } from '@/lib/push'

const STEP_MINUTES = 30
const MIN_NOTICE_MINUTES = 60
const MAX_DAYS_AHEAD = 30

type BookableClinic = {
  id: string
  timezone: string
  opening_hours: unknown
  booking_enabled: boolean
}

async function loadClinic(slug: string): Promise<BookableClinic | null> {
  const admin = createAdminClient()
  const { data } = await admin
    .from('clinics')
    .select('id, timezone, opening_hours, booking_enabled')
    .eq('slug', slug)
    .maybeSingle()
  if (!data || !data.booking_enabled) return null
  return data
}

function parseDateKey(dateKey: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey)
  if (!m) return null
  return { y: Number(m[1]), mo: Number(m[2]), d: Number(m[3]) }
}

// Free slots for one service on one day, in the clinic's local time. A slot is
// free while fewer appointments overlap it than there are active team members
// (at least one), so a centre with three praticiennes can take three
// clientes at the same time.
async function computeSlots(
  clinic: BookableClinic,
  serviceDuration: number,
  dateKey: string,
): Promise<string[]> {
  const tz = clinicTz(clinic.timezone)
  const date = parseDateKey(dateKey)
  if (!date) return []

  const noon = zonedToUtc(date.y, date.mo, date.d, 12, 0, tz)
  const weekday = zonedParts(noon, tz).weekday as Weekday
  const hours = normalizeHours(clinic.opening_hours)[weekday]
  if (!hours) return []

  const now = Date.now()
  if (noon.getTime() - now > MAX_DAYS_AHEAD * 86400000) return []

  const admin = createAdminClient()
  const dayStart = zonedToUtc(date.y, date.mo, date.d, 0, 0, tz)
  const dayEnd = new Date(dayStart.getTime() + 36 * 3600000)

  const [{ data: apts }, { count: staffCount }] = await Promise.all([
    admin
      .from('appointments')
      .select('starts_at, ends_at')
      .eq('clinic_id', clinic.id)
      .neq('status', 'cancelled')
      .lt('starts_at', dayEnd.toISOString())
      .gt('ends_at', dayStart.toISOString()),
    admin
      .from('staff')
      .select('id', { count: 'exact', head: true })
      .eq('clinic_id', clinic.id)
      .eq('is_active', true),
  ])
  const capacity = Math.max(1, staffCount ?? 1)
  const busy = (apts ?? []).map((a) => [new Date(a.starts_at).getTime(), new Date(a.ends_at).getTime()])

  const slots: string[] = []
  const open = toMinutes(hours.open)
  const close = toMinutes(hours.close)
  for (let m = open; m + serviceDuration <= close; m += STEP_MINUTES) {
    const start = zonedToUtc(date.y, date.mo, date.d, Math.floor(m / 60), m % 60, tz).getTime()
    const end = start + serviceDuration * 60000
    if (start < now + MIN_NOTICE_MINUTES * 60000) continue
    const overlapping = busy.filter(([s, e]) => s < end && e > start).length
    if (overlapping < capacity) {
      slots.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`)
    }
  }
  return slots
}

export async function getAvailableSlots(
  slug: string,
  serviceId: string,
  dateKey: string,
): Promise<{ slots: string[] } | { error: string }> {
  const clinic = await loadClinic(slug)
  if (!clinic) return { error: 'La réservation en ligne n’est pas disponible.' }
  const admin = createAdminClient()
  const { data: svc } = await admin
    .from('services')
    .select('duration_minutes')
    .eq('id', serviceId)
    .eq('clinic_id', clinic.id)
    .eq('is_active', true)
    .maybeSingle()
  if (!svc) return { error: 'Prestation introuvable.' }
  return { slots: await computeSlots(clinic, svc.duration_minutes, dateKey) }
}

function normalizePhone(raw: string): string {
  return raw.replace(/[^\d+]/g, '')
}

export async function createPublicBooking(input: {
  slug: string
  serviceId: string
  date: string
  time: string
  name: string
  phone: string
  email?: string
  notes?: string
  website?: string // honeypot: real visitors never fill it
}): Promise<{ ok: true } | { error: string }> {
  if (input.website) return { ok: true }

  const name = input.name.trim()
  const phone = normalizePhone(input.phone)
  const email = input.email?.trim() || null
  if (name.length < 2) return { error: 'Merci d’indiquer votre nom.' }
  if (phone.replace(/\D/g, '').length < 9) return { error: 'Merci d’indiquer un numéro de téléphone valide.' }

  const clinic = await loadClinic(input.slug)
  if (!clinic) return { error: 'La réservation en ligne n’est pas disponible.' }
  const tz = clinicTz(clinic.timezone)

  const admin = createAdminClient()
  const { data: svc } = await admin
    .from('services')
    .select('id, name, duration_minutes, price')
    .eq('id', input.serviceId)
    .eq('clinic_id', clinic.id)
    .eq('is_active', true)
    .maybeSingle()
  if (!svc) return { error: 'Prestation introuvable.' }

  const slots = await computeSlots(clinic, svc.duration_minutes, input.date)
  if (!slots.includes(input.time)) {
    return { error: 'Ce créneau vient d’être pris. Merci d’en choisir un autre.' }
  }

  const date = parseDateKey(input.date)!
  const [h, mi] = input.time.split(':').map(Number)
  const startsAt = zonedToUtc(date.y, date.mo, date.d, h, mi, tz)
  const endsAt = new Date(startsAt.getTime() + svc.duration_minutes * 60000)

  // Find the cliente by phone (then email) so bookings land on her file.
  let clientId: string | null = null
  const { data: byPhone } = await admin
    .from('clients')
    .select('id')
    .eq('clinic_id', clinic.id)
    .eq('phone', phone)
    .limit(1)
    .maybeSingle()
  clientId = byPhone?.id ?? null
  if (!clientId && email) {
    const { data: byEmail } = await admin
      .from('clients')
      .select('id')
      .eq('clinic_id', clinic.id)
      .ilike('email', email)
      .limit(1)
      .maybeSingle()
    clientId = byEmail?.id ?? null
  }
  if (!clientId) {
    const { data: created, error } = await admin
      .from('clients')
      .insert({ clinic_id: clinic.id, name, phone, email })
      .select('id')
      .single()
    if (error || !created) return { error: 'Une erreur est survenue. Merci de réessayer.' }
    clientId = created.id
  }

  const { data: apt, error: aptErr } = await admin
    .from('appointments')
    .insert({
      clinic_id: clinic.id,
      client_id: clientId,
      client_name: name,
      client_phone: phone,
      client_email: email,
      service_id: svc.id,
      staff_id: null,
      starts_at: startsAt.toISOString(),
      ends_at: endsAt.toISOString(),
      status: 'pending',
      notes: input.notes?.trim() || null,
      price: Number(svc.price),
      source: 'booking_page',
    })
    .select('id')
    .single()
  if (aptErr || !apt) return { error: 'Une erreur est survenue. Merci de réessayer.' }

  // Mirror the booking into OnePercent so its WhatsApp automations run.
  await pushAppointmentToGhl(apt.id).catch((e) => console.error('[booking] ghl push failed', e))
  await notifyClinic(clinic.id, {
    title: 'Nouvelle demande de rendez-vous',
    body: `${name} · ${svc.name} · ${formatWhen(startsAt.toISOString(), clinic.timezone)}`,
    url: '/dashboard/appointments',
    tag: `booking-${apt.id}`,
  })

  revalidatePath('/dashboard/appointments')
  return { ok: true }
}
