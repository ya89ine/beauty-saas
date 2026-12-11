import webpush from 'web-push'
import { createAdminClient } from '@/lib/supabase/admin'
import { clinicTz } from '@/lib/tz'

type Admin = ReturnType<typeof createAdminClient>

export type PushPayload = {
  title: string
  body: string
  url?: string
  tag?: string
}

let cached: { publicKey: string; privateKey: string } | null = null

/**
 * VAPID keys identify this server to the browsers' push services. They are
 * generated once and kept in the database, so nobody has to copy keys around.
 */
export async function getVapidKeys(admin: Admin = createAdminClient()) {
  if (cached) return cached
  const { data } = await admin.from('app_config').select('key, value').in('key', ['vapid_public', 'vapid_private'])
  let pub = data?.find((r) => r.key === 'vapid_public')?.value
  let priv = data?.find((r) => r.key === 'vapid_private')?.value
  if (!pub || !priv) {
    const keys = webpush.generateVAPIDKeys()
    // ignoreDuplicates: if two requests race, the first stored pair wins.
    await admin.from('app_config').upsert(
      [
        { key: 'vapid_public', value: keys.publicKey },
        { key: 'vapid_private', value: keys.privateKey },
      ],
      { onConflict: 'key', ignoreDuplicates: true },
    )
    const { data: again } = await admin.from('app_config').select('key, value').in('key', ['vapid_public', 'vapid_private'])
    pub = again?.find((r) => r.key === 'vapid_public')?.value ?? keys.publicKey
    priv = again?.find((r) => r.key === 'vapid_private')?.value ?? keys.privateKey
  }
  cached = { publicKey: pub, privateKey: priv }
  return cached
}

/**
 * Sends a notification to the clinic's owner/managers, plus the assigned
 * practitioner when there is one. Never throws: notifications are a bonus.
 */
export async function notifyClinic(
  clinicId: string,
  payload: PushPayload,
  opts: { staffId?: string | null; onlyUserId?: string } = {},
): Promise<number> {
  try {
    const admin = createAdminClient()
    let query = admin.from('push_subscriptions').select('id, endpoint, p256dh, auth, role, staff_id, user_id').eq('clinic_id', clinicId)
    if (opts.onlyUserId) query = query.eq('user_id', opts.onlyUserId)
    const { data: subs } = await query
    const targets = (subs ?? []).filter(
      (s) => opts.onlyUserId || s.role === 'owner' || s.role === 'manager' || (opts.staffId && s.staff_id === opts.staffId),
    )
    if (!targets.length) return 0

    const keys = await getVapidKeys(admin)
    const site = (process.env.NEXT_PUBLIC_SITE_URL || 'https://system.onepercent.marketing').replace(/\/$/, '')
    webpush.setVapidDetails(`mailto:contact@onepercent.marketing`, keys.publicKey, keys.privateKey)
    const body = JSON.stringify({ ...payload, url: payload.url ?? '/dashboard' })

    let sent = 0
    await Promise.all(
      targets.map(async (s) => {
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, {
            TTL: 60 * 60 * 12,
            urgency: 'high',
            topic: payload.tag?.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32) || undefined,
          })
          sent++
        } catch (e) {
          const code = (e as { statusCode?: number }).statusCode
          // Expired / unsubscribed device: forget it.
          if (code === 404 || code === 410) await admin.from('push_subscriptions').delete().eq('id', s.id)
          else console.error('[push] send failed', code, site)
        }
      }),
    )
    return sent
  } catch (e) {
    console.error('[push] notifyClinic failed', e)
    return 0
  }
}

/** "lun. 14 déc. à 10:00" in the clinic's timezone. */
export function formatWhen(iso: string, tz: string | null | undefined): string {
  const d = new Date(iso)
  const zone = clinicTz(tz)
  const day = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: zone }).format(d)
  const time = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: zone }).format(d)
  return `${day} à ${time}`
}
