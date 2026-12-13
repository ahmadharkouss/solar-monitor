import type { Live } from '../api/types'
import { clock, dur, hm, untilLabel, watts } from '../lib/format'

export function Hero({ live }: { live: Live }) {
  const r = live.reading!
  const rt = live.runtime
  const offGrid = r.mode === 'off_grid'
  const proj = rt.projection

  let label: string, value: string, sub: string
  if (offGrid && rt.at_current_load) {
    label = 'Battery lasts about'
    value = hm(rt.at_current_load.hours)
    sub = `until ${untilLabel(rt.at_current_load.until, live.now)} if the house keeps using ${watts(rt.at_current_load.load_w)}`
  } else if (offGrid) {
    label = 'Battery lasts'
    value = 'many hours'
    sub = 'house load is very low right now'
  } else if (proj?.beyond_max) {
    label = 'If the grid cuts now, battery lasts'
    value = `over ${proj.max_h} h`
    sub = `with your usual load and solar for each hour`
  } else if (proj?.hours != null && proj.until != null) {
    label = 'If the grid cuts now, battery lasts about'
    value = hm(proj.hours)
    sub = `until ${untilLabel(proj.until, live.now)} with your usual load (avg ${watts(proj.avg_load_w)})`
  } else {
    label = 'If the grid cuts now'
    value = '–'
    sub = 'Not enough off-grid history yet to know your usual load'
  }

  const since = live.grid.since
  return (
    <section className="card hero">
      <div className={`status status-${offGrid ? 'warning' : 'good'}`}>
        <strong>{offGrid ? 'Grid off, house on battery' : 'Grid on, battery on standby'}</strong>
        {since != null && <span className="muted">since {clock(since)} ({dur(live.now - since)})</span>}
      </div>
      <div className="hero-label">{label}</div>
      <div className="hero-value">{value}</div>
      <div className="hero-sub">{sub}</div>
    </section>
  )
}
