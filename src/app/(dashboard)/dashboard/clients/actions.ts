'use server'

import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { getAuthorizedClinic } from '@/lib/get-clinic'
import { pushClientToGhl, syncSafely } from '@/lib/ghl/sync'

type Result = { error?: string; success?: boolean }

export async function createClient_(formData: FormData): Promise<Result> {
  const auth = await getAuthorizedClinic()
  if ('error' in auth) return { error: auth.error }
  const { clinicId } = auth

  const name = ((formData.get('name') as string) ?? '').trim()
  if (!name) return { error: 'Le nom est obligatoire' }

  const admin = createAdminClient()
  const { data: created, error } = await admin.from('clients').insert({
    clinic_id: clinicId,
    name,
    email: (formData.get('email') as string) || null,
    phone: (formData.get('phone') as string) || null,
    date_of_birth: (formData.get('date_of_birth') as string) || null,
    notes: (formData.get('notes') as string) || null,
  }).select('id').single()

  if (error || !created) return { error: 'Impossible d’ajouter la cliente' }
  await syncSafely('create client', () => pushClientToGhl(created.id))

  revalidatePath('/dashboard/clients')
  revalidatePath('/dashboard')
  return { success: true }
}

export async function updateClient_(id: string, formData: FormData): Promise<Result> {
  const auth = await getAuthorizedClinic()
  if ('error' in auth) return { error: auth.error }
  const { clinicId } = auth

  const name = ((formData.get('name') as string) ?? '').trim()
  if (!name) return { error: 'Le nom est obligatoire' }

  const admin = createAdminClient()
  const { error } = await admin
    .from('clients')
    .update({
      name,
      email: (formData.get('email') as string) || null,
      phone: (formData.get('phone') as string) || null,
      date_of_birth: (formData.get('date_of_birth') as string) || null,
      notes: (formData.get('notes') as string) || null,
    })
    .eq('id', id)
    .eq('clinic_id', clinicId)

  if (error) return { error: 'Impossible de modifier la cliente' }
  await syncSafely('update client', () => pushClientToGhl(id))

  revalidatePath('/dashboard/clients')
  return { success: true }
}

export async function deleteClient_(id: string): Promise<Result> {
  const auth = await getAuthorizedClinic({ manage: true })
  if ('error' in auth) return { error: auth.error }
  const { clinicId } = auth

  const admin = createAdminClient()
  const { error } = await admin
    .from('clients')
    .delete()
    .eq('id', id)
    .eq('clinic_id', clinicId)

  if (error) return { error: 'Impossible de supprimer la cliente' }

  revalidatePath('/dashboard/clients')
  revalidatePath('/dashboard')
  return { success: true }
}
