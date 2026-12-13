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
