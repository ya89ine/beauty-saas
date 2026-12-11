// Two-way sync between GlowBook and the clinic's OnePercent (GoHighLevel)
// sub-account. Outbound: every appointment saved in GlowBook is mirrored to the
// GoHighLevel calendar (so its WhatsApp reminders and AI follow-ups run).
// Inbound: GoHighLevel workflows post contacts and appointments to
// /api/ghl/webhook, which creates or updates them here. Inbound writes never
// push back out, which prevents loops.

import { createAdminClient } from '@/lib/supabase/admin'
import * as ghl from '@/lib/ghl/client'
import { notifyClinic, formatWhen } from '@/lib/push'

type Admin = ReturnType<typeof createAdminClient>

export type GhlConfig = { token: string; locationId: string; calendarId: string }

export async function getGhlConfig(admin: Admin, clinicId: string): Promise<GhlConfig | null> {
  const { data } = await admin
    .from('clinics')
    .select('ghl_token, ghl_location_id, ghl_calendar_id')
    .eq('id', clinicId)
    .maybeSingle()
  if (!data?.ghl_token || !data.ghl_location_id || !data.ghl_calendar_id) return null
  return { token: data.ghl_token, locationId: data.ghl_location_id, calendarId: data.ghl_calendar_id }
}

/** Creates/updates the GoHighLevel contact for a GlowBook client. */
export async function pushClientToGhl(clientId: string): Promise<string | null> {
  const admin = createAdminClient()
  const { data: client } = await admin
    .from('clients')
    .select('id, clinic_id, name, phone, email, ghl_contact_id, is_demo')
    .eq('id', clientId)
    .maybeSingle()
  if (!client || client.is_demo) return null
  const cfg = await getGhlConfig(admin, client.clinic_id)
  if (!cfg) return null
  const contactId = await ghl.upsertContact(cfg.token, cfg.locationId, client)
  if (contactId !== client.ghl_contact_id) {
    await admin.from('clients').update({ ghl_contact_id: contactId }).eq('id', client.id)
  }
  return contactId
}

/** Mirrors one GlowBook appointment to the GoHighLevel calendar. */
export async function pushAppointmentToGhl(appointmentId: string): Promise<void> {
  const admin = createAdminClient()
  const { data: apt } = await admin
    .from('appointments')
    .select('id, clinic_id, client_id, client_name, client_phone, client_email, staff_id, service_id, starts_at, ends_at, status, notes, ghl_event_id, service:services(name), staff:staff(ghl_user_id), client:clients(is_demo)')
    .eq('id', appointmentId)
    .maybeSingle()
  if (!apt) return
  // Demo data never leaves GlowBook (no WhatsApp to fake numbers).
  if ((apt.client as unknown as { is_demo: boolean } | null)?.is_demo) return
  const cfg = await getGhlConfig(admin, apt.clinic_id)
  if (!cfg) return

  let contactId: string | null = null
  if (apt.client_id) contactId = await pushClientToGhl(apt.client_id)
  if (!contactId) {
    contactId = await ghl.upsertContact(cfg.token, cfg.locationId, {
      name: apt.client_name,
      phone: apt.client_phone,
      email: apt.client_email,
    })
  }

  const service = apt.service as unknown as { name: string } | null
  const staff = apt.staff as unknown as { ghl_user_id: string | null } | null
  let assignedUserId = staff?.ghl_user_id ?? null
  if (!assignedUserId) {
    // Team calendars refuse appointments without a member: fall back to the calendar's first member.
    assignedUserId = await ghl.getCalendarDefaultUser(cfg.token, cfg.calendarId).catch(() => null)
  }
  const body: Record<string, unknown> = {
    calendarId: cfg.calendarId,
    locationId: cfg.locationId,
    contactId,
    startTime: apt.starts_at,
    endTime: apt.ends_at,
    title: `${service?.name ?? 'Rendez-vous'} — ${apt.client_name}`,
    appointmentStatus: ghl.toGhlStatus(apt.status),
    ignoreFreeSlotValidation: true,
    ignoreDateRange: true,
    ...(assignedUserId ? { assignedUserId } : {}),
    ...(apt.notes ? { description: apt.notes } : {}),
  }

  if (apt.ghl_event_id) {
    try {
      if (apt.status === 'completed') await tagLastSession(apt.id).catch((e) => console.error('[ghl-sync] tag', e))
      await ghl.updateAppointment(cfg.token, apt.ghl_event_id, body)
      return
    } catch (e) {
      // Deleted on the GoHighLevel side: recreate it below.
      if (!(e instanceof ghl.GhlError && e.status === 404)) throw e
    }
  }
  if (apt.status === 'completed') await tagLastSession(apt.id).catch((e) => console.error('[ghl-sync] tag', e))
  const eventId = await ghl.createAppointment(cfg.token, body)
  await admin.from('appointments').update({ ghl_event_id: eventId }).eq('id', apt.id)
}

