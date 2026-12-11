'use server'

import { revalidatePath } from 'next/cache'
import { headers } from 'next/headers'
import { randomBytes } from 'crypto'
import { createAdminClient } from '@/lib/supabase/admin'
import { getAuthorizedClinic } from '@/lib/get-clinic'

type Result = { error?: string; success?: boolean }

type Admin = ReturnType<typeof createAdminClient>

/**
 * Gives a team member a login: creates (or updates) the auth user with the
 * password the manager chose and links it to the staff row. Accounts are
 * confirmed at creation, so no email has to be delivered.
 */
async function setStaffLogin(
  admin: Admin,
  staffId: string,
  existingUserId: string | null,
  email: string,
  name: string,
  password: string
): Promise<string | null> {
  if (password.length < 8) return 'Le mot de passe doit contenir au moins 8 caractères'

  if (existingUserId) {
    const { error } = await admin.auth.admin.updateUserById(existingUserId, {
      password,
      email,
      email_confirm: true,
      user_metadata: { full_name: name },
    })
    return error ? "Impossible de mettre à jour l'accès : " + error.message : null
  }

  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: name },
  })
  if (error || !data.user) {
    if (error?.message?.toLowerCase().includes('already')) {
      return 'Un compte existe déjà avec cet email. Utilisez un autre email.'
    }
    return "Impossible de créer l'accès : " + (error?.message ?? 'erreur inconnue')
  }

  const { error: linkErr } = await admin.from('staff').update({ user_id: data.user.id }).eq('id', staffId)
  if (linkErr) return "Impossible de lier l'accès au membre de l'équipe"
  return null
}

export async function createStaff(formData: FormData): Promise<Result> {
  const auth = await getAuthorizedClinic({ manage: true })
  if ('error' in auth) return { error: auth.error }
  const { clinicId } = auth

  const name = ((formData.get('name') as string) ?? '').trim()
  const email = ((formData.get('email') as string) ?? '').trim()
  const password = ((formData.get('password') as string) ?? '').trim()
  if (!name) return { error: 'Le nom est obligatoire' }
  if (!email) return { error: "L'email est obligatoire" }
  if (password && password.length < 8) return { error: 'Le mot de passe doit contenir au moins 8 caractères' }

  const admin = createAdminClient()
  const { data: created, error } = await admin.from('staff').insert({
    clinic_id: clinicId,
    name,
    email,
    phone: (formData.get('phone') as string) || null,
    role: (formData.get('role') as 'owner' | 'manager' | 'staff') || 'staff',
    is_active: formData.get('is_active') === 'on',
  }).select('id').single()

  if (error || !created) return { error: "Impossible d'ajouter ce membre de l'équipe" }

  if (password) {
    const loginErr = await setStaffLogin(admin, created.id, null, email, name, password)
    if (loginErr) {
      revalidatePath('/dashboard/staff')
      return { error: 'Membre ajouté, mais ' + loginErr.charAt(0).toLowerCase() + loginErr.slice(1) }
    }
  }

  revalidatePath('/dashboard/staff')
  return { success: true }
}

export async function updateStaff(id: string, formData: FormData): Promise<Result> {
  const auth = await getAuthorizedClinic({ manage: true })
  if ('error' in auth) return { error: auth.error }
  const { clinicId } = auth

  const name = ((formData.get('name') as string) ?? '').trim()
  const email = ((formData.get('email') as string) ?? '').trim()
  const password = ((formData.get('password') as string) ?? '').trim()
  if (!name) return { error: 'Le nom est obligatoire' }
  if (!email) return { error: "L'email est obligatoire" }

  const admin = createAdminClient()
  const { data: current } = await admin
    .from('staff')
    .select('user_id, role')
    .eq('id', id)
    .eq('clinic_id', clinicId)
    .maybeSingle()
  if (!current) return { error: 'Membre introuvable' }

  const { error } = await admin
    .from('staff')
    .update({
      name,
      email,
      phone: (formData.get('phone') as string) || null,
      role: (formData.get('role') as 'owner' | 'manager' | 'staff') || 'staff',
      is_active: formData.get('is_active') === 'on',
    })
    .eq('id', id)
    .eq('clinic_id', clinicId)

  if (error) return { error: 'Impossible de modifier ce membre' }

  if (password) {
    if (current.role === 'owner' && current.user_id !== auth.userId) {
      return { error: "Seule la propriétaire peut changer son propre mot de passe" }
    }
    const loginErr = await setStaffLogin(admin, id, current.user_id, email, name, password)
    if (loginErr) return { error: loginErr }
  }

  revalidatePath('/dashboard/staff')
  return { success: true }
}

