'use server'

import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { getAuthorizedClinic } from '@/lib/get-clinic'

type Result = { error?: string; success?: boolean }

export async function createPackage(formData: FormData): Promise<Result> {
  const auth = await getAuthorizedClinic({ manage: true })
  if ('error' in auth) return { error: auth.error }
  const { clinicId } = auth

  const clientId = (formData.get('client_id') as string) ?? ''
  const serviceId = ((formData.get('service_id') as string) ?? '').trim()
  const packageName = ((formData.get('package_name') as string) ?? '').trim()
  const totalPrice = parseFloat(formData.get('total_price') as string) || 0
  const initialPayment = parseFloat(formData.get('initial_payment') as string) || 0
  const totalSessions = parseInt(formData.get('total_sessions') as string) || 1
  const notes = (formData.get('notes') as string) || null

  if (!clientId) return { error: 'La cliente est obligatoire' }
  if (!serviceId) return { error: 'Choisissez une prestation pour ce forfait' }
  if (!packageName) return { error: 'Le nom du forfait est obligatoire' }
  if (totalSessions < 1) return { error: 'Il faut au moins 1 séance' }

  const admin = createAdminClient()

  // Verify the client belongs to this clinic
  const { data: clientRow } = await admin
    .from('clients')
    .select('id')
    .eq('id', clientId)
    .eq('clinic_id', clinicId)
    .maybeSingle()
  if (!clientRow) return { error: 'Cliente introuvable' }

  // Verify the service belongs to this clinic — appointments derive their
  // service_id from this package, so the link must be authoritative.
  const { data: svcRow } = await admin
    .from('services')
    .select('id')
    .eq('id', serviceId)
    .eq('clinic_id', clinicId)
    .maybeSingle()
  if (!svcRow) return { error: 'Prestation introuvable' }

  const { data: pkg, error } = await admin
    .from('treatment_packages')
    .insert({
      clinic_id: clinicId,
      client_id: clientId,
      service_id: serviceId,
      package_name: packageName,
      total_price: totalPrice,
      paid_amount: initialPayment,
      total_sessions: totalSessions,
      notes,
    })
    .select('id')
    .single()

  if (error) return { error: 'Impossible de créer le forfait' }

  if (initialPayment > 0 && pkg) {
    const method = (formData.get('payment_method') as string) || 'cash'
    await admin.from('package_payments').insert({
      package_id: pkg.id,
      clinic_id: clinicId,
      amount: initialPayment,
      payment_method: method,
      notes: 'Premier paiement',
    })
  }

  revalidatePath('/dashboard/packages')
  revalidatePath('/dashboard/revenue')
  return { success: true }
}

export async function updatePackage(id: string, formData: FormData): Promise<Result> {
  const auth = await getAuthorizedClinic({ manage: true })
  if ('error' in auth) return { error: auth.error }
  const { clinicId } = auth

  const serviceId = ((formData.get('service_id') as string) ?? '').trim()
  const packageName = ((formData.get('package_name') as string) ?? '').trim()
  const totalPrice = parseFloat(formData.get('total_price') as string) || 0
  const totalSessions = parseInt(formData.get('total_sessions') as string) || 1
  const notes = (formData.get('notes') as string) || null

  if (!serviceId) return { error: 'Choisissez une prestation pour ce forfait' }
  if (!packageName) return { error: 'Le nom du forfait est obligatoire' }

  const admin = createAdminClient()

  // Re-validate the service against the clinic — the user could have edited
  // the dropdown HTML or carried over a service that no longer belongs here.
  const { data: svcRow } = await admin
    .from('services')
    .select('id')
    .eq('id', serviceId)
    .eq('clinic_id', clinicId)
    .maybeSingle()
  if (!svcRow) return { error: 'Prestation introuvable' }

  const { error } = await admin
    .from('treatment_packages')
    .update({
      service_id: serviceId,
      package_name: packageName,
      total_price: totalPrice,
      total_sessions: totalSessions,
      notes,
    })
    .eq('id', id)
    .eq('clinic_id', clinicId)

  if (error) return { error: 'Impossible de modifier le forfait' }

  revalidatePath('/dashboard/packages')
  revalidatePath('/dashboard/revenue')
  return { success: true }
}

export async function cancelPackage(id: string): Promise<Result> {
  const auth = await getAuthorizedClinic({ manage: true })
  if ('error' in auth) return { error: auth.error }
  const { clinicId } = auth

  const admin = createAdminClient()
  const { error } = await admin
    .from('treatment_packages')
    .update({ status: 'cancelled' })
    .eq('id', id)
    .eq('clinic_id', clinicId)

  if (error) return { error: 'Impossible d’annuler le forfait' }

  revalidatePath('/dashboard/packages')
  return { success: true }
}

export async function addPackagePayment(packageId: string, formData: FormData): Promise<Result> {
  const auth = await getAuthorizedClinic({ manage: true })
  if ('error' in auth) return { error: auth.error }
  const { clinicId } = auth

  const amount = parseFloat(formData.get('amount') as string)
  const paidAt =
    (formData.get('paid_at') as string) ||
    new Date().toISOString().slice(0, 10)
  const method = (formData.get('payment_method') as string) || 'cash'
  const notes = (formData.get('notes') as string) || null

  if (isNaN(amount) || amount <= 0) return { error: 'Le montant doit être supérieur à 0' }

  const admin = createAdminClient()

  // Verify the package belongs to this clinic
  const { data: pkg } = await admin
    .from('treatment_packages')
    .select('id, paid_amount')
    .eq('id', packageId)
    .eq('clinic_id', clinicId)
    .single()

  if (!pkg) return { error: 'Forfait introuvable' }

  const { error: payErr } = await admin.from('package_payments').insert({
    package_id: packageId,
    clinic_id: clinicId,
    amount,
    paid_at: paidAt,
    payment_method: method,
    notes,
  })

  if (payErr) return { error: 'Impossible d’enregistrer le paiement' }

  await admin
    .from('treatment_packages')
    .update({ paid_amount: (pkg.paid_amount ?? 0) + amount })
    .eq('id', packageId)
    .eq('clinic_id', clinicId)

  revalidatePath('/dashboard/packages')
  revalidatePath('/dashboard/revenue')
  return { success: true }
}

export async function manualIncrementSession(packageId: string): Promise<Result> {
  const auth = await getAuthorizedClinic({ manage: true })
  if ('error' in auth) return { error: auth.error }
  const { clinicId } = auth

  const admin = createAdminClient()

  const { data: pkg } = await admin
    .from('treatment_packages')
    .select('completed_sessions, total_sessions')
    .eq('id', packageId)
    .eq('clinic_id', clinicId)
    .single()

  if (!pkg) return { error: 'Forfait introuvable' }
  if (pkg.completed_sessions >= pkg.total_sessions)
    return { error: 'Toutes les séances sont déjà faites' }

  const newCompleted = pkg.completed_sessions + 1
  const { error } = await admin
    .from('treatment_packages')
    .update({
      completed_sessions: newCompleted,
      status: newCompleted >= pkg.total_sessions ? 'completed' : 'active',
    })
    .eq('id', packageId)
    .eq('clinic_id', clinicId)

  if (error) return { error: 'Impossible de mettre à jour les séances' }

  revalidatePath('/dashboard/packages')
  return { success: true }
}
