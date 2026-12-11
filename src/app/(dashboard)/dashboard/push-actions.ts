'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getMembership } from '@/lib/membership'
import { getVapidKeys, notifyClinic } from '@/lib/push'

export async function getPushPublicKey(): Promise<string> {
  const { publicKey } = await getVapidKeys()
  return publicKey
}

type Sub = { endpoint: string; keys?: { p256dh?: string; auth?: string } }

export async function savePushSubscription(sub: Sub, userAgent: string): Promise<{ error?: string }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Session expirée, reconnectez-vous.' }
  const m = await getMembership(user.id)
  if (!m) return { error: 'Aucun centre associé à ce compte.' }
  if (!sub?.endpoint || !sub.keys?.p256dh || !sub.keys?.auth) return { error: 'Abonnement invalide.' }

  const admin = createAdminClient()
  const { error } = await admin.from('push_subscriptions').upsert(
    {
      user_id: user.id,
      clinic_id: m.clinicId,
      role: m.role,
      staff_id: m.staffId,
      endpoint: sub.endpoint,
      p256dh: sub.keys.p256dh,
      auth: sub.keys.auth,
      user_agent: userAgent.slice(0, 300),
    },
    { onConflict: 'endpoint' },
  )
  if (error) return { error: 'Impossible d’activer les notifications.' }
  return {}
}

export async function removePushSubscription(endpoint: string): Promise<void> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return
  await createAdminClient().from('push_subscriptions').delete().eq('endpoint', endpoint).eq('user_id', user.id)
}

export async function sendTestPush(): Promise<{ sent: number }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { sent: 0 }
  const m = await getMembership(user.id)
  if (!m) return { sent: 0 }
  const sent = await notifyClinic(
    m.clinicId,
    { title: 'Notifications activées', body: 'Vous serez prévenue à chaque nouvelle réservation.', url: '/dashboard', tag: 'test' },
    { onlyUserId: user.id },
  )
  return { sent }
}
