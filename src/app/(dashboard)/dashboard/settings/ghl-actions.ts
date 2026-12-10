'use server'

import { randomBytes } from 'crypto'
import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { getAuthorizedClinic } from '@/lib/get-clinic'
import * as ghl from '@/lib/ghl/client'
import { getGhlConfig, pushAppointmentToGhl } from '@/lib/ghl/sync'

type Result = { error?: string; success?: boolean; count?: number }

export type GhlStatus = {
  connected: boolean
  locationId: string | null
  calendarId: string | null
  webhookUrl: string | null
  calendars: { id: string; name: string }[]
  users: { id: string; name: string }[]
  staff: { id: string; name: string; ghl_user_id: string | null }[]
  error?: string
}

function userName(u: ghl.GhlUser): string {
  return u.name || [u.firstName, u.lastName].filter(Boolean).join(' ') || u.email || u.id
}

export async function loadGhlStatus(origin: string): Promise<GhlStatus> {
  const empty: GhlStatus = { connected: false, locationId: null, calendarId: null, webhookUrl: null, calendars: [], users: [], staff: [] }
  const auth = await getAuthorizedClinic({ manage: true })
  if ('error' in auth) return { ...empty, error: auth.error }

  const admin = createAdminClient()
  const [{ data: clinic }, { data: staff }] = await Promise.all([
    admin
      .from('clinics')
      .select('id, ghl_location_id, ghl_token, ghl_calendar_id, ghl_webhook_secret')
      .eq('id', auth.clinicId)
      .single(),
    admin.from('staff').select('id, name, ghl_user_id').eq('clinic_id', auth.clinicId).order('name'),
  ])
  if (!clinic) return empty

  const webhookUrl = clinic.ghl_webhook_secret
    ? `${origin}/api/ghl/webhook?clinic=${clinic.id}&secret=${clinic.ghl_webhook_secret}`
    : null
  const base = { ...empty, locationId: clinic.ghl_location_id, calendarId: clinic.ghl_calendar_id, webhookUrl, staff: staff ?? [] }
  if (!clinic.ghl_token || !clinic.ghl_location_id) return base

  try {
    const [calendars, users] = await Promise.all([
      ghl.listCalendars(clinic.ghl_token, clinic.ghl_location_id),
      ghl.listUsers(clinic.ghl_token, clinic.ghl_location_id).catch(() => [] as ghl.GhlUser[]),
    ])
    return {
      ...base,
      connected: true,
      calendars: calendars.map((c) => ({ id: c.id, name: c.name })),
      users: users.map((u) => ({ id: u.id, name: userName(u) })),
    }
  } catch (e) {
    return { ...base, error: e instanceof Error ? e.message : 'Connexion impossible' }
  }
}

export async function connectGhl(formData: FormData): Promise<Result> {
  const auth = await getAuthorizedClinic({ manage: true })
  if ('error' in auth) return { error: auth.error }

  const locationId = ((formData.get('location_id') as string) ?? '').trim()
  const token = ((formData.get('token') as string) ?? '').trim()
  if (!locationId) return { error: 'L’identifiant du compte (Location ID) est obligatoire' }
  if (!/^[A-Za-z0-9]{15,30}$/.test(locationId)) {
    return { error: 'Location ID invalide : il contient uniquement des lettres et des chiffres (ex. GSSIk4j88qkRfKED0ezZ). Vérifiez que le navigateur n’a rien ajouté.' }
  }
  if (token && !token.startsWith('pit-')) {
    return { error: 'Clé invalide : une clé d’intégration privée OnePercent commence par « pit- ». Le navigateur a peut-être rempli un mot de passe à la place.' }
  }

  const admin = createAdminClient()
  const { data: clinic } = await admin
    .from('clinics')
    .select('ghl_token, ghl_webhook_secret')
    .eq('id', auth.clinicId)
    .single()
  const finalToken = token || clinic?.ghl_token || ''
  if (!finalToken) return { error: 'La clé d’intégration privée est obligatoire' }

  try {
    await ghl.listCalendars(finalToken, locationId)
  } catch (e) {
    return { error: 'Connexion refusée par OnePercent. Vérifiez la clé et le Location ID. (' + (e instanceof Error ? e.message : '') + ')' }
  }

  const { error } = await admin
    .from('clinics')
    .update({
      ghl_location_id: locationId,
      ghl_token: finalToken,
      ghl_webhook_secret: clinic?.ghl_webhook_secret || randomBytes(24).toString('hex'),
    })
    .eq('id', auth.clinicId)
  if (error) return { error: 'Impossible d’enregistrer la connexion' }

  revalidatePath('/dashboard/settings')
  return { success: true }
}

export async function disconnectGhl(): Promise<Result> {
  const auth = await getAuthorizedClinic({ manage: true })
  if ('error' in auth) return { error: auth.error }
  const admin = createAdminClient()
  await admin
    .from('clinics')
    .update({ ghl_token: null, ghl_location_id: null, ghl_calendar_id: null })
    .eq('id', auth.clinicId)
  revalidatePath('/dashboard/settings')
  return { success: true }
}

export async function saveGhlCalendar(calendarId: string): Promise<Result> {
  const auth = await getAuthorizedClinic({ manage: true })
  if ('error' in auth) return { error: auth.error }
  const admin = createAdminClient()
  const { error } = await admin
    .from('clinics')
    .update({ ghl_calendar_id: calendarId || null })
    .eq('id', auth.clinicId)
  if (error) return { error: 'Impossible d’enregistrer l’agenda' }
  revalidatePath('/dashboard/settings')
  return { success: true }
}

export async function saveStaffGhlUser(staffId: string, ghlUserId: string): Promise<Result> {
  const auth = await getAuthorizedClinic({ manage: true })
  if ('error' in auth) return { error: auth.error }
  const admin = createAdminClient()
  const { error } = await admin
    .from('staff')
    .update({ ghl_user_id: ghlUserId || null })
    .eq('id', staffId)
    .eq('clinic_id', auth.clinicId)
  if (error) return { error: 'Impossible d’enregistrer' }
  return { success: true }
}

/** Sends every upcoming GlowBook appointment to the OnePercent calendar. */
export async function syncUpcomingToGhl(): Promise<Result> {
  const auth = await getAuthorizedClinic({ manage: true })
  if ('error' in auth) return { error: auth.error }
  const admin = createAdminClient()
  if (!(await getGhlConfig(admin, auth.clinicId))) {
    return { error: 'Connectez OnePercent et choisissez un agenda d’abord' }
  }
  const { data: apts } = await admin
    .from('appointments')
    .select('id')
    .eq('clinic_id', auth.clinicId)
    .gte('starts_at', new Date().toISOString())
    .neq('status', 'cancelled')
    .order('starts_at')
    .limit(200)
  let count = 0
  for (const a of apts ?? []) {
    try {
      await pushAppointmentToGhl(a.id)
      count++
    } catch (e) {
      console.error('[ghl-sync] bulk push failed for', a.id, e)
    }
  }
  return { success: true, count }
}
