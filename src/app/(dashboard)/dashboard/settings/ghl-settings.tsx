'use client'

import { useState, useTransition, type CSSProperties } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  connectGhl,
  disconnectGhl,
  saveGhlCalendar,
  saveStaffGhlUser,
  syncUpcomingToGhl,
  type GhlStatus,
} from './ghl-actions'

export function GhlSettings({ status }: { status: GhlStatus }) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [formError, setFormError] = useState<string | null>(null)

  function onConnect(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setFormError(null)
    const fd = new FormData(e.currentTarget)
    startTransition(async () => {
      const r = await connectGhl(fd)
      if (r.error) { setFormError(r.error); return }
      toast.success('OnePercent connecté')
      router.refresh()
    })
  }

  return (
    <div className="rounded-2xl border border-border bg-card p-6 shadow-card">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-medium">Connexion OnePercent</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Synchronise les clientes et les rendez-vous avec le compte OnePercent du centre, pour que
            les rappels WhatsApp et l’assistante IA travaillent sur le même agenda.
          </p>
        </div>
        <span
          className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${
            status.connected && status.calendarId
              ? 'bg-emerald-50 text-emerald-700'
              : status.connected
                ? 'bg-amber-50 text-amber-700'
                : 'bg-muted text-muted-foreground'
          }`}
        >
          {status.connected && status.calendarId ? 'Synchronisé' : status.connected ? 'Agenda à choisir' : 'Non connecté'}
        </span>
      </div>

      {(formError || status.error) && (
        <div className="mb-4 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {formError ?? status.error}
        </div>
      )}

      <form onSubmit={onConnect} autoComplete="off" className="flex flex-col gap-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="location_id">Location ID</Label>
            <Input
              id="location_id"
              name="location_id"
              autoComplete="off"
              spellCheck={false}
              data-1p-ignore
              data-lpignore="true"
              defaultValue={status.locationId ?? ''}
              placeholder="ex. GSSIk4j88qkRfKED0ezZ"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="token">Clé d’intégration privée</Label>
            <Input
              id="token"
              name="token"
              type="text"
              autoComplete="off"
              spellCheck={false}
              data-1p-ignore
              data-lpignore="true"
              style={{ WebkitTextSecurity: 'disc' } as CSSProperties}
              placeholder={status.connected ? 'Enregistrée — laisser vide pour la garder' : 'pit-…'}
            />
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Dans OnePercent : Paramètres → Intégrations privées → créer une clé avec l’accès aux contacts,
          agendas et utilisateurs.
        </p>
        <div className="flex gap-2">
          <Button type="submit" disabled={isPending}>
            {isPending ? 'Connexion…' : status.connected ? 'Mettre à jour' : 'Connecter'}
          </Button>
          {status.connected && (
            <Button
              type="button"
              variant="outline"
              disabled={isPending}
              onClick={() => {
                if (!confirm('Déconnecter OnePercent ? La synchronisation s’arrêtera.')) return
                startTransition(async () => {
                  await disconnectGhl()
                  toast.success('OnePercent déconnecté')
                  router.refresh()
                })
              }}
            >
              Déconnecter
            </Button>
          )}
        </div>
      </form>

      {status.connected && (
        <div className="mt-6 flex flex-col gap-5 border-t pt-5">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ghl_calendar">Agenda OnePercent à synchroniser</Label>
            <select
              id="ghl_calendar"
              defaultValue={status.calendarId ?? ''}
              disabled={isPending}
              onChange={(e) => {
                const v = e.target.value
                startTransition(async () => {
                  const r = await saveGhlCalendar(v)
                  if (r.error) toast.error(r.error)
                  else { toast.success('Agenda enregistré'); router.refresh() }
                })
              }}
              className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring cursor-pointer"
            >
              <option value="">Choisir un agenda…</option>
              {status.calendars.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>

          {status.users.length > 0 && (
            <div className="flex flex-col gap-2">
              <Label>Correspondance de l’équipe</Label>
              <p className="text-xs text-muted-foreground">
                Associez chaque membre à son utilisateur OnePercent pour que les rendez-vous lui soient attribués des deux côtés.
              </p>
              {status.staff.map((s) => (
                <div key={s.id} className="grid grid-cols-[1fr_1fr] items-center gap-3">
                  <span className="text-sm">{s.name}</span>
                  <select
                    defaultValue={s.ghl_user_id ?? ''}
                    onChange={(e) => {
                      const v = e.target.value
                      startTransition(async () => {
                        const r = await saveStaffGhlUser(s.id, v)
                        if (r.error) toast.error(r.error)
                        else toast.success('Enregistré')
                      })
                    }}
                    className="h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring cursor-pointer"
                  >
                    <option value="">— Aucun —</option>
                    {status.users.map((u) => (
                      <option key={u.id} value={u.id}>{u.name}</option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          )}

          {status.webhookUrl && (
            <div className="flex flex-col gap-1.5">
              <Label>Lien de retour (webhook) pour les workflows OnePercent</Label>
              <p className="text-xs text-muted-foreground">
                Dans OnePercent, ajoutez une action « Webhook » (POST) avec ce lien dans les workflows
                « Rendez-vous réservé / statut modifié » et « Contact créé ». Les rendez-vous pris par
                l’assistante IA ou les formulaires arriveront alors dans cet agenda.
              </p>
              <div className="flex items-center gap-2">
                <code className="block flex-1 rounded-lg bg-muted px-3 py-2 text-xs break-all">{status.webhookUrl}</code>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => navigator.clipboard.writeText(status.webhookUrl ?? '').then(() => toast.success('Lien copié'))}
                >
                  Copier
                </Button>
              </div>
            </div>
          )}

          {status.calendarId && (
            <div>
              <Button
                type="button"
                variant="outline"
                disabled={isPending}
                onClick={() => {
                  startTransition(async () => {
                    const r = await syncUpcomingToGhl()
                    if (r.error) toast.error(r.error)
                    else toast.success(`${r.count ?? 0} rendez-vous envoyés vers OnePercent`)
                  })
                }}
              >
                Envoyer les rendez-vous à venir vers OnePercent
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
