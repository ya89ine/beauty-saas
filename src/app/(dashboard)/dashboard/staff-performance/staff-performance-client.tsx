'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Clock,
  Crown,
  MessageSquareQuote,
  Star,
  TrendingUp,
  Users,
} from 'lucide-react'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'

type Period = {
  completed: number
  clients: number
  returningPct: number
  hours: number
  revenue: number
  packageSessions: number
  noShow: number
  cancelled: number
  upcoming: number
  ratingAvg: number | null
  ratingCount: number
}
export type StaffStats = { id: string; name: string; role: string; cur: Period; prev: Period }
export type HistoryRow = {
  id: string
  staffId: string
  startsAt: string
  clientName: string
  service: string
  status: string
  value: number
  isPackage: boolean
  rating: number | null
  comment: string | null
}
export type ReviewRow = {
  appointmentId: string
  staffId: string
  clientName: string
  service: string
  startsAt: string
  rating: number
  comment: string | null
}

const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
const STATUS: Record<string, { label: string; cls: string }> = {
  completed: { label: 'Réalisé', cls: 'bg-emerald-50 text-emerald-700' },
  confirmed: { label: 'Confirmé', cls: 'bg-blue-50 text-blue-700' },
  pending: { label: 'En attente', cls: 'bg-amber-50 text-amber-700' },
  cancelled: { label: 'Annulé', cls: 'bg-muted text-muted-foreground' },
  no_show: { label: 'Absente', cls: 'bg-rose-50 text-rose-700' },
}

const dh = (n: number) => `${new Intl.NumberFormat('fr-FR').format(Math.round(n))} DH`

function Delta({ cur, prev, suffix = '' }: { cur: number; prev: number; suffix?: string }) {
  if (!prev && !cur) return null
  const diff = cur - prev
  if (diff === 0) return <span className="text-[11px] text-muted-foreground">=</span>
  const up = diff > 0
  return (
    <span className={`inline-flex items-center text-[11px] font-medium ${up ? 'text-emerald-600' : 'text-rose-600'}`}>
      {up ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
      {up ? '+' : ''}
      {Math.round(diff * 10) / 10}
      {suffix}
    </span>
  )
}

function Stars({ value, size = 'h-3.5 w-3.5' }: { value: number; size?: string }) {
  return (
    <span className="inline-flex">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} className={`${size} ${n <= Math.round(value) ? 'fill-amber-400 text-amber-400' : 'text-muted-foreground/25'}`} />
      ))}
    </span>
  )
}

function initials(name: string) {
  return name.split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase()
}