export const LAST_SESSION_FIELD = 'Derniere seance OnePercent'
export const LAST_SESSION_KEY = 'derniere_seance_onepercent'

/**
 * Writes "<prestation> avec <praticienne>" on the GoHighLevel contact, so the
 * review-request WhatsApp can say exactly which session it is about.
 */
export async function tagLastSession(appointmentId: string): Promise<void> {
  const admin = createAdminClient()
  const { data: apt } = await admin
    .from('appointments')
    .select('clinic_id, client_id, status, service:services(name), staff:staff(name), client:clients(is_demo, ghl_contact_id)')
    .eq('id', appointmentId)
    .maybeSingle()
  if (!apt || apt.status !== 'completed' || !apt.client_id) return
  const client = apt.client as unknown as { is_demo: boolean; ghl_contact_id: string | null } | null
  if (!client || client.is_demo) return
  const cfg = await getGhlConfig(admin, apt.clinic_id)
  if (!cfg) return
  const contactId = client.ghl_contact_id ?? (await pushClientToGhl(apt.client_id))
  if (!contactId) return
  const service = (apt.service as unknown as { name: string } | null)?.name
  const staffName = (apt.staff as unknown as { name: string } | null)?.name?.trim().split(/\s+/)[0]
  const label = [service && service !== 'Rendez-vous OnePercent' ? service : 'séance', staffName ? `avec ${staffName}` : '']
    .filter(Boolean)
    .join(' ')
  try {
    const field = await ghl.ensureContactField(cfg.token, cfg.locationId, LAST_SESSION_FIELD)
    await ghl.setContactField(cfg.token, contactId, { id: field.id }, label)
  } catch {
    // Token without the custom-fields scope: write by key (field created in OnePercent).
    await ghl.setContactField(cfg.token, contactId, { key: LAST_SESSION_KEY }, label)
  }
}

/** Removes the mirrored event when an appointment is deleted in GlowBook. */
export async function removeAppointmentFromGhl(clinicId: string, ghlEventId: string | null): Promise<void> {
  if (!ghlEventId) return
  const admin = createAdminClient()
  const cfg = await getGhlConfig(admin, clinicId)
  if (!cfg) return
  await ghl.deleteEvent(cfg.token, ghlEventId)
}

/** Fire-and-log wrapper for server actions: sync errors never block the UI. */
export async function syncSafely(label: string, fn: () => Promise<unknown>): Promise<void> {
  try {
    await fn()
  } catch (e) {
    console.error(`[ghl-sync] ${label} failed`, e)
  }
}

// ─── Inbound (GoHighLevel → GlowBook) ────────────────────────────────────────

type Payload = Record<string, unknown>

function str(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v.trim() : null
}

function pick(obj: Payload, ...keys: string[]): string | null {
  for (const k of keys) {
    const v = str(obj[k])
    if (v) return v
  }
  return null
}

async function upsertClientFromGhl(
  admin: Admin,
  clinicId: string,
  contact: { id: string | null; name: string | null; phone: string | null; email: string | null },
): Promise<string | null> {
  if (contact.id) {
    const { data } = await admin
      .from('clients')
      .select('id, name, phone, email')
      .eq('clinic_id', clinicId)
      .eq('ghl_contact_id', contact.id)
      .maybeSingle()
    if (data) {
      const patch: { name?: string; phone?: string; email?: string } = {}
      if (contact.name && contact.name !== data.name) patch.name = contact.name
      if (contact.phone && contact.phone !== data.phone) patch.phone = contact.phone
      if (contact.email && contact.email !== data.email) patch.email = contact.email
      if (Object.keys(patch).length) await admin.from('clients').update(patch).eq('id', data.id)
      return data.id
    }
  }
  // Match an existing client by phone, then email, before creating one.
  let existingId: string | null = null
  if (contact.phone) {
    const { data } = await admin.from('clients').select('id').eq('clinic_id', clinicId).eq('phone', contact.phone).limit(1).maybeSingle()
    existingId = data?.id ?? null
  }
  if (!existingId && contact.email) {
    const { data } = await admin.from('clients').select('id').eq('clinic_id', clinicId).ilike('email', contact.email).limit(1).maybeSingle()
    existingId = data?.id ?? null
  }
  if (existingId) {
    if (contact.id) await admin.from('clients').update({ ghl_contact_id: contact.id }).eq('id', existingId)
    return existingId
  }
  if (!contact.name && !contact.phone && !contact.email) return null
  const { data: created } = await admin
    .from('clients')
    .insert({
      clinic_id: clinicId,
      name: contact.name ?? contact.phone ?? contact.email ?? 'Cliente',
      phone: contact.phone,
      email: contact.email,
      ghl_contact_id: contact.id,
    })
    .select('id')
    .single()
  return created?.id ?? null
}

