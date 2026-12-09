'use server'

import { createClient } from '@/lib/supabase/server'

export async function createClinic(
  _prev: unknown,
  formData: FormData
): Promise<{ error?: string; success?: boolean }> {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) return { error: 'Non connecté' }

  const name = (formData.get('name') as string).trim()
  const slug = (formData.get('slug') as string).trim().toLowerCase()
  const email = (formData.get('email') as string | null) || null
  const phone = (formData.get('phone') as string | null) || null

  if (!name || !slug) return { error: 'Le nom et le lien sont obligatoires' }
  if (!/^[a-z0-9-]+$/.test(slug)) {
    return { error: 'Le lien ne peut contenir que des lettres minuscules, des chiffres et des tirets' }
  }

  const { error } = await supabase.rpc('create_clinic_with_owner', {
    p_name: name,
    p_slug: slug,
    p_email: email,
    p_phone: phone,
  })

  if (error) {
    if (error.code === '23505') return { error: 'Ce lien est déjà utilisé, choisissez-en un autre' }
    return { error: error.message }
  }

  return { success: true }
}
