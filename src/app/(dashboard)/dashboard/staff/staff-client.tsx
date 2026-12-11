'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, MoreHorizontal, Pencil, Trash2, UserCheck, Mail, KeyRound, Copy, MessageCircle } from 'lucide-react'

function getInitials(name: string): string {
  return name.split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase()
}

const ROLE_COLORS: Record<string, { bg: string; text: string }> = {
  owner:   { bg: 'bg-violet-100', text: 'text-violet-700' },
  manager: { bg: 'bg-blue-100',   text: 'text-blue-700'   },
  staff:   { bg: 'bg-slate-100',  text: 'text-slate-600'  },
}
import { toast } from 'sonner'
import type { Staff } from '@/types/database'
import { createStaff, updateStaff, deleteStaff, createAccessLink } from './actions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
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

const ROLE_LABELS: Record<Staff['role'], string> = {
  owner: 'Propriétaire',
  manager: 'Gérante',
  staff: 'Praticienne',
}

interface Props {
  staffList: Staff[]
}

export function StaffClient({ staffList }: Props) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<Staff | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()
  const [access, setAccess] = useState<{ name: string; phone: string | null; link: string } | null>(null)

  function handleAccessLink(s: Staff) {
    startTransition(async () => {
      const result = await createAccessLink(s.id)
      if (result.error || !result.link) {
        toast.error(result.error ?? 'Impossible de générer le lien')
        return
      }
      setAccess({ name: s.name, phone: s.phone, link: result.link })
      router.refresh()
    })
  }

  function accessMessage(a: { name: string; link: string }) {
    const first = a.name.split(' ')[0]
    return `Bonjour ${first}, voici votre accès à votre agenda OnePercent. Cliquez sur ce lien (valable 1 heure) et choisissez votre mot de passe : ${a.link}\nEnsuite, connectez-vous ici : ${window.location.origin}/login`
  }

  function openCreate() {
    setEditing(null)
    setFormError(null)
    setOpen(true)
  }

  function openEdit(s: Staff) {
    setEditing(s)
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
        ? await updateStaff(editing.id, formData)
        : await createStaff(formData)

      if (result.error) {
        setFormError(result.error)
        return
      }
      setOpen(false)
      toast.success(editing ? 'Membre mis à jour' : 'Membre ajouté')
      router.refresh()
    })
  }

  function handleDelete(s: Staff) {
    if (s.role === 'owner') {
      toast.error('Impossible de supprimer la propriétaire du centre')
      return
    }
    if (!confirm(`Retirer « ${s.name} » de l’équipe ? Son accès sera supprimé.`)) return

    startTransition(async () => {
      const result = await deleteStaff(s.id)
      if (result.error) {
        toast.error(result.error)
        return
      }
      toast.success('Membre retiré')
      router.refresh()
    })
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Équipe</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Gérez les membres de votre équipe et leurs accès
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus />
          Ajouter un membre
        </Button>
      </div>

      {staffList.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-card py-24 text-center shadow-card">
          <UserCheck className="h-10 w-10 text-muted-foreground/40" />
          <p className="font-medium">Aucun membre pour le moment</p>
          <p className="text-sm text-muted-foreground">
            Ajoutez votre équipe pour lui attribuer des rendez-vous.
          </p>
          <Button onClick={openCreate} className="mt-2">
            <Plus />
            Ajouter un membre
          </Button>
        </div>
      ) : (
        <div className="rounded-2xl border border-border bg-card shadow-card">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Nom</TableHead>
                <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Email</TableHead>
                <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Téléphone</TableHead>
                <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Rôle</TableHead>
                <TableHead className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Accès</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {staffList.map((s) => {
                const roleColor = ROLE_COLORS[s.role] ?? ROLE_COLORS.staff
                return (
                <TableRow key={s.id} className="hover:bg-muted/30">
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${roleColor.bg} ${roleColor.text}`}>
                        {getInitials(s.name)}
                      </div>
                      <span className="font-medium">{s.name}</span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <span className="flex items-center gap-1.5 text-muted-foreground text-sm">
                      <Mail className="h-3 w-3 shrink-0" />{s.email}
                    </span>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{s.phone ?? <span className="text-muted-foreground/40">—</span>}</TableCell>
                  <TableCell>
                    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${roleColor.bg} ${roleColor.text}`}>
                      {ROLE_LABELS[s.role]}
                    </span>
                  </TableCell>
                  <TableCell>
                    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      s.is_active
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-muted text-muted-foreground'
                    }`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${s.is_active ? 'bg-emerald-500' : 'bg-muted-foreground/40'}`} />
                      {!s.is_active ? 'Désactivé' : s.user_id ? 'Peut se connecter' : 'Sans accès'}
                    </span>
                  </TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger render={<Button variant="ghost" size="icon" />}>
                        <MoreHorizontal className="h-4 w-4" />
                        <span className="sr-only">Actions</span>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => openEdit(s)}>
                          <Pencil />
                          Modifier
                        </DropdownMenuItem>
                        {s.is_active && s.email && (
                          <DropdownMenuItem onClick={() => handleAccessLink(s)}>
                            <KeyRound />
                            Envoyer un lien d’accès
                          </DropdownMenuItem>
                        )}
                        {s.role !== 'owner' && (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              variant="destructive"
                              onClick={() => handleDelete(s)}
                            >
                              <Trash2 />
                              Retirer
                            </DropdownMenuItem>
                          </>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              )})}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editing ? 'Modifier le membre' : 'Ajouter un membre'}</DialogTitle>
          </DialogHeader>

          <form
            key={editing?.id ?? 'new'}
            id="staff-form"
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
                placeholder="Fatima Zahra"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="email">Email *</Label>
                <Input
                  id="email"
                  name="email"
                  type="email"
                  required
                  defaultValue={editing?.email}
                  placeholder="fatima@studio.com"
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
              <Label htmlFor="role">Rôle</Label>
              <select
                id="role"
                name="role"
                defaultValue={editing?.role ?? 'staff'}
                className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none transition-colors focus-visible:border-ring cursor-pointer"
              >
                {editing?.role === 'owner' && <option value="owner">Propriétaire</option>}
                <option value="manager">Gérante (accès complet)</option>
                <option value="staff">Praticienne (agenda et clientes)</option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="is_active"
                name="is_active"
                defaultChecked={editing ? editing.is_active : true}
                className="h-4 w-4 rounded border-input accent-primary"
              />
              <Label htmlFor="is_active">Actif</Label>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="password">
                {editing?.user_id ? 'Nouveau mot de passe' : 'Mot de passe de connexion'}
              </Label>
              <Input
                id="password"
                name="password"
                type="password"
                minLength={8}
                autoComplete="new-password"
                placeholder={editing?.user_id ? 'Laisser vide pour ne pas changer' : 'Optionnel — 8 caractères minimum'}
              />
              <p className="text-xs text-muted-foreground">
                Avec un mot de passe, ce membre se connecte avec son email et voit l’agenda et les clientes.
              </p>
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
            <Button type="submit" form="staff-form" disabled={isPending}>
              {isPending ? 'Enregistrement…' : editing ? 'Enregistrer' : 'Ajouter'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={!!access} onOpenChange={(o) => { if (!o) setAccess(null) }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Lien d’accès pour {access?.name}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Envoyez ce lien à {access?.name.split(' ')[0]}. En l’ouvrant, elle choisit elle-même son mot de passe.
            Le lien fonctionne une seule fois, pendant 1 heure. Générez-le juste avant de l’envoyer.
          </p>
          <div className="break-all rounded-lg border border-border bg-muted/40 p-3 font-mono text-xs">{access?.link}</div>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button
              variant="outline"
              onClick={() => {
                if (!access) return
                navigator.clipboard.writeText(accessMessage(access)).then(() => toast.success('Message copié'))
              }}
            >
              <Copy />
              Copier le message
            </Button>
            {access && (
              <Button
                render={
                  <a
                    href={`https://wa.me/${(access.phone ?? '').replace(/[^0-9]/g, '').replace(/^0/, '212')}?text=${encodeURIComponent(accessMessage(access))}`}
                    target="_blank"
                    rel="noreferrer"
                  />
                }
              >
                <MessageCircle />
                Envoyer sur WhatsApp
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
