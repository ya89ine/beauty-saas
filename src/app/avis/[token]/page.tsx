import type { Metadata } from 'next'
import { createAdminClient } from '@/lib/supabase/admin'
import { BrandLogo } from '@/components/brand-logo'
import { ReviewForm } from './review-form'

export const metadata: Metadata = { title: 'Votre avis', robots: { index: false } }
export const dynamic = 'force-dynamic'

export default async function ReviewPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const admin = createAdminClient()
  const { data: review } = await admin
    .from('appointment_reviews')
    .select('token, rating, submitted_at, clinic_id, staff_id, appointment_id')
    .eq('token', token)
    .maybeSingle()

  let clinicName = ''
  let staffName: string | null = null
  let serviceName: string | null = null
  let firstName = ''
  let googleUrl: string | null = null
  if (review) {
    const [{ data: clinic }, { data: apt }, { data: staff }] = await Promise.all([
      admin.from('clinics').select('name, google_review_url').eq('id', review.clinic_id).maybeSingle(),
      admin.from('appointments').select('client_name, service:services(name)').eq('id', review.appointment_id).maybeSingle(),
      review.staff_id ? admin.from('staff').select('name').eq('id', review.staff_id).maybeSingle() : Promise.resolve({ data: null }),
    ])
    clinicName = clinic?.name ?? ''
    googleUrl = clinic?.google_review_url ?? null
    staffName = staff?.name?.split(' ')[0] ?? null
    serviceName = (apt?.service as unknown as { name: string } | null)?.name ?? null
    firstName = (apt?.client_name ?? '').split(' ')[0]
  }

  return (
    <div className="bg-surface-gradient flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 flex justify-center">
          <BrandLogo />
        </div>
        <div className="rounded-2xl border border-border bg-card p-6 shadow-card sm:p-8">
          {!review ? (
            <p className="text-center text-sm text-muted-foreground">Ce lien n’est plus valide. Merci pour votre visite !</p>
          ) : (
            <ReviewForm
              token={review.token}
              alreadyDone={!!review.submitted_at}
              clinicName={clinicName}
              staffName={staffName}
              serviceName={serviceName}
              firstName={firstName}
              googleUrl={review.submitted_at && (review.rating ?? 0) >= 4 ? googleUrl : null}
            />
          )}
        </div>
      </div>
    </div>
  )
}