async function resolveServiceId(admin: Admin, clinicId: string, title: string | null, minutes: number): Promise<string | null> {
  const { data: services } = await admin
    .from('services')
    .select('id, name')
    .eq('clinic_id', clinicId)
    .eq('is_active', true)
  const list = services ?? []
  const t = (title ?? '').toLowerCase()
  const match = list
    .filter((s) => t.includes(s.name.toLowerCase()))
    .sort((a, b) => b.name.length - a.name.length)[0]
  if (match) return match.id

  // Fallback service for bookings coming from OnePercent without a known name.
  const FALLBACK = 'Rendez-vous OnePercent'
  const { data: existing } = await admin
    .from('services')
    .select('id')
    .eq('clinic_id', clinicId)
    .eq('name', FALLBACK)
    .maybeSingle()
  if (existing) return existing.id
  const { data: created } = await admin
    .from('services')
    .insert({ clinic_id: clinicId, name: FALLBACK, duration_minutes: Math.max(15, minutes || 30), price: 0, currency: 'MAD', category: 'OnePercent', is_active: false })
    .select('id')
    .single()
  return created?.id ?? null
}

/**
 * Handles a GoHighLevel workflow webhook. Accepts both the "standard data"
 * payload (contact fields + a `calendar` object) and flatter custom payloads.
 */
export class WebhookRejected extends Error {}

/**
 * `trusted` = the request carried the clinic's webhook secret. Untrusted
 * requests are accepted only for records that exist in the clinic's own
 * OnePercent location, and only the data fetched from the API is used.
 */