export function StaffPerformanceClient({
  year,
  month,
  tz,
  isManager,
  staff,
  history,
  reviews,
}: {
  year: number
  month: number
  tz: string
  isManager: boolean
  staff: StaffStats[]
  history: HistoryRow[]
  reviews: ReviewRow[]
}) {
  const [openId, setOpenId] = useState<string | null>(null)
  const prevKey = month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, '0')}`
  const nextKey = month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, '0')}`
  const fmtDate = (iso: string) =>
    new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: tz }).format(new Date(iso))

  const ranked = useMemo(
    () => [...staff].filter((s) => s.cur.completed || s.cur.upcoming || s.cur.ratingCount).sort((a, b) => b.cur.revenue - a.cur.revenue),
    [staff],
  )
  const others = staff.filter((s) => !ranked.includes(s))

  const star = useMemo(() => {
    const c = staff.filter((s) => s.cur.ratingCount >= 2 && s.cur.ratingAvg !== null)
    c.sort((a, b) => (b.cur.ratingAvg! - a.cur.ratingAvg!) || (b.cur.ratingCount - a.cur.ratingCount) || (b.cur.completed - a.cur.completed))
    return c[0] ?? null
  }, [staff])
  const mostHours = useMemo(() => [...staff].sort((a, b) => b.cur.hours - a.cur.hours)[0], [staff])
  const topRevenue = useMemo(() => [...staff].sort((a, b) => b.cur.revenue - a.cur.revenue)[0], [staff])
  const lowReviews = reviews.filter((r) => r.rating <= 2)
  const team = staff.reduce(
    (t, s) => ({
      completed: t.completed + s.cur.completed,
      hours: t.hours + s.cur.hours,
      revenue: t.revenue + s.cur.revenue,
      ratingSum: t.ratingSum + (s.cur.ratingAvg ?? 0) * s.cur.ratingCount,
      ratingCount: t.ratingCount + s.cur.ratingCount,
    }),
    { completed: 0, hours: 0, revenue: 0, ratingSum: 0, ratingCount: 0 },
  )
  const nameOf = (id: string) => staff.find((s) => s.id === id)?.name ?? '—'
  const open = staff.find((s) => s.id === openId) ?? null

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">{isManager ? 'Performance de l’équipe' : 'Ma performance'}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {isManager
              ? 'Séances, heures, chiffre et avis des clientes — par praticienne, mois par mois.'
              : 'Vos séances, vos heures et les avis de vos clientes ce mois-ci.'}
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-xl border border-border bg-card p-1 shadow-card">
          <Link href={`?m=${prevKey}`} className="rounded-lg p-1.5 hover:bg-muted" aria-label="Mois précédent">
            <ChevronLeft className="h-4 w-4" />
          </Link>
          <span className="min-w-36 text-center text-sm font-semibold capitalize">
            {MONTHS[month - 1]} {year}
          </span>
          <Link href={`?m=${nextKey}`} className="rounded-lg p-1.5 hover:bg-muted" aria-label="Mois suivant">
            <ChevronRight className="h-4 w-4" />
          </Link>
        </div>
      </div>

      {isManager && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="relative overflow-hidden rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50 to-card p-5 shadow-card">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-800">
              <Crown className="h-4 w-4" /> Étoile du mois
            </p>
            {star ? (
              <>
                <p className="mt-2 text-xl font-semibold">{star.name}</p>
                <p className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
                  <Stars value={star.cur.ratingAvg!} /> {star.cur.ratingAvg}/5 · {star.cur.ratingCount} avis
                </p>
              </>
            ) : (
              <p className="mt-2 text-sm text-muted-foreground">Pas encore assez d’avis ce mois-ci.</p>
            )}
          </div>
          <div className="rounded-2xl border border-border bg-card p-5 shadow-card">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              <Clock className="h-4 w-4" /> Plus d’heures travaillées
            </p>
            {mostHours && mostHours.cur.hours > 0 ? (
              <>
                <p className="mt-2 text-xl font-semibold">{mostHours.name}</p>
                <p className="mt-1 text-sm text-muted-foreground">{mostHours.cur.hours} h · {mostHours.cur.completed} séances</p>
              </>
            ) : (
              <p className="mt-2 text-sm text-muted-foreground">—</p>
            )}
          </div>
          <div className="rounded-2xl border border-border bg-card p-5 shadow-card">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              <TrendingUp className="h-4 w-4" /> Meilleur chiffre
            </p>
            {topRevenue && topRevenue.cur.revenue > 0 ? (
              <>
                <p className="mt-2 text-xl font-semibold">{topRevenue.name}</p>
                <p className="mt-1 text-sm text-muted-foreground">{dh(topRevenue.cur.revenue)}</p>
              </>
            ) : (
              <p className="mt-2 text-sm text-muted-foreground">—</p>
            )}
          </div>
        </div>
      )}

      {isManager && lowReviews.length > 0 && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50/60 p-5">
          <p className="flex items-center gap-2 font-semibold text-rose-800">
            <AlertTriangle className="h-4 w-4" /> {lowReviews.length} avis à traiter
          </p>
          <ul className="mt-3 space-y-2">
            {lowReviews.map((r) => (
              <li key={r.appointmentId} className="rounded-xl bg-card px-4 py-3 text-sm shadow-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Stars value={r.rating} />
                  <span className="font-medium">{r.clientName}</span>
                  <span className="text-muted-foreground">
                    · {r.service} avec {nameOf(r.staffId)} · {fmtDate(r.startsAt)}
                  </span>
                </div>
                {r.comment && <p className="mt-1.5 text-muted-foreground">« {r.comment} »</p>}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-4">
          <p className="font-semibold">{isManager ? 'Classement du mois' : 'Mes chiffres'}</p>
          {isManager && (
            <p className="text-xs text-muted-foreground">
              Équipe : {team.completed} séances · {Math.round(team.hours * 10) / 10} h · {dh(team.revenue)}
              {team.ratingCount ? ` · ${Math.round((team.ratingSum / team.ratingCount) * 10) / 10}/5 (${team.ratingCount} avis)` : ''}
            </p>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-sm">
            <thead>
              <tr className="bg-muted/40 text-left text-xs uppercase tracking-wider text-muted-foreground">
                <th className="px-5 py-3 font-semibold">Praticienne</th>
                <th className="px-3 py-3 font-semibold">Séances</th>
                <th className="px-3 py-3 font-semibold">Heures</th>
                <th className="px-3 py-3 font-semibold">Clientes</th>
                <th className="px-3 py-3 font-semibold">Fidélité</th>
                <th className="px-3 py-3 font-semibold">Chiffre</th>
                <th className="px-3 py-3 font-semibold">Absences / annul.</th>
                <th className="px-3 py-3 font-semibold">Avis clientes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {[...ranked, ...others].map((s, i) => (
                <tr key={s.id} onClick={() => setOpenId(s.id)} className="cursor-pointer hover:bg-muted/30">
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-3">
                      {isManager && ranked.includes(s) && (
                        <span className={`w-5 text-center text-xs font-bold ${i === 0 ? 'text-amber-600' : 'text-muted-foreground'}`}>{i + 1}</span>
                      )}
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                        {initials(s.name)}
                      </span>
                      <span className="font-medium">
                        {s.name}
                        {star?.id === s.id && <Crown className="ml-1 inline h-3.5 w-3.5 text-amber-500" />}
                      </span>
                    </div>
                  </td>
                  <td className="px-3 py-3 tabular-nums">
                    <div className="font-medium">{s.cur.completed}</div>
                    <Delta cur={s.cur.completed} prev={s.prev.completed} />
                  </td>
                  <td className="px-3 py-3 tabular-nums">
                    <div className="font-medium">{s.cur.hours} h</div>
                    <Delta cur={s.cur.hours} prev={s.prev.hours} suffix=" h" />
                  </td>
                  <td className="px-3 py-3 tabular-nums">{s.cur.clients}</td>
                  <td className="px-3 py-3 tabular-nums">{s.cur.clients ? `${s.cur.returningPct} %` : '—'}</td>
                  <td className="px-3 py-3 tabular-nums">
                    <div className="font-medium">{dh(s.cur.revenue)}</div>
                    <Delta cur={s.cur.revenue} prev={s.prev.revenue} suffix=" DH" />
                  </td>
                  <td className="px-3 py-3 tabular-nums text-muted-foreground">
                    {s.cur.noShow} / {s.cur.cancelled}
                  </td>
                  <td className="px-3 py-3">
                    {s.cur.ratingAvg !== null ? (
                      <div className="flex items-center gap-1.5">
                        <Stars value={s.cur.ratingAvg} />
                        <span className="text-xs font-medium tabular-nums">{s.cur.ratingAvg}</span>
                        <span className="text-xs text-muted-foreground">({s.cur.ratingCount})</span>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">Aucun avis</span>
                    )}
                  </td>
                </tr>
              ))}
              {staff.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-5 py-12 text-center text-muted-foreground">Aucune praticienne pour le moment.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="border-t border-border px-5 py-2.5 text-[11px] text-muted-foreground">
          Chiffre : séances réalisées (forfaits au prix par séance). Fidélité : part des clientes déjà venues au centre
          avant ce mois. Flèches : comparaison avec le mois précédent. Cliquez sur une ligne pour voir l’historique.
        </p>
      </div>

      {reviews.some((r) => r.comment && r.rating >= 4) && (
        <div className="rounded-2xl border border-border bg-card p-5 shadow-card">
          <p className="flex items-center gap-2 font-semibold">
            <MessageSquareQuote className="h-4 w-4 text-primary" /> Ce que disent les clientes
          </p>
          <ul className="mt-3 grid gap-3 md:grid-cols-2">
            {reviews
              .filter((r) => r.comment && r.rating >= 4)
              .slice(0, 6)
              .map((r) => (
                <li key={r.appointmentId} className="rounded-xl bg-muted/40 p-3 text-sm">
                  <div className="flex items-center gap-2">
                    <Stars value={r.rating} />
                    <span className="text-xs text-muted-foreground">pour {nameOf(r.staffId)}</span>
                  </div>
                  <p className="mt-1.5">« {r.comment} »</p>
                  <p className="mt-1 text-xs text-muted-foreground">— {r.clientName.split(' ')[0]}</p>
                </li>
              ))}
          </ul>
        </div>
      )}

      <Dialog open={!!open} onOpenChange={(o) => !o && setOpenId(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          {open && (
            <>
              <DialogHeader>
                <DialogTitle>
                  {open.name} — {MONTHS[month - 1]} {year}
                </DialogTitle>
              </DialogHeader>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  { label: 'Séances', value: String(open.cur.completed), Icon: Users },
                  { label: 'Heures', value: `${open.cur.hours} h`, Icon: Clock },
                  { label: 'Chiffre', value: dh(open.cur.revenue), Icon: TrendingUp },
                  { label: 'Note', value: open.cur.ratingAvg !== null ? `${open.cur.ratingAvg}/5` : '—', Icon: Star },
                ].map((k) => (
                  <div key={k.label} className="rounded-xl border border-border p-3">
                    <p className="flex items-center gap-1 text-[11px] uppercase tracking-wider text-muted-foreground">
                      <k.Icon className="h-3 w-3" /> {k.label}
                    </p>
                    <p className="mt-1 text-lg font-semibold tabular-nums">{k.value}</p>
                  </div>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                {open.cur.packageSessions} séance(s) de forfait · {open.cur.clients} clientes · fidélité {open.cur.returningPct} % ·{' '}
                {open.cur.noShow} absence(s) · {open.cur.cancelled} annulation(s) · {open.cur.upcoming} à venir
              </p>
              <div className="overflow-hidden rounded-xl border border-border">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-muted/40 text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                      <th className="px-3 py-2 font-semibold">Date</th>
                      <th className="px-3 py-2 font-semibold">Cliente</th>
                      <th className="px-3 py-2 font-semibold">Prestation</th>
                      <th className="px-3 py-2 font-semibold">Statut</th>
                      <th className="px-3 py-2 font-semibold">Avis</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {history
                      .filter((h) => h.staffId === open.id)
                      .map((h) => (
                        <tr key={h.id} className="align-top">
                          <td className="whitespace-nowrap px-3 py-2 text-xs text-muted-foreground">{fmtDate(h.startsAt)}</td>
                          <td className="px-3 py-2">{h.clientName}</td>
                          <td className="px-3 py-2">
                            {h.service}
                            {h.isPackage && <span className="ml-1 text-[10px] text-muted-foreground">(forfait)</span>}
                          </td>
                          <td className="px-3 py-2">
                            <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${STATUS[h.status]?.cls ?? ''}`}>
                              {STATUS[h.status]?.label ?? h.status}
                            </span>
                          </td>
                          <td className="px-3 py-2">
                            {h.rating ? (
                              <div>
                                <Stars value={h.rating} size="h-3 w-3" />
                                {h.comment && <p className="mt-0.5 text-xs text-muted-foreground">« {h.comment} »</p>}
                              </div>
                            ) : (
                              <span className="text-xs text-muted-foreground">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    {!history.some((h) => h.staffId === open.id) && (
                      <tr>
                        <td colSpan={5} className="px-3 py-8 text-center text-xs text-muted-foreground">Aucun rendez-vous ce mois-ci.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
