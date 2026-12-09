import { unstable_noStore as noStore } from 'next/cache'
import { getMembership } from '@/lib/membership'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { DashboardShell } from '@/components/dashboard/shell'

export const dynamic = 'force-dynamic'

// Note: this layout lives under app/(dashboard) and only applies to URLs in
// that route group (i.e. /dashboard/*). It can NEVER run for /admin because
// /admin is a separate top-level route segment with its own layout.
// The /admin gate is fully owned by src/proxy.ts.
export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  noStore()

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  const membership = await getMembership(user.id)
  if (!membership) redirect('/onboarding')

  const clinic = { id: membership.clinicId, name: membership.clinicName, slug: membership.clinicSlug }

  return (
    <DashboardShell user={user} clinic={clinic} role={membership.role}>
      {children}
    </DashboardShell>
  )
}
