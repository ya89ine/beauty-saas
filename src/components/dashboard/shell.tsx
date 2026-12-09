'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import type { User } from '@supabase/supabase-js'
import {
  Calendar,
  Users,
  Scissors,
  UserCheck,
  LayoutDashboard,
  Settings,
  Sparkles,
  LogOut,
  ChevronDown,
  TrendingUp,
  Package,
  BarChart2,
} from 'lucide-react'
import { signOut } from '@/lib/actions/auth'
import { Button } from '@/components/ui/button'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  SidebarProvider,
  Sidebar,
  SidebarContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarFooter,
  SidebarTrigger,
  SidebarInset,
} from '@/components/ui/sidebar'

const navItems = [
  { href: '/dashboard', label: 'Tableau de bord', Icon: LayoutDashboard, manage: false },
  { href: '/dashboard/appointments', label: 'Rendez-vous', Icon: Calendar, manage: false },
  { href: '/dashboard/clients', label: 'Clientes', Icon: Users, manage: false },
  { href: '/dashboard/staff', label: 'Équipe', Icon: UserCheck, manage: true },
  { href: '/dashboard/services', label: 'Prestations', Icon: Scissors, manage: true },
  { href: '/dashboard/packages', label: 'Forfaits', Icon: Package, manage: true },
  { href: '/dashboard/revenue', label: 'Chiffre d’affaires', Icon: TrendingUp, manage: true },
  { href: '/dashboard/staff-performance', label: 'Performance', Icon: BarChart2, manage: true },
  { href: '/dashboard/settings', label: 'Paramètres', Icon: Settings, manage: true },
]

interface Props {
  user: User
  clinic: { id: string; name: string; slug: string } | null
  role: 'owner' | 'manager' | 'staff'
  children: React.ReactNode
}

export function DashboardShell({ user, clinic, role, children }: Props) {
  const canManage = role === 'owner' || role === 'manager'
  const visibleNav = navItems.filter((item) => canManage || !item.manage)
  const pathname = usePathname()
  const router = useRouter()

  const displayName = user.user_metadata?.full_name as string | undefined
  const initials =
    displayName
      ?.split(' ')
      .map((n: string) => n[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() ??
    user.email?.[0].toUpperCase() ??
    '?'

  return (
    <SidebarProvider>
      <Sidebar>
        <SidebarHeader className="border-b px-4 py-4">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-primary" />
            <span className="font-semibold tracking-tight">GlowBook</span>
          </div>
          {clinic && (
            <p className="mt-1 truncate text-xs text-muted-foreground">
              {clinic.name}
            </p>
          )}
        </SidebarHeader>

        <SidebarContent className="p-2">
          <SidebarMenu>
            {visibleNav.map(({ href, label, Icon }) => {
              const active =
                href === '/dashboard'
                  ? pathname === '/dashboard'
                  : pathname.startsWith(href)
              return (
                <SidebarMenuItem key={href}>
                  {/* base-ui uses render prop instead of asChild */}
                  <SidebarMenuButton
                    render={<Link href={href} />}
                    isActive={active}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{label}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              )
            })}
          </SidebarMenu>
        </SidebarContent>

        <SidebarFooter className="border-t p-3">
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="ghost"
                  className="h-auto w-full justify-start gap-3 px-3 py-2"
                />
              }
            >
              <Avatar className="h-7 w-7 shrink-0">
                <AvatarFallback className="bg-primary text-xs text-primary-foreground">
                  {initials}
                </AvatarFallback>
              </Avatar>
              <div className="flex min-w-0 flex-col text-left">
                <span className="truncate text-sm font-medium">
                  {displayName ?? 'Mon compte'}
                </span>
                <span className="truncate text-xs text-muted-foreground">
                  {user.email}
                </span>
              </div>
              <ChevronDown className="ml-auto h-3.5 w-3.5 text-muted-foreground" />
            </DropdownMenuTrigger>

            <DropdownMenuContent side="top" align="start" className="w-56">
              {canManage && (
                <DropdownMenuItem
                  onClick={() => router.push('/dashboard/settings')}
                >
                  Paramètres
                </DropdownMenuItem>
              )}
              {clinic && (
                <DropdownMenuItem
                  onClick={() =>
                    window.open(`/book/${clinic.slug}`, '_blank')
                  }
                >
                  Voir la page de réservation
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-destructive focus:text-destructive"
                onClick={() => signOut()}
              >
                <LogOut className="mr-2 h-4 w-4" />
                Se déconnecter
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </SidebarFooter>
      </Sidebar>

      <SidebarInset className="bg-surface-muted">
        <header className="flex h-14 items-center border-b border-border bg-background/80 px-4 backdrop-blur-md lg:hidden">
          <SidebarTrigger />
          <div className="ml-3 flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" />
            <span className="font-semibold">GlowBook</span>
          </div>
        </header>
        <main className="flex-1 p-6 lg:p-10">{children}</main>
      </SidebarInset>
    </SidebarProvider>
  )
}
