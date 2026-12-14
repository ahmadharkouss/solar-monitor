import { api } from '../api/client'
import { useFetch } from './useFetch'

/** The last ``count`` days (oldest first), re-fetched when ``refreshKey`` changes. */
export function useDays(count: number, refreshKey: unknown) {
  const { data, error } = useFetch(() => api.days(count), `${count}|${refreshKey}`)
  return { days: data, error }
}
