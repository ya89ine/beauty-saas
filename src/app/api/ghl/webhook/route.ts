import { NextRequest, NextResponse } from 'next/server'
import { timingSafeEqual } from 'crypto'
import { createAdminClient } from '@/lib/supabase/admin'
import { handleGhlWebhook } from '@/lib/ghl/sync'

// Receives GoHighLevel workflow webhooks (contact created/updated, appointment
// booked/rescheduled/cancelled) for one clinic:
//   POST /api/ghl/webhook?clinic=<clinic id>&secret=<clinic webhook secret>
// The secret can also be sent in the `x-glowbook-secret` header.
export async function POST(req: NextRequest) {
  const clinicId = req.nextUrl.searchParams.get('clinic') ?? ''
  const secret = req.headers.get('x-glowbook-secret') ?? req.nextUrl.searchParams.get('secret') ?? ''
  if (!/^[0-9a-f-]{36}$/i.test(clinicId) || !secret) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const admin = createAdminClient()
  const { data: clinic } = await admin
    .from('clinics')
    .select('id, ghl_webhook_secret')
    .eq('id', clinicId)
    .maybeSingle()
  const expected = clinic?.ghl_webhook_secret ?? ''
  const ok =
    !!expected &&
    expected.length === secret.length &&
    timingSafeEqual(Buffer.from(expected), Buffer.from(secret))
  if (!clinic || !ok) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  let payload: Record<string, unknown>
  try {
    payload = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  try {
    const result = await handleGhlWebhook(clinic.id, payload)
    return NextResponse.json({ ok: true, ...result })
  } catch (e) {
    console.error('[ghl-webhook] failed', e)
    return NextResponse.json({ error: 'Sync failed' }, { status: 500 })
  }
}
