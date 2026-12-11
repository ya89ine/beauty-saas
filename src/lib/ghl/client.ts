// Minimal GoHighLevel (LeadConnector API v2) client, used with a sub-account
// Private Integration token stored on the clinic.

const BASE = 'https://services.leadconnectorhq.com'
const VERSION = '2021-07-28'

export class GhlError extends Error {
  constructor(message: string, public status: number) {
    super(message)
  }
}

export async function ghlFetch<T = unknown>(
  token: string,
  path: string,
  init: { method?: string; body?: unknown; query?: Record<string, string> } = {},
): Promise<T> {
  const url = new URL(BASE + path)
  for (const [k, v] of Object.entries(init.query ?? {})) url.searchParams.set(k, v)
  const res = await fetch(url, {
    method: init.method ?? 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      Version: VERSION,
      Accept: 'application/json',
      ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    cache: 'no-store',
  })
  const text = await res.text()
  let data: unknown = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = text
  }
  if (!res.ok) {
    const msg =
      (data && typeof data === 'object' && 'message' in data
        ? String((data as { message: unknown }).message)
        : typeof data === 'string'
          ? data.slice(0, 200)
          : '') || res.statusText
    throw new GhlError(`GoHighLevel ${res.status}: ${msg}`, res.status)
  }
  return data as T
}

export type GhlCalendar = { id: string; name: string; isActive?: boolean }
export type GhlUser = { id: string; name?: string; firstName?: string; lastName?: string; email?: string }

export async function listCalendars(token: string, locationId: string): Promise<GhlCalendar[]> {
  const r = await ghlFetch<{ calendars?: GhlCalendar[] }>(token, '/calendars/', { query: { locationId } })
  return r.calendars ?? []
}

/** First team member of a calendar (team / round-robin calendars require one). */
export async function getCalendarDefaultUser(token: string, calendarId: string): Promise<string | null> {
  const r = await ghlFetch<{ calendar?: { teamMembers?: { userId?: string; isPrimary?: boolean }[] } }>(
    token,
    `/calendars/${calendarId}`,
  )
  const members = r.calendar?.teamMembers ?? []
  const primary = members.find((m) => m.isPrimary && m.userId) ?? members.find((m) => m.userId)
  return primary?.userId ?? null
}

export async function listUsers(token: string, locationId: string): Promise<GhlUser[]> {
  const r = await ghlFetch<{ users?: GhlUser[] }>(token, '/users/', { query: { locationId } })
  return r.users ?? []
}

export async function upsertContact(
  token: string,
  locationId: string,
  c: { name: string; phone?: string | null; email?: string | null },
): Promise<string> {
  const [firstName, ...rest] = c.name.trim().split(/\s+/)
  const r = await ghlFetch<{ contact?: { id: string } }>(token, '/contacts/upsert', {
    method: 'POST',
    body: {
      locationId,
      firstName,
      lastName: rest.join(' ') || undefined,
      name: c.name,
      phone: c.phone || undefined,
      email: c.email || undefined,
      source: 'GlowBook',
    },
  })
  if (!r.contact?.id) throw new GhlError('GoHighLevel: contact non créé', 500)
  return r.contact.id
}

export type GhlContactHit = { id: string; name: string; phone: string | null; email: string | null }

/** Searches the location's contacts (name, phone or email). */
export async function searchContacts(token: string, locationId: string, query: string, limit = 8): Promise<GhlContactHit[]> {
  const r = await ghlFetch<{ contacts?: { id: string; contactName?: string; firstName?: string; lastName?: string; name?: string; phone?: string; email?: string }[] }>(
    token,
    '/contacts/',
    { query: { locationId, query, limit: String(limit) } },
  )
  return (r.contacts ?? []).map((c) => ({
    id: c.id,
    name: (c.contactName || c.name || [c.firstName, c.lastName].filter(Boolean).join(' ') || c.phone || c.email || 'Contact').trim(),
    phone: c.phone ?? null,
    email: c.email ?? null,
  }))
}

type RawContact = { id: string; contactName?: string; firstName?: string; lastName?: string; name?: string; phone?: string; email?: string }
function toHit(c: RawContact): GhlContactHit {
  return {
    id: c.id,
    name: (c.contactName || c.name || [c.firstName, c.lastName].filter(Boolean).join(' ') || c.phone || c.email || 'Contact').trim(),
    phone: c.phone ?? null,
    email: c.email ?? null,
  }
}

