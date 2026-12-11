'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Download, Loader2, Phone, Search, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  importGhlContact,
  recentOnePercentContacts,
  searchClients,
  type ClientSummary,
} from '../appointments/actions'

/** "Importer depuis OnePercent": newest leads, or search the whole CRM. */
export function OnePercentImport() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<ClientSummary[]>([])
  const [loading, setLoading] = useState(false)
  const [adding, setAdding] = useState<string | null>(null)
  const [added, setAdded] = useState<Set<string>>(new Set())
  const latest = useRef('')

  useEffect(() => {
    if (!open) return
    const q = query.trim()
    latest.current = q
    setLoading(true)
    const t = setTimeout(async () => {
      const list = q.length >= 2
        ? ((await searchClients(q)).clients ?? []).filter((c) => c.source === 'onepercent')
        : await recentOnePercentContacts()
      if (latest.current !== q) return
      setResults(list)
      setLoading(false)
    }, q ? 300 : 0)
    return () => clearTimeout(t)
  }, [open, query])

  async function add(c: ClientSummary) {
    setAdding(c.id)
    const r = await importGhlContact(c.id.slice(4))
    setAdding(null)
    if (r.error || !r.client) {
      toast.error(r.error ?? 'Impossible d’ajouter cette cliente')
      return
    }
    setAdded((prev) => new Set(prev).add(c.id))
    toast.success(`${r.client.name} ajoutée à vos clientes`)
    router.refresh()
  }

  return (
    <>
      <Button variant="outline" onClick={() => { setQuery(''); setOpen(true) }}>
        <Download />
        Importer depuis OnePercent
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Importer depuis OnePercent</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Les derniers contacts arrivés dans OnePercent (WhatsApp, formulaires, publicités). Tapez un nom ou un
            numéro pour chercher dans tous les contacts.
          </p>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Nom, téléphone ou email…"
              className="pl-8"
              autoComplete="off"
            />
          </div>
          <div className="max-h-80 overflow-y-auto rounded-lg border border-border">
            {loading ? (
              <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Recherche dans OnePercent…
              </div>
            ) : results.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">
                {query.trim().length >= 2 ? 'Aucun nouveau contact trouvé.' : 'Aucun nouveau contact pour le moment.'}
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {results.map((c) => (
                  <li key={c.id} className="flex items-center gap-3 px-3 py-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-amber-100 text-xs font-semibold text-amber-800">
                      {c.name.charAt(0).toUpperCase()}
                    </span>
                    <span className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{c.name}</p>
                      {c.phone && (
                        <p className="flex items-center gap-1 text-xs text-muted-foreground">
                          <Phone className="h-3 w-3" /> <span className="tabular-nums">{c.phone}</span>
                        </p>
                      )}
                    </span>
                    {added.has(c.id) ? (
                      <span className="text-xs font-medium text-emerald-700">Ajoutée</span>
                    ) : (
                      <Button size="sm" variant="outline" onClick={() => add(c)} disabled={adding === c.id}>
                        {adding === c.id ? <Loader2 className="animate-spin" /> : <UserPlus />}
                        Ajouter
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
