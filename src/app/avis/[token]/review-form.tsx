'use client'

import { useState, useTransition } from 'react'
import { Star, CheckCircle2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { submitReview } from './actions'

const LABELS = ['', 'Pas satisfaite', 'Peut mieux faire', 'Bien', 'Très bien', 'Excellent !']

export function ReviewForm(props: {
  token: string
  alreadyDone: boolean
  clinicName: string
  staffName: string | null
  serviceName: string | null
  firstName: string
  googleUrl: string | null
}) {
  const [rating, setRating] = useState(0)
  const [hover, setHover] = useState(0)
  const [comment, setComment] = useState('')
  const [done, setDone] = useState(props.alreadyDone)
  const [googleUrl, setGoogleUrl] = useState<string | null>(props.googleUrl)
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  if (done) {
    return (
      <div className="flex flex-col items-center gap-3 text-center">
        <CheckCircle2 className="h-10 w-10 text-emerald-600" />
        <p className="text-lg font-semibold">Merci {props.firstName} !</p>
        <p className="text-sm text-muted-foreground">
          Votre avis a bien été transmis à l’équipe de {props.clinicName}. Il nous aide à vous offrir le meilleur.
        </p>
        {googleUrl && (
          <div className="mt-2 w-full rounded-xl bg-muted/50 p-4">
            <p className="text-sm">Vous avez aimé votre expérience ? Partagez-la en 30 secondes sur Google, cela nous aide énormément.</p>
            <Button className="mt-3 w-full" render={<a href={googleUrl} target="_blank" rel="noreferrer" />}>
              Laisser un avis Google
            </Button>
          </div>
        )}
      </div>
    )
  }

  const shown = hover || rating
  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault()
        if (!rating) {
          setError('Merci de choisir une note.')
          return
        }
        setError(null)
        startTransition(async () => {
          const r = await submitReview(props.token, rating, comment)
          if (r.error) {
            setError(r.error)
            return
          }
          setGoogleUrl(r.googleUrl ?? null)
          setDone(true)
        })
      }}
    >
      <div className="text-center">
        <p className="text-lg font-semibold">Bonjour {props.firstName}, comment s’est passée votre séance ?</p>
        <p className="mt-1 text-sm text-muted-foreground">
          {props.serviceName ? `${props.serviceName}` : 'Votre séance'}
          {props.staffName ? ` avec ${props.staffName}` : ''} · {props.clinicName}
        </p>
      </div>

      <div className="flex flex-col items-center gap-2">
        <div className="flex gap-1.5" onMouseLeave={() => setHover(0)}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              aria-label={`${n} étoile${n > 1 ? 's' : ''}`}
              onMouseEnter={() => setHover(n)}
              onClick={() => setRating(n)}
              className="rounded-md p-1 transition-transform active:scale-90"
            >
              <Star className={`h-9 w-9 ${n <= shown ? 'fill-amber-400 text-amber-400' : 'text-muted-foreground/30'}`} />
            </button>
          ))}
        </div>
        <p className="h-5 text-sm font-medium text-muted-foreground">{LABELS[shown]}</p>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="comment" className="text-sm font-medium">
          {rating && rating <= 3 ? 'Qu’est-ce qui aurait pu être mieux ?' : 'Un petit mot ? (facultatif)'}
        </label>
        <Textarea id="comment" value={comment} onChange={(e) => setComment(e.target.value)} rows={3} maxLength={1000} />
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}
      <Button type="submit" disabled={isPending} size="lg">
        {isPending ? 'Envoi…' : 'Envoyer mon avis'}
      </Button>
      <p className="text-center text-[11px] text-muted-foreground">Votre avis est transmis uniquement au centre.</p>
    </form>
  )
}
