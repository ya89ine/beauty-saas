import { redirect } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase/admin'
import { ensureReviewToken } from '@/lib/reviews'
import { BrandLogo } from '@/components/brand-logo'

export const dynamic = 'force-dynamic'

// Stable link for OnePercent workflows: /avis/c/{{contact.id}}
// Opens the review of this contact's latest completed appointment (21 days).
export default async function ContactReviewRedirect({ params }: { params: Promise<{ contactId: string }> }) {
  const { contactId } = await params
  const admin = createAdminClient()
  if (/^[A-Za-z0-9]{10,40}$/.test(contactId)) {
    const { data: clients } = await admin.from('clients').select('id').eq('ghl_contact_id', contactId)
    const ids = (clients ?? []).map((c) => c.id)
    if (ids.length) {
      const since = new Date(Date.now() - 21 * 24 * 3600 * 1000).toISOString()
      const { data: apts } = await admin
        .from('appointments')
        .select('id')
        .in('client_id', ids)
        .eq('status', 'completed')
        .gte('starts_at', since)
        .order('starts_at', { ascending: false })
        .limit(1)
      if (apts?.[0]) {
        const token = await ensureReviewToken(apts[0].id, admin)
        if (token) redirect(`/avis/${token}`)
      }
    }
  }
  return (
    <div className="bg-surface-gradient flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-md text-center">
        <div className="mb-6 flex justify-center"><BrandLogo /></div>
        <p className="text-sm text-muted-foreground">Merci pour votre visite ! Aucune séance récente à évaluer pour le moment.</p>
      </div>
    </div>
  )
}
