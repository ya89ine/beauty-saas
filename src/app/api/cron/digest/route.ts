import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { clinicTz, zonedDateKey, zonedParts, zonedToUtc } from '@/lib/tz'
import { notifyClinic } from '@/lib/push'

// Morning summary, called once a day by Vercel Cron (see vercel.json).
// Each clinic gets at most one summary per local day, so extra calls are harmless.
export const dynamic = 'force-dynamic'

export async function GET() {
  const admin = createAdminClient()
  const { data: subs } = await admin.from('push_subscriptions').select('clinic_id')
  const clinicIds = [...new Set((subs ?? []).map((s) => s.clinic_id))]
  let sentTo = 0

  for (const clinicId of clinicIds) {
    const { data: clinic } = await admin.from('clinics').select('id, timezone').eq('id', clinicId).maybeSingle()
    if (!clinic) continue
    const tz = clinicTz(clinic.timezone)
    const now = new Date()
    const today = zonedDateKey(now, tz)

    const guardKey = `digest:${clinicId}`
    const { data: guard } = await admin.from('app_config').select('value').eq('key', guardKey).maybeSingle()
    if (guard?.value === today) continue

    const p = zonedParts(now, tz)
    const from = zonedToUtc(p.year, p.month, p.day, 0, 0, tz)
    const to = new Date(from.getTime() + 24 * 3600 * 1000)
    const { data: apts } = await admin
      .from('appointments')
      .select('starts_at, client_name, status, service:services(name)')
      .eq('clinic_id', clinicId)
      .in('status', ['pending', 'confirmed'])
      .gte('starts_at', from.toISOString())
      .lt('starts_at', to.toISOString())
      .order('starts_at', { ascending: true })

    await admin.from('app_config').upsert({ key: guardKey, value: today, updated_at: new Date().toISOString() })
    const list = apts ?? []
    if (!list.length) continue

    const first = list[0]
    const time = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: tz }).format(new Date(first.starts_at))
    const svc = (first.service as unknown as { name: string } | null)?.name
    const pending = list.filter((a) => a.status === 'pending').length
    await notifyClinic(clinicId, {
      title: `Aujourd’hui : ${list.length} rendez-vous`,
      body:
        `Premier à ${time} — ${first.client_name}${svc ? ' (' + svc + ')' : ''}` +
        (pending ? ` · ${pending} à confirmer` : ''),
      url: '/dashboard/appointments',
      tag: `digest-${today}`,
    })
    sentTo++
  }

  return NextResponse.json({ ok: true, clinics: sentTo })
}
