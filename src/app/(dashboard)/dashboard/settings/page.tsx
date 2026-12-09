import type { Metadata } from 'next'
import { clinicIdFor, requireManager } from '@/lib/membership'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { headers } from 'next/headers'
import { SettingsClient } from './settings-client'
import { GhlSettings } from './ghl-settings'
import { loadGhlStatus } from './ghl-actions'

export const metadata: Metadata = { title: 'Paramètres' }

export default async function SettingsPage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect('/login')
  await requireManager(user.id)

  const admin = createAdminClient()
  const { data: clinic } = await admin
    .from('clinics')
    .select('*')
    .eq('id', await clinicIdFor(user.id))
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (!clinic) {
    return (
      <div className="flex flex-col items-start gap-4">
        <h1 className="text-3xl font-semibold tracking-tight">Paramètres</h1>
        <p className="text-sm text-muted-foreground">
          Vous n’avez pas encore de centre.
        </p>
        <Link
          href="/onboarding"
          className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground shadow hover:bg-primary/90"
        >
          Créer mon centre
        </Link>
      </div>
    )
  }

  // Never send the OnePercent credentials to the browser.
  const safeClinic = { ...clinic, ghl_token: null, ghl_webhook_secret: null }

  const h = await headers()
  const origin = `${h.get('x-forwarded-proto') ?? 'https'}://${h.get('x-forwarded-host') ?? h.get('host')}`
  const ghlStatus = await loadGhlStatus(origin)

  return (
    <SettingsClient clinic={safeClinic}>
      <GhlSettings status={ghlStatus} />
    </SettingsClient>
  )
}
