import { cache } from 'react'
import { createAdminClient } from '@/lib/supabase/admin'

export type ClinicRole = 'owner' | 'manager' | 'staff'

export type Membership = {
  clinicId: string
  clinicName: string
  clinicSlug: string
  role: ClinicRole
  staffId: string | null
}

// Placeholder that never matches a real row, so queries filtered by it
// return nothing when the user has no clinic.
export const NO_CLINIC_ID = '00000000-0000-0000-0000-000000000000'

/**
 * Resolves which clinic the signed-in user works in and with which role.
 * Owners are matched on clinics.owner_id; team members on an active staff
 * row linked to their auth user (staff.user_id).
 */
export const getMembership = cache(async function getMembership(userId: string): Promise<Membership | null> {
  const admin = createAdminClient()

  const { data: owned } = await admin
    .from('clinics')
    .select('id, name, slug')
    .eq('owner_id', userId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (owned) {
    const { data: ownerStaff } = await admin
      .from('staff')
      .select('id')
      .eq('clinic_id', owned.id)
      .eq('user_id', userId)
      .limit(1)
      .maybeSingle()
    return {
      clinicId: owned.id,
      clinicName: owned.name,
      clinicSlug: owned.slug,
      role: 'owner',
      staffId: ownerStaff?.id ?? null,
    }
  }

  const { data: member } = await admin
    .from('staff')
    .select('id, role, clinic:clinics(id, name, slug)')
    .eq('user_id', userId)
    .eq('is_active', true)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  const clinic = member?.clinic as unknown as { id: string; name: string; slug: string } | null
  if (!member || !clinic) return null

  return {
    clinicId: clinic.id,
    clinicName: clinic.name,
    clinicSlug: clinic.slug,
    role: member.role === 'owner' ? 'manager' : (member.role as ClinicRole),
    staffId: member.id,
  }
})

/** Clinic id for page queries; NO_CLINIC_ID when the user has none. */
export async function clinicIdFor(userId: string): Promise<string> {
  return (await getMembership(userId))?.clinicId ?? NO_CLINIC_ID
}

/** Owners and managers can manage settings, team, services and money. */
export function canManage(role: ClinicRole): boolean {
  return role === 'owner' || role === 'manager'
}

/** Sends team members without management rights back to the calendar. */
export async function requireManager(userId: string): Promise<void> {
  const membership = await getMembership(userId)
  if (membership && !canManage(membership.role)) {
    const { redirect } = await import('next/navigation')
    redirect('/dashboard/appointments')
  }
}
