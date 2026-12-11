'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, MoreHorizontal, Pencil, Trash2, Users, Mail, Phone } from 'lucide-react'

function getInitials(name: string): string {
  return name.split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase()
}

// Per-client roll-up computed server-side. Kept here as a public type so the
// page component can share the shape with the table renderer.
export type ClientBilling = {
  paid: number
  deliveredValue: number
  committed: number
  balance: number
  sessionsUsed: number
  sessionsRemaining: number
  activePackages: number
}

function formatDH(n: number): string {
  return `${n.toLocaleString('fr-MA', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} DH`
}

import { toast } from 'sonner'
import type { Client } from '@/types/database'
import { createClient_, updateClient_, deleteClient_ } from './actions'
import { OnePercentSuggestions } from './onepercent-import'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

interface Props {
  clients: Client[]
  billing: Map<string, ClientBilling>
}

const ZERO_BILLING: ClientBilling = {
  paid: 0,
  deliveredValue: 0,
  committed: 0,
  balance: 0,
  sessionsUsed: 0,
  sessionsRemaining: 0,
  activePackages: 0,
}

export function ClientsClient({ clients, billing }: Props) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<Client | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()
  const [nameQuery, setNameQuery] = useState('')

  function openCreate() {
    setEditing(null)
    setFormError(null)
    setNameQuery('')
    setOpen(true)
  }

  function openEdit(c: Client) {
    setEditing(c)
    setFormError(null)
    setOpen(true)
  }

  function handleOpenChange(next: boolean) {
    if (!isPending) setOpen(next)
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const formData = new FormData(e.currentTarget)

    startTransition(async () => {
      const result = editing
        ? await updateClient_(editing.id, formData)
        : await createClient_(formData)

      if (result.error) {
        setFormError(result.error)
        return
      }
      setOpen(false)
      toast.success(editing ? 'Cliente modifiée' : 'Cliente ajoutée')
      router.refresh()
    })
  }

  function handleDelete(c: Client) {
    if (!confirm(`Supprimer « ${c.name} » ? Cette action est définitive.`)) return

    startTransition(async () => {
      const result = await deleteClient_(c.id)
      if (result.error) {
        toast.error(result.error)
        return
      }
      toast.success('Cliente supprimée')
      router.refresh()
    })
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Clientes</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Consultez et gérez le fichier de vos clientes
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus />
          Ajouter une cliente
        </Button>
      </div>

      {clients.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-card py-24 text-center shadow-card">
          <Users className="h-10 w-10 text-muted-foreground/40" />
          <p className="font-medium">Aucune cliente pour le moment</p>
          <p className="text-sm text-muted-foreground">
            Ajoutez votre première cliente pour suivre son historique.
          </p>
          <Button onClick={openCreate} className="mt-2">
            <Plus />
            Ajouter une cliente
          </Button>
        </div>
      ) : (
        <div className="rounded-2xl border border-border bg-card shadow-card overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Nom</TableHead>
                <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Contact</TableHead>
                <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Séances</TableHead>
                <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground text-right">Payé</TableHead>
                <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground text-right">Valeur consommée</TableHead>
                <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground text-right">Reste à payer</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {clients.map((c) => {
                const b = billing.get(c.id) ?? ZERO_BILLING
                return (
                  <TableRow key={c.id} className="hover:bg-muted/30">
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                          {getInitials(c.name)}
                        </div>
                        <span className="font-medium">{c.name}</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col gap-0.5 text-xs text-muted-foreground">
                        {c.email
                          ? <span className="flex items-center gap-1.5"><Mail className="h-3 w-3 shrink-0" />{c.email}</span>
                          : null}
                        {c.phone
                          ? <span className="flex items-center gap-1.5"><Phone className="h-3 w-3 shrink-0" />{c.phone}</span>
                          : null}
                        {!c.email && !c.phone && <span className="text-muted-foreground/40">—</span>}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col leading-tight">
                        <span className="text-sm font-medium tabular-nums">
                          {b.sessionsUsed} <span className="text-muted-foreground font-normal">{b.sessionsUsed === 1 ? 'séance faite' : 'séances faites'}</span>
                        </span>
                        {b.activePackages > 0 ? (
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {b.sessionsRemaining} restante{b.sessionsRemaining === 1 ? '' : 's'} · {b.activePackages} forfait{b.activePackages === 1 ? '' : 's'}
                          </span>
                        ) : (
                          <span className="text-xs text-muted-foreground/60">Aucun forfait actif</span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {b.paid > 0
                        ? <span className="text-emerald-700">{formatDH(b.paid)}</span>
                        : <span className="text-muted-foreground/40">—</span>}
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-muted-foreground">
                      {b.deliveredValue > 0
                        ? formatDH(b.deliveredValue)
                        : <span className="text-muted-foreground/40">—</span>}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {b.balance > 0 ? (
                        <span className="font-medium text-amber-600">{formatDH(b.balance)}</span>
                      ) : b.balance < 0 ? (
                        <span className="font-medium text-emerald-700">+{formatDH(-b.balance)}</span>
                      ) : (
                        <span className="text-muted-foreground/60">{formatDH(0)}</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <DropdownMenu>
                        <DropdownMenuTrigger render={<Button variant="ghost" size="icon" />}>
                          <MoreHorizontal className="h-4 w-4" />
                          <span className="sr-only">Actions</span>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => openEdit(c)}>
                            <Pencil />
                            Modifier
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem variant="destructive" onClick={() => handleDelete(c)}>
                            <Trash2 />
                            Supprimer
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editing ? 'Modifier la cliente' : 'Ajouter une cliente'}</DialogTitle>
          </DialogHeader>

          <form
            key={editing?.id ?? 'new'}
            id="client-form"
            onSubmit={handleSubmit}
            className="flex flex-col gap-4"
          >
            {formError && (
              <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                {formError}
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="name">Nom complet *</Label>
              <Input
                id="name"
                name="name"
                required
                defaultValue={editing?.name}
                placeholder="Sara Benali"
                autoComplete="off"
                onChange={(e) => { if (!editing) setNameQuery(e.target.value) }}
              />
            </div>

            {!editing && (
              <OnePercentSuggestions
                query={nameQuery}
                onAdded={() => {
                  setOpen(false)
                  router.refresh()
                }}
              />
            )}

            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  name="email"
                  type="email"
                  defaultValue={editing?.email ?? ''}
                  placeholder="sara@example.com"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="phone">Téléphone</Label>
                <Input
                  id="phone"
                  name="phone"
                  type="tel"
                  defaultValue={editing?.phone ?? ''}
                  placeholder="+212 6 00 00 00 00"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="date_of_birth">Date de naissance</Label>
              <Input
                id="date_of_birth"
                name="date_of_birth"
                type="date"
                defaultValue={editing?.date_of_birth ?? ''}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="notes">Notes</Label>
              <Textarea
                id="notes"
                name="notes"
                defaultValue={editing?.notes ?? ''}
                placeholder="Allergies, preferences…"
              />
            </div>
          </form>

          <DialogFooter>
            <Button
              variant="outline"
              type="button"
              disabled={isPending}
              onClick={() => setOpen(false)}
            >
              Annuler
            </Button>
            <Button type="submit" form="client-form" disabled={isPending}>
              {isPending ? 'Enregistrement…' : editing ? 'Enregistrer' : 'Ajouter une cliente'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
