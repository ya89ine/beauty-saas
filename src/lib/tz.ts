// Small time-zone helpers built on Intl, so server code (which runs in UTC)
// can reason in the clinic's local time (Morocco by default).

export const DEFAULT_TZ = 'Africa/Casablanca'

export function clinicTz(tz: string | null | undefined): string {
  return !tz || tz === 'UTC' ? DEFAULT_TZ : tz
}

/** Offset in minutes of `tz` from UTC at the given instant (e.g. +60). */
export function tzOffsetMinutes(instant: Date, tz: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(instant)
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value)
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'))
  return Math.round((asUtc - instant.getTime()) / 60000)
}

/** Converts a wall-clock time in `tz` to the matching UTC instant. */
export function zonedToUtc(
  year: number,
  month: number, // 1-12
  day: number,
  hour: number,
  minute: number,
  tz: string,
): Date {
  const guess = new Date(Date.UTC(year, month - 1, day, hour, minute))
  const offset = tzOffsetMinutes(guess, tz)
  const first = new Date(guess.getTime() - offset * 60000)
  // Re-check once in case the offset differs at the corrected instant (DST).
  const offset2 = tzOffsetMinutes(first, tz)
  return offset2 === offset ? first : new Date(guess.getTime() - offset2 * 60000)
}

/** Parses "YYYY-MM-DD" + "HH:MM" given in `tz` into a UTC Date. */
export function parseZoned(date: string, time: string, tz: string): Date | null {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim())
  const tm = /^(\d{1,2}):(\d{2})/.exec(time.trim())
  if (!dm || !tm) return null
  return zonedToUtc(Number(dm[1]), Number(dm[2]), Number(dm[3]), Number(tm[1]), Number(tm[2]), tz)
}

/** Wall-clock parts of an instant in `tz`. */
export function zonedParts(instant: Date, tz: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    weekday: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(instant)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
  return {
    year: Number(get('year')),
    month: Number(get('month')),
    day: Number(get('day')),
    hour: Number(get('hour')),
    minute: Number(get('minute')),
    weekday: get('weekday').toLowerCase().slice(0, 3), // mon, tue, …
  }
}

/** "YYYY-MM-DD" of an instant in `tz`. */
export function zonedDateKey(instant: Date, tz: string): string {
  const p = zonedParts(instant, tz)
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`
}
