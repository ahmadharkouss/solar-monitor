import type { DayLite, DaySummary, Live, Reading, SystemConfig } from './types'

async function get<T>(path: string): Promise<T> {
  const r = await fetch(path)
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`)
  return r.json() as Promise<T>
}

export const api = {
  live: () => get<Live>('/api/live'),
  history: (from: number, to: number) =>
    get<{ readings: Reading[] }>(`/api/history?from=${from}&to=${to}`).then((d) => d.readings),
  day: (date: string) => get<DaySummary>(`/api/summary/day?date=${date}`),
  days: (count: number, end?: string) =>
    get<{ days: DayLite[] }>(`/api/summary/days?days=${count}${end ? `&end=${end}` : ''}`).then((d) => d.days),
  config: () => get<SystemConfig>('/api/config'),
}
