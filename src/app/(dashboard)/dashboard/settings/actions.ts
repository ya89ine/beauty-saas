'use server'

import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { getAuthorizedClinic } from '@/lib/get-clinic'
import { WEEKDAYS, normalizeHours } from '@/lib/hours'

type Result = { error?: string; success?: boolean }

export async function updateClinic(
  _ignoredClinicId: string,
  formData: FormData
): Promise<Result> {
  // Always derive clinicId server-side — never trust the client-supplied ID.
  const auth = await getAuthorizedClinic({ manage: true })
  if ('error' in auth) return { error: auth.error }
  const { clinicId } = auth

  const name = ((formData.get('name') as string) ?? '').trim()
  if (!name) return { error: 'Le nom du centre est obligatoire' }

  const rawHours: Record<string, { open: string; close: string } | null> = {}
  for (const d of WEEKDAYS) {
    if (formData.get(`closed_${d}`) === 'on') {
      rawHours[d] = null
      continue
    }
    const open = (formData.get(`open_${d}`) as string) ?? ''
    const close = (formData.get(`close_${d}`) as string) ?? ''
    if (open >= close) return { error: 'Horaires invalides : l’heure de fermeture doit être après l’ouverture' }
    rawHours[d] = { open, close }
  }

  const admin = createAdminClient()
  const { error } = await admin
    .from('clinics')
    .update({
      name,
      email: (formData.get('email') as string) || null,
      phone: (formData.get('phone') as string) || null,
      address: (formData.get('address') as string) || null,
      timezone: (formData.get('timezone') as string) || 'Africa/Casablanca',
      booking_enabled: formData.get('booking_enabled') === 'on',
      google_review_url: ((formData.get('google_review_url') as string) || '').trim() || null,
      opening_hours: normalizeHours(rawHours),
    })
    .eq('id', clinicId)

  if (error) return { error: 'Impossible d’enregistrer : ' + error.message }

  revalidatePath('/dashboard/settings')
  revalidatePath('/dashboard', 'layout')
  return { success: true }
}
