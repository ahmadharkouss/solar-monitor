import { api } from '../api/client'
import { useFetch } from './useFetch'

/** Day summary for ``date``; re-fetched whenever ``refreshKey`` changes (new reading). */
export function useDaySummary(date: string, refreshKey: unknown) {
  const { data, error } = useFetch(() => api.day(date), `${date}|${refreshKey}`)
  // Hide a summary from another date while the new one loads.
  return { day: data?.date === date ? data : null, error }
}
