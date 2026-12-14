import type { DayLite, DaySummary, Live, Reading, SystemConfig } from '../api/types'

/** Everything a page needs, loaded once in App. */
export interface PageCtx {
  live: Live
  reading: Reading
  history: Reading[] // last 24 h
  today: string      // YYYY-MM-DD, plant time
  day: DaySummary | null
  days: DayLite[] | null // last 14 days, oldest first
  config: SystemConfig
  dayStart: number
}
