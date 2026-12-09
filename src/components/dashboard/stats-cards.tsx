import { Calendar, Users, Clock, AlertCircle, Scissors, UserCheck, TrendingUp } from 'lucide-react'

interface Props {
  showRevenue?: boolean
  totalClients: number
  totalAppointments: number
  totalStaff: number
  totalServices: number
  todayCount: number
  pendingCount: number
  revenueToday: number
  revenueThisWeek: number
  revenueThisMonth: number
  currency: string
}

function formatCurrency(amount: number, currency: string): string {
  if (!currency || currency === 'MAD' || currency === 'USD') return `${amount.toLocaleString('fr-FR', { maximumFractionDigits: 0 })} DH`
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(amount)
  } catch {
    return `${currency} ${amount}`
  }
}

function StatCard({
  label,
  value,
  Icon,
  emphasis = false,
}: {
  label: string
  value: string | number
  Icon: React.ComponentType<{ className?: string }>
  emphasis?: boolean
}) {
  return (
    <div className="group relative flex flex-col gap-3 overflow-hidden rounded-xl border border-border bg-card p-5 shadow-card transition-shadow duration-200 hover:shadow-card-hover">
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          {label}
        </p>
        <div
          className={`flex h-8 w-8 items-center justify-center rounded-lg ${
            emphasis ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'
          }`}
        >
          <Icon className="h-4 w-4" />
        </div>
      </div>
      <p className="text-3xl font-semibold leading-none tracking-tight tabular-nums text-foreground">
        {value}
      </p>
    </div>
  )
}

function SectionHeading({ title }: { title: string }) {
  return (
    <div className="flex items-center gap-3">
      <h2 className="text-sm font-medium text-foreground">{title}</h2>
      <div className="h-px flex-1 bg-border" />
    </div>
  )
}

export function StatsCards({
  totalClients,
  totalAppointments,
  totalStaff,
  totalServices,
  todayCount,
  pendingCount,
  revenueToday,
  revenueThisWeek,
  revenueThisMonth,
  currency,
  showRevenue = true,
}: Props) {
  const overviewStats = [
    { label: 'Rendez-vous aujourd’hui', value: todayCount,         Icon: Calendar,    emphasis: true },
    { label: 'En attente de confirmation', value: pendingCount,      Icon: AlertCircle, emphasis: true },
    { label: 'Clientes',         value: totalClients,      Icon: Users },
    { label: 'Rendez-vous au total', value: totalAppointments, Icon: Clock },
    { label: 'Membres de l’équipe',         value: totalStaff,        Icon: UserCheck },
    { label: 'Prestations',      value: totalServices,     Icon: Scissors },
  ]

  const revenueStats = [
    { label: 'CA aujourd’hui',      value: formatCurrency(revenueToday,      currency), Icon: TrendingUp },
    { label: 'CA cette semaine',  value: formatCurrency(revenueThisWeek,   currency), Icon: TrendingUp },
    { label: 'CA ce mois-ci', value: formatCurrency(revenueThisMonth,  currency), Icon: TrendingUp, emphasis: true },
  ]

  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-4">
        <SectionHeading title="Aperçu" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {overviewStats.map((s) => (
            <StatCard key={s.label} {...s} />
          ))}
        </div>
      </section>

      {showRevenue && (
      <section className="flex flex-col gap-4">
        <SectionHeading title="Chiffre d’affaires" />
        <div className="grid gap-4 sm:grid-cols-3">
          {revenueStats.map((s) => (
            <StatCard key={s.label} {...s} />
          ))}
        </div>
      </section>
      )}
    </div>
  )
}
