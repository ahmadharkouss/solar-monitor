import { useEffect, useState } from 'react'
import { api } from '../api/client'
import type { DaySummary } from '../api/types'

/** Day summary for ``date``; re-fetched whenever ``refreshKey`` changes (new reading). */
export function useDaySummary(date: string, refreshKey: unknown) {
  const [day, setDay] = useState<DaySummary | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    api.day(date)
      .then((d) => { if (!cancelled) { setDay(d); setError(null) } })
      .catch((e) => { if (!cancelled) setError(String(e)) })
    return () => { cancelled = true }
  }, [date, refreshKey])

  // Hide a stale summary from another date while the new one loads.
  return { day: day?.date === date ? day : null, error }
}
