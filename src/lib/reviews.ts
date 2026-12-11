import { randomBytes } from 'crypto'
import { createAdminClient } from '@/lib/supabase/admin'

type Admin = ReturnType<typeof createAdminClient>

export function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || 'https://system.onepercent.marketing').replace(/\/$/, '')
}

/** Returns the review token of an appointment, creating it on first use. */
export async function ensureReviewToken(appointmentId: string, admin: Admin = createAdminClient()): Promise<string | null> {
  const { data: existing } = await admin.from('appointment_reviews').select('token').eq('appointment_id', appointmentId).maybeSingle()
  if (existing) return existing.token
  const { data: apt } = await admin
    .from('appointments')
    .select('id, clinic_id, staff_id, client_id')
    .eq('id', appointmentId)
    .maybeSingle()
  if (!apt) return null
  const token = randomBytes(12).toString('base64url')
  const { error } = await admin.from('appointment_reviews').insert({
    clinic_id: apt.clinic_id,
    appointment_id: apt.id,
    staff_id: apt.staff_id,
    client_id: apt.client_id,
    token,
  })
  if (error) {
    // Raced with another request: read the stored one.
    const { data: again } = await admin.from('appointment_reviews').select('token').eq('appointment_id', appointmentId).maybeSingle()
    return again?.token ?? null
  }
  return token
}

export function reviewUrl(token: string): string {
  return `${siteUrl()}/avis/${token}`
}
