import { NextRequest, NextResponse } from 'next/server'
import { timingSafeEqual } from 'crypto'
import { createAdminClient } from '@/lib/supabase/admin'
import { handleGhlWebhook, WebhookRejected } from '@/lib/ghl/sync'

// Receives GoHighLevel workflow webhooks (contact created/updated, appointment
// booked/rescheduled/cancelled) for one clinic:
//   POST /api/ghl/webhook?clinic=<clinic id>[&secret=<clinic webhook secret>]
// The secret can also be sent in the `x-glowbook-secret` header. Without it,
// the request is only used as a notification: the appointment/contact is
// re-fetched from the clinic's own OnePercent location with the stored key,
// and nothing from the request body is trusted.
export async function POST(req: NextRequest) {
  const clinicId = req.nextUrl.searchParams.get('clinic') ?? ''
  const secret = req.headers.get('x-glowbook-secret') ?? req.nextUrl.searchParams.get('secret') ?? ''
  if (!/^[0-9a-f-]{36}$/i.test(clinicId)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const admin = createAdminClient()
  const { data: clinic } = await admin
    .from('clinics')
    .select('id, ghl_webhook_secret')
    .eq('id', clinicId)
    .maybeSingle()
  const expected = clinic?.ghl_webhook_secret ?? ''
  const trusted =
    !!secret &&
    !!expected &&
    expected.length === secret.length &&
    timingSafeEqual(Buffer.from(expected), Buffer.from(secret))
  if (!clinic || (secret && !trusted)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  let payload: Record<string, unknown>
  try {
    payload = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  try {
    const result = await handleGhlWebhook(clinic.id, payload, { trusted })
    return NextResponse.json({ ok: true, ...result })
  } catch (e) {
    if (e instanceof WebhookRejected) {
      return NextResponse.json({ error: 'Rejected' }, { status: 403 })
    }
    console.error('[ghl-webhook] failed', e)
    return NextResponse.json({ error: 'Sync failed' }, { status: 500 })
  }
}