export async function handleGhlWebhook(
  clinicId: string,
  payload: Payload,
  opts: { trusted: boolean } = { trusted: true },
): Promise<{ type: string; id?: string | null }> {
  const admin = createAdminClient()
  const cfg = await getGhlConfig(admin, clinicId)
  if (!opts.trusted && !cfg) throw new WebhookRejected('OnePercent not connected')

  const calendar = (payload.calendar && typeof payload.calendar === 'object' ? payload.calendar : {}) as Payload
  const eventId = pick(calendar, 'appointmentId', 'appointment_id', 'eventId', 'id') ?? pick(payload, 'appointment_id', 'appointmentId', 'event_id')

  let contactId = pick(payload, 'contact_id', 'contactId') ?? pick(calendar, 'contactId')
  let name = opts.trusted
    ? pick(payload, 'full_name', 'name', 'contact_name') ??
      ([pick(payload, 'first_name'), pick(payload, 'last_name')].filter(Boolean).join(' ') || null)
    : null
  let phone = opts.trusted ? pick(payload, 'phone', 'contact_phone') : null
  let email = opts.trusted ? pick(payload, 'email', 'contact_email') : null

  // Appointment details: prefer the authoritative API record when we can.
  let appt: ghl.GhlAppointment | null = null
  if (eventId && cfg) appt = await ghl.getAppointment(cfg.token, eventId)
  if (!opts.trusted && eventId && !appt) throw new WebhookRejected('Unknown appointment')
  // Only mirror the calendar chosen in GlowBook settings.
  if (appt && cfg && appt.calendarId && appt.calendarId !== cfg.calendarId) return { type: 'other-calendar' }
  if (appt?.contactId) contactId = appt.contactId
  if (!opts.trusted) {
    if (!contactId) throw new WebhookRejected('No contact')
    const c = await ghl.getContact(cfg!.token, contactId)
    if (!c) throw new WebhookRejected('Unknown contact')
    name = c.name || [c.firstName, c.lastName].filter(Boolean).join(' ') || null
    phone = c.phone ?? null
    email = c.email ?? null
  } else if (contactId && cfg && (!name || !phone)) {
    const c = await ghl.getContact(cfg.token, contactId)
    if (c) {
      name = name ?? (c.name || [c.firstName, c.lastName].filter(Boolean).join(' ') || null)
      phone = phone ?? c.phone ?? null
      email = email ?? c.email ?? null
    }
  }

  const clientId = await upsertClientFromGhl(admin, clinicId, { id: contactId, name, phone, email })
  if (!eventId) return { type: 'contact', id: clientId }

  const startRaw = appt?.startTime ?? pick(calendar, 'startTime', 'start_time') ?? pick(payload, 'start_time', 'startTime')
  const endRaw = appt?.endTime ?? pick(calendar, 'endTime', 'end_time') ?? pick(payload, 'end_time', 'endTime')
  const start = startRaw ? new Date(startRaw) : null
  if (!start || isNaN(start.getTime())) return { type: 'appointment-skipped' }
  let end = endRaw ? new Date(endRaw) : null
  if (!end || isNaN(end.getTime()) || end <= start) end = new Date(start.getTime() + 30 * 60000)

  const status = ghl.fromGhlStatus(
    appt?.appointmentStatus ?? pick(calendar, 'appoinmentStatus', 'appointmentStatus', 'status') ?? pick(payload, 'appointment_status'),
  )
  const title = appt?.title ?? pick(calendar, 'title', 'calendarName') ?? null
  const assigned = appt?.assignedUserId ?? pick(calendar, 'assignedUserId')

  let staffId: string | null = null
  if (assigned) {
    const { data: st } = await admin.from('staff').select('id').eq('clinic_id', clinicId).eq('ghl_user_id', assigned).maybeSingle()
    staffId = st?.id ?? null
  }

  const { data: existing } = await admin
    .from('appointments')
    .select('id, service_id, staff_id, status')
    .eq('clinic_id', clinicId)
    .eq('ghl_event_id', eventId)
    .maybeSingle()

  const clientName = name ?? phone ?? 'Cliente'
  if (existing) {
    await admin
      .from('appointments')
      .update({
        starts_at: start.toISOString(),
        ends_at: end.toISOString(),
        status,
        client_id: clientId,
        client_name: clientName,
        client_phone: phone,
        client_email: email,
        staff_id: staffId ?? existing.staff_id,
      })
      .eq('id', existing.id)
    if (status === 'completed' && existing.status !== 'completed') {
      await tagLastSession(existing.id).catch((e) => console.error('[ghl-sync] tag', e))
    }
    if (status === 'cancelled' && existing.status !== 'cancelled') {
      const tz = await clinicTimezone(admin, clinicId)
      await notifyClinic(
        clinicId,
        {
          title: 'Rendez-vous annulé',
          body: `${clientName} · ${formatWhen(start.toISOString(), tz)}`,
          url: '/dashboard/appointments',
          tag: `apt-${existing.id}`,
        },
        { staffId: staffId ?? existing.staff_id },
      )
    }
    return { type: 'appointment-updated', id: existing.id }
  }

  const minutes = Math.round((end.getTime() - start.getTime()) / 60000)
  const serviceId = await resolveServiceId(admin, clinicId, title, minutes)
  if (!serviceId) return { type: 'appointment-skipped' }
  const { data: svc } = await admin.from('services').select('price').eq('id', serviceId).maybeSingle()

  const { data: created } = await admin
    .from('appointments')
    .insert({
      clinic_id: clinicId,
      client_id: clientId,
      client_name: clientName,
      client_phone: phone,
      client_email: email,
      service_id: serviceId,
      staff_id: staffId,
      starts_at: start.toISOString(),
      ends_at: end.toISOString(),
      status,
      price: svc ? Number(svc.price) : null,
      ghl_event_id: eventId,
      source: 'onepercent',
    })
    .select('id')
    .single()
  if (created && status !== 'cancelled') {
    const tz = await clinicTimezone(admin, clinicId)
    const { data: svcName } = await admin.from('services').select('name').eq('id', serviceId).maybeSingle()
    await notifyClinic(
      clinicId,
      {
        title: 'Nouveau rendez-vous (OnePercent)',
        body: `${clientName}${svcName?.name && svcName.name !== 'Rendez-vous OnePercent' ? ' · ' + svcName.name : ''} · ${formatWhen(start.toISOString(), tz)}`,
        url: '/dashboard/appointments',
        tag: `apt-${created.id}`,
      },
      { staffId },
    )
  }
  return { type: 'appointment-created', id: created?.id ?? null }
}

async function clinicTimezone(admin: Admin, clinicId: string): Promise<string | null> {
  const { data } = await admin.from('clinics').select('timezone').eq('id', clinicId).maybeSingle()
  return data?.timezone ?? null
}
