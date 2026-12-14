export const TZ = 'Asia/Beirut'

export function clock(ts: number, tz = TZ): string {
  return new Date(ts * 1000).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: tz })
}

export function dayLabel(ts: number, tz = TZ): string {
  return new Date(ts * 1000).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: tz })
}

/** "02:35", "02:35 tomorrow", or "Tue 02:35" further out. */
export function untilLabel(ts: number, now: number, tz = TZ): string {
  const d = localDate(ts, tz)
  if (d === localDate(now, tz)) return clock(ts, tz)
  if (d === localDate(now + 86400, tz)) return `${clock(ts, tz)} tomorrow`
  return `${dayLabel(ts, tz).split(' ')[0]} ${clock(ts, tz)}`
}

export function hm(hours: number): string {
  const total = Math.round(hours * 60)
  const h = Math.floor(total / 60)
  const m = total % 60
  return h === 0 ? `${m} min` : m === 0 ? `${h} h` : `${h} h ${m} min`
}

export function dur(seconds: number): string {
  return hm(seconds / 3600)
}

export function watts(w: number | null | undefined): string {
  if (w == null) return '–'
  return Math.abs(w) >= 1000 ? `${(w / 1000).toFixed(2)} kW` : `${Math.round(w)} W`
}

export function ago(seconds: number): string {
  if (seconds < 90) return 'just now'
  if (seconds < 3600) return `${Math.round(seconds / 60)} min ago`
  return `${hm(seconds / 3600)} ago`
}

export function localDate(ts: number, tz = TZ): string {
  // YYYY-MM-DD in the plant's timezone
  return new Date(ts * 1000).toLocaleDateString('en-CA', { timeZone: tz })
}

/** "1,180 W" — always watts, with thousands separator. */
export function w(v: number | null | undefined): string {
  return v == null ? '–' : `${Math.round(v).toLocaleString('en-US')} W`
}

export function kwh(v: number | null | undefined, digits = 2): string {
  return v == null ? '–' : `${v.toFixed(digits)} kWh`
}

/** Short duration for tight spots: "2 h 06", "45 min". */
export function hmShort(seconds: number): string {
  const total = Math.round(seconds / 60)
  const h = Math.floor(total / 60)
  const m = total % 60
  return h === 0 ? `${m} min` : `${h} h ${String(m).padStart(2, '0')}`
}

/** "Sun 13" from YYYY-MM-DD. */
export function shortDay(date: string): string {
  const d = new Date(`${date}T12:00:00Z`)
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', timeZone: 'UTC' })
}

export function nowLabel(ts: number, tz = TZ): string {
  return `${dayLabel(ts, tz)}, ${clock(ts, tz)}`
}

/** Epoch seconds of local midnight (plant time) for the day containing ``ts``. */
export function startOfDay(ts: number, tz = TZ): number {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date(ts * 1000))
  const get = (t: string) => Number(p.find((x) => x.type === t)?.value ?? 0)
  return Math.floor(ts) - (get('hour') * 3600 + get('minute') * 60 + get('second'))
}
