import type { Live, Runtime } from '../api/types'
import { clock, dur, hm, untilLabel, watts } from '../lib/format'

/** Short "X h at 414 W" phrase for the secondary line. */
function alt(name: string, r: Runtime | null): string | null {
  return r ? `${name} (${watts(r.load_w)}): ${hm(r.hours)}` : null
}

export function Hero({ live }: { live: Live }) {
  const r = live.reading!
  const rt = live.runtime
  const offGrid = r.mode === 'off_grid'
  const proj = rt.projection

  let label: string, value: string, sub: string
  let secondary: (string | null)[] = []

  if (offGrid) {
    // The last hour's average is steadier than the instantaneous load, which
    // jumps whenever an appliance switches; fall back to it only without an hour of data.
    const main = rt.at_recent_load ?? rt.at_current_load
    if (main) {
      const basis = rt.at_recent_load ? 'the house keeps using its last-hour average of' : 'the house keeps using'
      label = 'Battery lasts about'
      value = hm(main.hours)
      sub = `until ${untilLabel(main.until, live.now)} if ${basis} ${watts(main.load_w)}`
      secondary = [
        rt.at_recent_load ? alt('At the current load', rt.at_current_load) : null,
        alt('At your usual load', rt.at_typical_load),
      ]
    } else {
      label = 'Battery lasts'
      value = 'many hours'
      sub = 'house load is very low right now'
    }
  } else if (proj?.beyond_max) {
    label = 'If the grid cuts now, battery lasts'
    value = `over ${proj.max_h} h`
    sub = 'with your usual load and solar for each hour'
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
  const extra = secondary.filter(Boolean)
  return (
    <section className="card hero">
      <div className={`status status-${offGrid ? 'warning' : 'good'}`}>
        <strong>{offGrid ? 'Grid off, house on battery' : 'Grid on, battery on standby'}</strong>
        {since != null && <span className="muted">since {clock(since)} ({dur(live.now - since)})</span>}
      </div>
      <div className="hero-label">{label}</div>
      <div className="hero-value">{value}</div>
      <div className="hero-sub">{sub}</div>
      {extra.length > 0 && <div className="hero-alt muted">{extra.join(' · ')}</div>}
    </section>
  )
}
