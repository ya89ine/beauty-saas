import { createClient } from '@/lib/supabase/server'
import { getMembership, canManage, type ClinicRole } from '@/lib/membership'

type ClinicAuth =
  | { clinicId: string; role: ClinicRole; staffId: string | null; userId: string }
  | { error: string }

/**
 * Verifies the current session and returns the clinic the user works in.
 * Always call this inside server actions — never trust a clinicId supplied
 * by the client. Pass { manage: true } for actions reserved to owners and
 * managers (team, services, settings, packages, payments).
 */
export async function getAuthorizedClinic(opts?: { manage?: boolean }): Promise<ClinicAuth> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'Non connecté' }

  const membership = await getMembership(user.id)
  if (!membership) return { error: 'Aucun centre trouvé pour ce compte' }

  if (opts?.manage && !canManage(membership.role)) {
    return { error: "Vous n'avez pas l'autorisation pour cette action" }
  }

  return {
    clinicId: membership.clinicId,
    role: membership.role,
    staffId: membership.staffId,
    userId: user.id,
  }
}
