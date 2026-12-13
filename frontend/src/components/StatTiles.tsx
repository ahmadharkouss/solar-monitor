import type { DaySummary, Live } from '../api/types'
import { dur, watts } from '../lib/format'

export function StatTiles({ live, day }: { live: Live; day: DaySummary | null }) {
  const r = live.reading!
  const b = live.battery
  const bw = r.batt_w ?? 0
  return (
    <section className="tiles">
      <div className="card tile">
        <div className="tile-label">Battery</div>
        <div className="tile-value">{b.soc ?? '–'}%</div>
        <div className="meter" aria-hidden><div style={{ width: `${b.soc ?? 0}%` }} /></div>
        <div className="tile-sub">
          {b.stored_kwh}/{b.capacity_kwh} kWh · {bw > 20 ? `+${watts(bw)} in` : bw < -20 ? `${watts(-bw)} out` : 'idle'}
        </div>
      </div>
      <div className="card tile">
        <div className="tile-label">House load</div>
        <div className="tile-value">{live.load.is_house_load ? watts(r.load_w) : '–'}</div>
        <div className="tile-sub">
          {live.load.is_house_load ? `${r.ac_out_v ?? '–'} V · ${r.ac_out_hz ?? '–'} Hz` : 'not measured while grid is on'}
          {live.load.typical_w != null && <> · usual {watts(live.load.typical_w)}</>}
        </div>
      </div>
      <div className="card tile">
        <div className="tile-label">Solar</div>
        <div className="tile-value">{watts(r.pv_w)}</div>
        <div className="tile-sub">{r.pv_v ?? '–'} V · today {r.pv_day_kwh ?? '–'} kWh</div>
      </div>
      <div className="card tile">
        <div className="tile-label">Grid today</div>
        <div className="tile-value">{day ? `${dur(day.off_grid_s)} off` : '–'}</div>
        <div className="tile-sub">
          {day ? `${dur(day.grid_on_s)} on · ${day.outages} cut${day.outages === 1 ? '' : 's'}` : ''}
        </div>
      </div>
    </section>
  )
}
