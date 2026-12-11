import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase/admin'
import { Sparkles, MapPin, Phone } from 'lucide-react'
import { getServiceHex } from '@/lib/service-colors'
import { normalizeHours, WEEKDAYS } from '@/lib/hours'
import { clinicTz } from '@/lib/tz'
import { BookingWidget } from './booking-widget'

export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ slug: string }> }

async function loadClinic(slug: string) {
  // Read on the server with the service role: visitors never query clinics
  // directly, and only public fields are selected here.
  const admin = createAdminClient()
  const { data } = await admin
    .from('clinics')
    .select('id, name, phone, address, booking_enabled, opening_hours, timezone')
    .eq('slug', slug)
    .maybeSingle()
  return data
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params
  const clinic = await loadClinic(slug)
  return { title: clinic ? `Réserver — ${clinic.name}` : 'Réserver un rendez-vous' }
}

export default async function PublicBookingPage({ params }: Params) {
  const { slug } = await params
  const clinic = await loadClinic(slug)
  if (!clinic || !clinic.booking_enabled) notFound()

  const admin = createAdminClient()
  const { data: services } = await admin
    .from('services')
    .select('id, name, description, duration_minutes, price, category, color')
    .eq('clinic_id', clinic.id)
    .eq('is_active', true)
    .order('category')
    .order('name')

  const hours = normalizeHours(clinic.opening_hours)
  const openDays = WEEKDAYS.filter((d) => hours[d] !== null)

  return (
    <div className="min-h-screen bg-muted/40">
      <header className="border-b bg-background">
        <div className="mx-auto max-w-2xl px-5 py-7">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary">
              <Sparkles className="h-5 w-5 text-primary-foreground" />
            </div>
            <div>
              <h1 className="text-xl font-semibold">{clinic.name}</h1>
              <p className="text-sm text-muted-foreground">Réservation en ligne</p>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-4 text-sm text-muted-foreground">
            {clinic.address && (
              <span className="flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5" />
                {clinic.address}
              </span>
            )}
            {clinic.phone && (
              <a href={`tel:${clinic.phone}`} className="flex items-center gap-1.5 hover:text-foreground">
                <Phone className="h-3.5 w-3.5" />
                {clinic.phone}
              </a>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-5 py-8">
        <BookingWidget
          slug={slug}
          tz={clinicTz(clinic.timezone)}
          openDays={openDays}
          services={(services ?? []).map((s) => ({
            id: s.id,
            name: s.name,
            description: s.description,
            duration: s.duration_minutes,
            price: Number(s.price),
            category: s.category,
            hex: getServiceHex(s),
          }))}
        />
      </main>

      <footer className="pb-8 text-center text-xs text-muted-foreground">
        Propulsé par <span className="font-medium text-foreground">OnePercent</span>
      </footer>
    </div>
  )
}
