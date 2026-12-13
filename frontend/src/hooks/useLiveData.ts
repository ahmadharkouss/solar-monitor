import { useCallback, useEffect, useState } from 'react'
import { api } from '../api/client'
import type { Live, Reading } from '../api/types'
import { localDate } from '../lib/format'

const REFRESH_MS = 60_000
const HISTORY_S = 86_400

/** Live status + last 24 h of readings, refreshed every minute. */
export function useLiveData() {
  const [live, setLive] = useState<Live | null>(null)
  const [history, setHistory] = useState<Reading[]>([])
  const [today, setToday] = useState<string>(() => localDate(Date.now() / 1000))
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    try {
      const l = await api.live()
      setLive(l)
      setHistory(await api.history(l.now - HISTORY_S, l.now + 1))
      const t = localDate(l.now, l.timezone)
      setToday((prev) => (prev === t ? prev : t))
      setError(null)
    } catch (e) {
      setError(String(e))
    }
  }, [])

  useEffect(() => {
    refresh()
    const id = setInterval(refresh, REFRESH_MS)
    return () => clearInterval(id)
  }, [refresh])

  return { live, history, today, error, historyFrom: live ? live.now - HISTORY_S : 0 }
}
