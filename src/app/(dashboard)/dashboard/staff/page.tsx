import type { Metadata } from 'next'
import { clinicIdFor, requireManager } from '@/lib/membership'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { StaffClient } from './staff-client'

export const metadata: Metadata = { title: 'Équipe' }

export default async function StaffPage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect('/login')
  await requireManager(user.id)

  const admin = createAdminClient()

  const { data: clinic } = await admin
    .from('clinics')
    .select('id')
    .eq('id', await clinicIdFor(user.id))
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (!clinic) {
    return (
      <div className="flex flex-col items-start gap-4">
        <h1 className="text-3xl font-semibold tracking-tight">Équipe</h1>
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

  const { data: staffList } = await admin
    .from('staff')
    .select('*')
    .eq('clinic_id', clinic.id)
    .order('name')

  return <StaffClient staffList={staffList ?? []} />
}
