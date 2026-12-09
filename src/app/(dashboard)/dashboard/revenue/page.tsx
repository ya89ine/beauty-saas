import type { Metadata } from 'next'
import { clinicIdFor, requireManager } from '@/lib/membership'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { RevenueClient } from './revenue-client'

export const metadata: Metadata = { title: 'Chiffre d’affaires' }

export default async function RevenuePage() {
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
        <h1 className="text-3xl font-semibold tracking-tight">Chiffre d’affaires</h1>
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

  const [{ data: rawApts }, { data: staffList }, { data: payments }] = await Promise.all([
    // Sessions taken from a package are paid through the package itself, so
    // only single sessions are listed here; package money comes from
    // package_payments below.
    admin
      .from('appointments')
      .select(
        'id, starts_at, ends_at, status, client_name, staff_id, price, is_paid, service:services(name, price, currency), staff:staff(name)',
      )
      .eq('clinic_id', clinic.id)
      .is('package_id', null)
      .in('status', ['pending', 'confirmed', 'completed'])
      .order('starts_at', { ascending: false }),
    admin
      .from('staff')
      .select('id, name')
      .eq('clinic_id', clinic.id)
      .order('name'),
    admin
      .from('package_payments')
      .select('id, amount, paid_at, payment_method, package:treatment_packages(package_name, client:clients(name))')
      .eq('clinic_id', clinic.id)
      .order('paid_at', { ascending: false }),
  ])

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const appointments = (rawApts ?? []) as any[]
  for (const p of payments ?? []) {
    const pkg = p.package as unknown as { package_name: string; client: { name: string } | null } | null
    appointments.push({
      id: `pay-${p.id}`,
      starts_at: p.paid_at,
      ends_at: p.paid_at,
      status: 'payment',
      client_name: pkg?.client?.name ?? '—',
      staff_id: null,
      price: Number(p.amount),
      is_paid: true,
      readonly: true,
      service: { name: `Forfait · ${pkg?.package_name ?? ''}`, price: Number(p.amount), currency: 'MAD' },
      staff: null,
    })
  }
  appointments.sort((a, b) => (a.starts_at < b.starts_at ? 1 : -1))

  return (
    <RevenueClient appointments={appointments} staffList={staffList ?? []} />
  )
}