/** Most recently added contacts (newest leads first). */
export async function recentContacts(token: string, locationId: string, limit = 10): Promise<GhlContactHit[]> {
  try {
    const r = await ghlFetch<{ contacts?: RawContact[] }>(token, '/contacts/search', {
      method: 'POST',
      body: { locationId, pageLimit: limit, sort: [{ field: 'dateAdded', direction: 'desc' }] },
    })
    return (r.contacts ?? []).map(toHit)
  } catch {
    const r = await ghlFetch<{ contacts?: RawContact[] }>(token, '/contacts/', { query: { locationId, limit: String(limit) } })
    return (r.contacts ?? []).map(toHit)
  }
}

export type GhlAppointment = {
  id: string
  calendarId?: string
  contactId?: string
  title?: string
  startTime?: string
  endTime?: string
  appointmentStatus?: string
  assignedUserId?: string
  notes?: string
}

export async function getAppointment(token: string, eventId: string): Promise<GhlAppointment | null> {
  try {
    const r = await ghlFetch<{ appointment?: GhlAppointment; event?: GhlAppointment }>(
      token,
      `/calendars/events/appointments/${eventId}`,
    )
    return r.appointment ?? r.event ?? null
  } catch (e) {
    if (e instanceof GhlError && e.status === 404) return null
    throw e
  }
}

export async function getContact(
  token: string,
  contactId: string,
): Promise<{ id: string; name?: string; firstName?: string; lastName?: string; phone?: string; email?: string } | null> {
  try {
    const r = await ghlFetch<{ contact?: { id: string; name?: string; firstName?: string; lastName?: string; phone?: string; email?: string } }>(
      token,
      `/contacts/${contactId}`,
    )
    return r.contact ?? null
  } catch (e) {
    if (e instanceof GhlError && e.status === 404) return null
    throw e
  }
}

export async function createAppointment(token: string, body: Record<string, unknown>): Promise<string> {
  const r = await ghlFetch<{ id?: string; appointment?: { id: string } }>(token, '/calendars/events/appointments', {
    method: 'POST',
    body,
  })
  const id = r.id ?? r.appointment?.id
  if (!id) throw new GhlError('GoHighLevel: rendez-vous non créé', 500)
  return id
}

export async function updateAppointment(token: string, eventId: string, body: Record<string, unknown>): Promise<void> {
  await ghlFetch(token, `/calendars/events/appointments/${eventId}`, { method: 'PUT', body })
}

export async function deleteEvent(token: string, eventId: string): Promise<void> {
  try {
    await ghlFetch(token, `/calendars/events/${eventId}`, { method: 'DELETE', body: {} })
  } catch (e) {
    if (e instanceof GhlError && e.status === 404) return
    throw e
  }
}

// GlowBook status ↔ GoHighLevel appointmentStatus
export function toGhlStatus(status: string): string {
  switch (status) {
    case 'pending':
      return 'new'
    case 'confirmed':
      return 'confirmed'
    case 'cancelled':
      return 'cancelled'
    case 'completed':
      return 'showed'
    case 'no_show':
      return 'noshow'
    default:
      return 'new'
  }
}

export function fromGhlStatus(status: string | undefined | null): 'pending' | 'confirmed' | 'cancelled' | 'completed' | 'no_show' {
  switch ((status ?? '').toLowerCase().replace(/[^a-z]/g, '')) {
    case 'confirmed':
    case 'booked':
      return 'confirmed'
    case 'cancelled':
    case 'canceled':
    case 'invalid':
      return 'cancelled'
    case 'showed':
    case 'show':
      return 'completed'
    case 'noshow':
      return 'no_show'
    default:
      return 'pending'
  }
}

// ─── Contact custom fields ───────────────────────────────────────────────────

type GhlCustomField = { id: string; name: string; fieldKey?: string; model?: string }

/** Finds (or creates) a TEXT contact custom field by name. */
export async function ensureContactField(token: string, locationId: string, name: string): Promise<GhlCustomField> {
  const r = await ghlFetch<{ customFields?: GhlCustomField[] }>(token, `/locations/${locationId}/customFields`, {
    query: { model: 'contact' },
  })
  const found = (r.customFields ?? []).find((f) => f.name.trim().toLowerCase() === name.toLowerCase())
  if (found) return found
  const c = await ghlFetch<{ customField?: GhlCustomField }>(token, `/locations/${locationId}/customFields`, {
    method: 'POST',
    body: { name, dataType: 'TEXT', model: 'contact', placeholder: name },
  })
  if (!c.customField?.id) throw new GhlError('GoHighLevel: champ personnalisé non créé', 500)
  return c.customField
}

export async function setContactField(
  token: string,
  contactId: string,
  field: { id: string } | { key: string },
  value: string,
): Promise<void> {
  await ghlFetch(token, `/contacts/${contactId}`, {
    method: 'PUT',
    body: { customFields: [{ ...field, field_value: value }] },
  })
}
