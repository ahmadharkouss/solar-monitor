import type { ReactNode } from 'react'
import { BatteryIcon, BoltIcon, ChartIcon, HomeIcon, SlidersIcon, SunIcon, TowerIcon } from './components/Icons'
import { useConfig } from './hooks/useConfig'
import { useDays } from './hooks/useDays'
import { useDaySummary } from './hooks/useDaySummary'
import { type Tab, useHashRoute } from './hooks/useHashRoute'
import { useLiveData } from './hooks/useLiveData'
import { ago, clock, nowLabel, startOfDay } from './lib/format'
import { Battery } from './pages/Battery'
import { Config } from './pages/Config'
import type { PageCtx } from './pages/context'
import { Energy } from './pages/Energy'
import { Grid } from './pages/Grid'
import { Load } from './pages/Load'
import { Overview } from './pages/Overview'
import { Solar } from './pages/Solar'

const NAV: [Tab, string, ReactNode][] = [
  ['overview', 'Overview', <HomeIcon key="i" />],
  ['load', 'Load', <BoltIcon key="i" />],
  ['battery', 'Battery', <BatteryIcon key="i" />],
  ['solar', 'Solar', <SunIcon key="i" />],
  ['grid', 'Grid', <TowerIcon key="i" />],
  ['energy', 'Energy', <ChartIcon key="i" />],
  ['config', 'Config', <SlidersIcon key="i" />],
]

const PAGES: Record<Tab, (ctx: PageCtx) => ReactNode> = {
  overview: Overview, load: Load, battery: Battery, solar: Solar, grid: Grid, energy: Energy, config: Config,
}

export default function App() {
  const tab = useHashRoute()
  const { live, history, today, error } = useLiveData()
  const readingTs = live?.reading?.ts
  const { day, error: dayError } = useDaySummary(today, readingTs)
  const { days } = useDays(14, readingTs)
  const config = useConfig()
  const shownError = error ?? dayError
  const Page = PAGES[tab]

  return (
    <>
      <header className="app-header">
        <div className="inner">
          <div className="topline">
            <span className="brand"><SunIcon /> Solar monitor</span>
            {live?.reading && (
              <span className={`clock mono${live.stale ? ' late' : ''}`}>
                {nowLabel(live.now)} · reading {clock(live.reading.ts)} ({ago(live.age_s)}){live.stale && ', cloud data is late'}
              </span>
            )}
          </div>
          <nav aria-label="Sections">
            <ul className="tabs">
              {NAV.map(([id, label, icon]) => (
                <li key={id}>
                  <a className="tablink" href={`#/${id}`} aria-current={tab === id ? 'page' : undefined}>{icon}<span>{label}</span></a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </header>
      <main className="page">
        {shownError && <div className="banner crit" role="alert">Can't reach the backend: {shownError}</div>}
        {!live || !config ? <p className="note">Loading…</p> : !live.reading ? (
          <div className="banner warn">No readings yet. Start the backend (<code>make serve</code>) and wait for the first poll.</div>
        ) : (
          <Page live={live} reading={live.reading} history={history} today={today} day={day} days={days}
            config={config} dayStart={startOfDay(live.now, live.timezone)} />
        )}
      </main>
    </>
  )
}