export async function deleteStaff(id: string): Promise<Result> {
  const auth = await getAuthorizedClinic({ manage: true })
  if ('error' in auth) return { error: auth.error }
  const { clinicId } = auth

  const admin = createAdminClient()
  const { data: current } = await admin
    .from('staff')
    .select('user_id, role')
    .eq('id', id)
    .eq('clinic_id', clinicId)
    .maybeSingle()
  if (!current) return { error: 'Membre introuvable' }
  if (current.role === 'owner') return { error: 'Impossible de supprimer la propriétaire du centre' }

  const { error } = await admin
    .from('staff')
    .delete()
    .eq('id', id)
    .eq('clinic_id', clinicId)

  if (error) return { error: 'Impossible de supprimer ce membre' }

  // Revoke the login that belonged to this team member.
  if (current.user_id) await admin.auth.admin.deleteUser(current.user_id)

  revalidatePath('/dashboard/staff')
  return { success: true }
}

/**
 * Creates a one-time access link for a team member (valid ~24h). Opening it
 * logs the person in and asks them to choose their own password, so the
 * manager never has to invent or send a password.
 */
export async function createAccessLink(staffId: string): Promise<{ error?: string; link?: string }> {
  const auth = await getAuthorizedClinic({ manage: true })
  if ('error' in auth) return { error: auth.error }

  const admin = createAdminClient()
  const { data: member } = await admin
    .from('staff')
    .select('id, name, email, user_id, is_active')
    .eq('id', staffId)
    .eq('clinic_id', auth.clinicId)
    .maybeSingle()
  if (!member) return { error: 'Membre introuvable' }
  if (!member.email) return { error: "Ajoutez d'abord un email à ce membre" }
  if (!member.is_active) return { error: 'Ce membre est désactivé' }

  let userId = member.user_id
  if (!userId) {
    const { data, error } = await admin.auth.admin.createUser({
      email: member.email,
      password: randomBytes(24).toString('base64url'),
      email_confirm: true,
      user_metadata: { full_name: member.name },
    })
    if (error || !data.user) {
      if (error?.message?.toLowerCase().includes('already')) {
        return { error: 'Un compte existe déjà avec cet email. Utilisez un autre email.' }
      }
      return { error: "Impossible de créer l'accès : " + (error?.message ?? 'erreur inconnue') }
    }
    userId = data.user.id
    await admin.from('staff').update({ user_id: userId }).eq('id', member.id)
  }

  const { data: link, error: linkErr } = await admin.auth.admin.generateLink({
    type: 'recovery',
    email: member.email,
  })
  const tokenHash = link?.properties?.hashed_token
  if (linkErr || !tokenHash) return { error: 'Impossible de générer le lien. Réessayez.' }

  const h = await headers()
  const origin =
    process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '') ||
    `${h.get('x-forwarded-proto') ?? 'https'}://${h.get('x-forwarded-host') ?? h.get('host')}`
  revalidatePath('/dashboard/staff')
  return {
    link: `${origin}/auth/confirm?token_hash=${encodeURIComponent(tokenHash)}&type=recovery&next=/reset-password`,
  }
}
