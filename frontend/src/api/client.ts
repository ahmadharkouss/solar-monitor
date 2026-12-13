import type { DaySummary, Live, Reading } from './types'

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
}
