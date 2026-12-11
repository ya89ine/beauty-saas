'use client'

import { useEffect, useRef, useState } from 'react'
import { Loader2, Phone, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  importGhlContact,
  recentOnePercentContacts,
  searchClients,
  type ClientSummary,
} from '../appointments/actions'

/**
 * OnePercent contacts shown inside "Ajouter une cliente": the newest leads
 * before typing, then matches for what is typed in the name field.
 */
export function OnePercentSuggestions({ query, onAdded }: { query: string; onAdded: (name: string) => void }) {
  const [results, setResults] = useState<ClientSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [adding, setAdding] = useState<string | null>(null)
  const latest = useRef('')

  useEffect(() => {
    const q = query.trim()
    latest.current = q
    setLoading(true)
    const t = setTimeout(async () => {
      const list = q.length >= 2
        ? ((await searchClients(q)).clients ?? []).filter((c) => c.source === 'onepercent')
        : await recentOnePercentContacts()
      if (latest.current !== q) return
      setResults(list.slice(0, 8))
      setLoading(false)
    }, q ? 300 : 0)
    return () => clearTimeout(t)
  }, [query])

  async function add(c: ClientSummary) {
    setAdding(c.id)
    const r = await importGhlContact(c.id.slice(4))
    setAdding(null)
    if (r.error || !r.client) {
      toast.error(r.error ?? 'Impossible d’ajouter cette cliente')
      return
    }
    toast.success(`${r.client.name} ajoutée depuis OnePercent`)
    onAdded(r.client.name)
  }

  if (!loading && results.length === 0) return null

  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50/50">
      <p className="flex items-center justify-between px-3 pt-2.5 text-xs font-medium text-amber-900">
        {query.trim().length >= 2 ? 'Trouvées dans OnePercent' : 'Derniers contacts OnePercent'}
        {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
      </p>
      <ul className="max-h-48 overflow-y-auto py-1">
        {results.map((c) => (
          <li key={c.id} className="flex items-center gap-2.5 px-3 py-1.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-amber-100 text-xs font-semibold text-amber-800">
              {c.name.charAt(0).toUpperCase()}
            </span>
            <span className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium leading-tight">{c.name}</p>
              {c.phone && (
                <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
                  <Phone className="h-3 w-3" /> <span className="tabular-nums">{c.phone}</span>
                </p>
              )}
            </span>
            <Button type="button" size="sm" variant="outline" onClick={() => add(c)} disabled={adding !== null}>
              {adding === c.id ? <Loader2 className="animate-spin" /> : <UserPlus />}
              Ajouter
            </Button>
          </li>
        ))}
      </ul>
    </div>
  )
}
