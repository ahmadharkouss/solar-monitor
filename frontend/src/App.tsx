import { useState } from 'react'
import { GridDayCard } from './components/GridDayCard'
import { Hero } from './components/Hero'
import { HistoryCharts } from './components/HistoryCharts'
import { RuntimeTable } from './components/RuntimeTable'
import { StatTiles } from './components/StatTiles'
import { useDaySummary } from './hooks/useDaySummary'
import { useLiveData } from './hooks/useLiveData'
import { ago, clock } from './lib/format'

export default function App() {
  const { live, history, today, error, historyFrom } = useLiveData()
  const [date, setDate] = useState(today)
  const { day, error: dayError } = useDaySummary(date, live?.reading?.ts)

  // Follow midnight: if the user was looking at "today", keep showing today.
  // (adjusting state during render, as React recommends, instead of an effect)
  const [prevToday, setPrevToday] = useState(today)
  if (today !== prevToday) {
    setPrevToday(today)
    if (date === prevToday) setDate(today)
  }

  const shownError = error ?? dayError
  return (
    <main className="viz-root">
      <header className="row-between">
        <h1>Solar monitor</h1>
        {live?.reading && (
          <span className={live.stale ? 'status status-serious' : 'muted'}>
            Data from {clock(live.reading.ts)} ({ago(live.age_s)}){live.stale && ', cloud data is late'}
          </span>
        )}
      </header>
      {shownError && <div className="card status status-critical">{shownError}</div>}
      {!live ? <p className="muted">Loading…</p> : !live.reading ? (
        <div className="card">
          No readings yet. Start the backend (<code>make serve</code>) and wait for the first poll.
        </div>
      ) : (
        <>
          <Hero live={live} />
          <StatTiles live={live} day={date === today ? day : null} />
          <RuntimeTable live={live} />
          <HistoryCharts live={live} history={history} from={historyFrom} />
          <GridDayCard date={date} setDate={setDate} day={day} today={today} />
          <footer className="muted small">
            Estimates use {live.battery.capacity_kwh} kWh capacity, the inverter's {live.battery.cutoff_soc}% low-battery
            cut-off{live.battery.cutoff_soc_confirmed ? '' : ' (assumed: confirm it in SmartESS)'} and{' '}
            {Math.round(live.battery.inverter_efficiency * 100)}% inverter efficiency (backend/config.yaml).
            Times in {live.timezone}.
          </footer>
        </>
      )}
    </main>
  )
}
