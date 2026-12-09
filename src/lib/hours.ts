// Opening hours stored on clinics.opening_hours (jsonb), keyed by weekday.
// A null day means the centre is closed that day.

export const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const
export type Weekday = (typeof WEEKDAYS)[number]

export const WEEKDAY_LABELS: Record<Weekday, string> = {
  mon: 'Lundi',
  tue: 'Mardi',
  wed: 'Mercredi',
  thu: 'Jeudi',
  fri: 'Vendredi',
  sat: 'Samedi',
  sun: 'Dimanche',
}

export type DayHours = { open: string; close: string } | null
export type OpeningHours = Record<Weekday, DayHours>

export const DEFAULT_HOURS: OpeningHours = {
  mon: { open: '09:30', close: '19:00' },
  tue: { open: '09:30', close: '19:00' },
  wed: { open: '09:30', close: '19:00' },
  thu: { open: '09:30', close: '19:00' },
  fri: { open: '09:30', close: '19:00' },
  sat: { open: '09:30', close: '14:00' },
  sun: null,
}

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/

export function normalizeHours(raw: unknown): OpeningHours {
  const out = { ...DEFAULT_HOURS }
  if (!raw || typeof raw !== 'object') return out
  const obj = raw as Record<string, unknown>
  for (const d of WEEKDAYS) {
    if (!(d in obj)) continue
    const v = obj[d] as { open?: unknown; close?: unknown } | null
    if (v === null) {
      out[d] = null
    } else if (v && typeof v.open === 'string' && typeof v.close === 'string' && TIME_RE.test(v.open) && TIME_RE.test(v.close) && v.open < v.close) {
      out[d] = { open: v.open, close: v.close }
    }
  }
  return out
}

export function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}
