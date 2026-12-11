import type { Metadata } from 'next'
import { getMembership, canManage } from '@/lib/membership'
import { clinicTz, zonedParts, zonedToUtc } from '@/lib/tz'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { StatsCards } from '@/components/dashboard/stats-cards'
import { UpcomingAppointments } from '@/components/dashboard/upcoming-appointments'
import { AppInstallCard } from '@/components/dashboard/app-install-card'
import { autoCompletePastAppointments } from './appointments/actions'

export const metadata: Metadata = { title: 'Tableau de bord' }

export default async function DashboardPage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  const admin = createAdminClient()
  const membership = await getMembership(user.id)
  const { data: clinic } = membership
    ? await admin.from('clinics').select('id, name, timezone').eq('id', membership.clinicId).maybeSingle()
    : { data: null }

  if (!clinic) {
    return (
      <div className="flex flex-col items-start gap-4">
        <h1 className="text-3xl font-semibold tracking-tight">Bienvenue</h1>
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

  // Bring stale appointments up to date before the dashboard counts them, so
  // "today's schedule" and revenue widgets reflect the just-finished sessions.
  await autoCompletePastAppointments(clinic.id)

  // Day/week/month boundaries in the clinic's time zone (the server runs in UTC).
  const tz = clinicTz(clinic.timezone)
  const now = new Date()
  const p = zonedParts(now, tz)
  const startOfDay   = zonedToUtc(p.year, p.month, p.day, 0, 0, tz)
  const endOfDay     = new Date(zonedToUtc(p.year, p.month, p.day + 1, 0, 0, tz).getTime() - 1)
  const dowIndex     = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].indexOf(p.weekday)
  const startOfWeek  = zonedToUtc(p.year, p.month, p.day - Math.max(0, dowIndex), 0, 0, tz)
  const startOfMonth = zonedToUtc(p.year, p.month, 1, 0, 0, tz)
  const endOfMonth   = new Date(zonedToUtc(p.year, p.month + 1, 1, 0, 0, tz).getTime() - 1)
  const greeting     = p.hour < 12 ? 'Bonjour' : p.hour < 18 ? 'Bon après-midi' : 'Bonsoir'
  const showRevenue  = !!membership && canManage(membership.role)

  type RevenueApt = { starts_at: string; price: number | null; service: { price: number; currency: string } | null }

  const [
    { count: totalClients },
    { count: totalAppointments },
    { count: totalStaff },
    { count: totalServices },
    { data: todayAppointments },
    { count: pendingCount },
    { data: revenueRaw },
    { data: servicesForToday },
    { data: paymentsRaw },
  ] = await Promise.all([
    admin
      .from('clients')
      .select('*', { count: 'exact', head: true })
      .eq('clinic_id', clinic.id),
    admin
      .from('appointments')
      .select('*', { count: 'exact', head: true })
      .eq('clinic_id', clinic.id),
    admin
      .from('staff')
      .select('*', { count: 'exact', head: true })
      .eq('clinic_id', clinic.id),
    admin
      .from('services')
      .select('*', { count: 'exact', head: true })
      .eq('clinic_id', clinic.id),
    admin
      .from('appointments')
      .select('id, starts_at, ends_at, status, client_name, service_id')
      .eq('clinic_id', clinic.id)
      .gte('starts_at', startOfDay.toISOString())
      .lte('starts_at', endOfDay.toISOString())
      .order('starts_at')
      .limit(8),
    admin
      .from('appointments')
      .select('*', { count: 'exact', head: true })
      .eq('clinic_id', clinic.id)
      .eq('status', 'pending'),
    // Revenue: this month's non-cancelled/no_show appointments with service price
    admin
      .from('appointments')
      .select('starts_at, price, service:services(price, currency)')
      .eq('clinic_id', clinic.id)
      .gte('starts_at', startOfMonth.toISOString())
      .lte('starts_at', endOfMonth.toISOString())
      .is('package_id', null)
      .in('status', ['pending', 'confirmed', 'completed']),
    // Service rows referenced by today's appointments — for color stripes.
    admin
      .from('services')
      .select('id, name, color, category')
      .eq('clinic_id', clinic.id),
    // Package payments received this month count as revenue too.
    admin
      .from('package_payments')
      .select('paid_at, amount')
      .eq('clinic_id', clinic.id)
      .gte('paid_at', startOfMonth.toISOString())
      .lte('paid_at', endOfMonth.toISOString()),
  ])

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const revenueApts = [
    ...((revenueRaw ?? []) as unknown as RevenueApt[]),
    ...(paymentsRaw ?? []).map((x) => ({ starts_at: x.paid_at, price: Number(x.amount), service: null })),
  ]
  const currency = revenueApts.find((a) => a.service?.currency)?.service?.currency ?? ''

  function sumRevenue(from: Date, to: Date): number {
    return revenueApts
      .filter((a) => {
        const d = new Date(a.starts_at)
        return d >= from && d <= to
      })
      .reduce((sum, a) => sum + (a.price ?? a.service?.price ?? 0), 0)
  }

  const revenueToday     = sumRevenue(startOfDay, endOfDay)
  const revenueThisWeek  = sumRevenue(startOfWeek, endOfDay)
  const revenueThisMonth = sumRevenue(startOfMonth, endOfMonth)

  return (
    <div className="flex flex-col gap-8">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">
          {greeting}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Voici la journée chez {clinic.name}
        </p>
      </div>

      <AppInstallCard />

      <StatsCards
        totalClients={totalClients ?? 0}
        totalAppointments={totalAppointments ?? 0}
        totalStaff={totalStaff ?? 0}
        totalServices={totalServices ?? 0}
        todayCount={todayAppointments?.length ?? 0}
        pendingCount={pendingCount ?? 0}
        revenueToday={revenueToday}
        revenueThisWeek={revenueThisWeek}
        revenueThisMonth={revenueThisMonth}
        currency={currency}
        showRevenue={showRevenue}
      />

      <UpcomingAppointments
        appointments={todayAppointments ?? []}
        services={servicesForToday ?? []}
        tz={tz}
      />
    </div>
  )
}
