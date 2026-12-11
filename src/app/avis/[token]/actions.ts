'use server'

import { createAdminClient } from '@/lib/supabase/admin'
import { notifyClinic } from '@/lib/push'

export async function submitReview(
  token: string,
  rating: number,
  comment: string,
): Promise<{ error?: string; googleUrl?: string | null }> {
  const r = Math.round(Number(rating))
  if (!(r >= 1 && r <= 5)) return { error: 'Merci de choisir une note de 1 à 5 étoiles.' }
  const text = comment.trim().slice(0, 1000) || null

  const admin = createAdminClient()
  const { data: review } = await admin
    .from('appointment_reviews')
    .select('id, clinic_id, staff_id, submitted_at, appointment_id')
    .eq('token', token)
    .maybeSingle()
  if (!review) return { error: 'Ce lien n’est plus valide.' }
  if (review.submitted_at) return { error: 'Merci, votre avis a déjà été enregistré.' }

  const { error } = await admin
    .from('appointment_reviews')
    .update({ rating: r, comment: text, submitted_at: new Date().toISOString() })
    .eq('id', review.id)
  if (error) return { error: 'Une erreur est survenue. Merci de réessayer.' }

  const [{ data: clinic }, { data: apt }, { data: staff }] = await Promise.all([
    admin.from('clinics').select('google_review_url').eq('id', review.clinic_id).maybeSingle(),
    admin.from('appointments').select('client_name, service:services(name)').eq('id', review.appointment_id).maybeSingle(),
    review.staff_id ? admin.from('staff').select('name').eq('id', review.staff_id).maybeSingle() : Promise.resolve({ data: null }),
  ])

  if (r <= 2) {
    const svc = (apt?.service as unknown as { name: string } | null)?.name
    await notifyClinic(review.clinic_id, {
      title: `Avis négatif (${r}★) — à traiter`,
      body: `${apt?.client_name ?? 'Une cliente'}${staff?.name ? ' avec ' + staff.name : ''}${svc ? ' · ' + svc : ''}${text ? ' : « ' + text.slice(0, 80) + ' »' : ''}`,
      url: '/dashboard/staff-performance',
      tag: `review-${review.id}`,
    })
  }
  return { googleUrl: r >= 4 ? clinic?.google_review_url ?? null : null }
}
