import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getMembership, canManage } from '@/lib/membership'
import { clinicTz, zonedParts, zonedToUtc } from '@/lib/tz'
import { StaffPerformanceClient, type StaffStats, type HistoryRow, type ReviewRow } from './staff-performance-client'

export const metadata: Metadata = { title: 'Performance de l’équipe' }

type AptRow = {
  id: string
  starts_at: string
  ends_at: string
  status: string
  staff_id: string | null
  client_id: string | null
  client_name: string
  price: number | null
  package_id: string | null
  service: { name: string; price: number } | null
  package: { total_price: number; total_sessions: number } | null
}

function monthBounds(y: number, m: number, tz: string) {
  const start = zonedToUtc(y, m, 1, 0, 0, tz)
  const next = m === 12 ? zonedToUtc(y + 1, 1, 1, 0, 0, tz) : zonedToUtc(y, m + 1, 1, 0, 0, tz)
  return { start, next }
}

function aptValue(a: AptRow): number {
  if (a.package_id && a.package && a.package.total_sessions > 0) {
    return Math.round(Number(a.package.total_price) / a.package.total_sessions)
  }
  return Number(a.price ?? a.service?.price ?? 0)
}

export default async function StaffPerformancePage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const membership = await getMembership(user.id)
  if (!membership) redirect('/onboarding')
  const manager = canManage(membership.role)
  if (!manager && !membership.staffId) redirect('/dashboard/appointments')

  const admin = createAdminClient()
  const { data: clinic } = await admin.from('clinics').select('id, timezone').eq('id', membership.clinicId).single()
  const tz = clinicTz(clinic?.timezone)

  const { m } = await searchParams
  const now = zonedParts(new Date(), tz)
  let year = now.year
  let month = now.month
  const parsed = /^(\d{4})-(\d{2})$/.exec(m ?? '')
  if (parsed) {
    year = Number(parsed[1])
    month = Math.min(12, Math.max(1, Number(parsed[2])))
  }
  const cur = monthBounds(year, month, tz)
  const py = month === 1 ? year - 1 : year
  const pm = month === 1 ? 12 : month - 1
  const prev = monthBounds(py, pm, tz)
  const yearAgo = new Date(cur.start.getTime() - 365 * 24 * 3600 * 1000)

  const [{ data: staffRows }, { data: aptRows }, { data: pastRows }] = await Promise.all([
    admin.from('staff').select('id, name, role, is_active').eq('clinic_id', membership.clinicId).order('name'),
    admin
      .from('appointments')
      .select('id, starts_at, ends_at, status, staff_id, client_id, client_name, price, package_id, service:services(name, price), package:treatment_packages(total_price, total_sessions)')
      .eq('clinic_id', membership.clinicId)
      .gte('starts_at', prev.start.toISOString())
      .lt('starts_at', cur.next.toISOString())
      .order('starts_at', { ascending: false }),
    admin
      .from('appointments')
      .select('client_id, starts_at')
      .eq('clinic_id', membership.clinicId)
      .eq('status', 'completed')
      .gte('starts_at', yearAgo.toISOString())
      .lt('starts_at', cur.start.toISOString()),
  ])

  const apts = (aptRows ?? []) as unknown as AptRow[]
  const ids = apts.map((a) => a.id)
  const reviews: { appointment_id: string; rating: number; comment: string | null; submitted_at: string }[] = []
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await admin
      .from('appointment_reviews')
      .select('appointment_id, rating, comment, submitted_at')
      .in('appointment_id', ids.slice(i, i + 200))
      .not('submitted_at', 'is', null)
    for (const r of data ?? []) if (r.rating) reviews.push({ ...r, rating: r.rating, submitted_at: r.submitted_at! })
  }
  const reviewByApt = new Map(reviews.map((r) => [r.appointment_id, r]))
  const seenBefore = new Set((pastRows ?? []).map((r) => r.client_id).filter(Boolean) as string[])

  const inCur = (a: AptRow) => new Date(a.starts_at) >= cur.start
  const staffList = (staffRows ?? []).filter((s) => s.is_active || apts.some((a) => a.staff_id === s.id))

  function stats(staffId: string, period: 'cur' | 'prev') {
    const list = apts.filter((a) => a.staff_id === staffId && (period === 'cur' ? inCur(a) : !inCur(a)))
    const done = list.filter((a) => a.status === 'completed')
    const clients = new Set(done.map((a) => a.client_id ?? a.client_name))
    const returning = [...clients].filter((c) => seenBefore.has(c as string)).length
    const minutes = done.reduce((s, a) => s + (new Date(a.ends_at).getTime() - new Date(a.starts_at).getTime()) / 60000, 0)
    const rated = list.map((a) => reviewByApt.get(a.id)).filter(Boolean) as typeof reviews
    return {
      completed: done.length,
      clients: clients.size,
      returningPct: clients.size ? Math.round((returning / clients.size) * 100) : 0,
      hours: Math.round((minutes / 60) * 10) / 10,
      revenue: done.reduce((s, a) => s + aptValue(a), 0),
      packageSessions: done.filter((a) => a.package_id).length,
      noShow: list.filter((a) => a.status === 'no_show').length,
      cancelled: list.filter((a) => a.status === 'cancelled').length,
      upcoming: list.filter((a) => a.status === 'pending' || a.status === 'confirmed').length,
      ratingAvg: rated.length ? Math.round((rated.reduce((s, r) => s + r.rating, 0) / rated.length) * 10) / 10 : null,
      ratingCount: rated.length,
    }
  }

  const visibleStaff = manager ? staffList : staffList.filter((s) => s.id === membership.staffId)
  const result: StaffStats[] = visibleStaff.map((s) => ({
    id: s.id,
    name: s.name,
    role: s.role,
    cur: stats(s.id, 'cur'),
    prev: stats(s.id, 'prev'),
  }))

  const history: HistoryRow[] = apts
    .filter((a) => inCur(a) && a.staff_id && visibleStaff.some((s) => s.id === a.staff_id))
    .map((a) => {
      const r = reviewByApt.get(a.id)
      return {
        id: a.id,
        staffId: a.staff_id!,
        startsAt: a.starts_at,
        clientName: a.client_name,
        service: a.service?.name ?? '—',
        status: a.status,
        value: a.status === 'completed' ? aptValue(a) : 0,
        isPackage: !!a.package_id,
        rating: r?.rating ?? null,
        comment: r?.comment ?? null,
      }
    })

  const reviewList: ReviewRow[] = history
    .filter((h) => h.rating)
    .map((h) => ({ appointmentId: h.id, staffId: h.staffId, clientName: h.clientName, service: h.service, startsAt: h.startsAt, rating: h.rating!, comment: h.comment }))

  return (
    <StaffPerformanceClient
      year={year}
      month={month}
      tz={tz}
      isManager={manager}
      staff={result}
      history={history}
      reviews={reviewList}
    />
  )
}
