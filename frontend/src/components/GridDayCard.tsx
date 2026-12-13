import type { DaySummary } from '../api/types'
import { GridTimeline } from '../charts/GridTimeline'
import { clock, dayLabel, dur, watts } from '../lib/format'
import { Legend } from './Legend'

function shiftDate(d: string, days: number): string {
  const dt = new Date(`${d}T12:00:00Z`)
  dt.setUTCDate(dt.getUTCDate() + days)
  return dt.toISOString().slice(0, 10)
}

export function GridDayCard({ date, setDate, day, today }: {
  date: string; setDate: (d: string) => void; day: DaySummary | null; today: string
}) {
  const ivs = day?.intervals.filter((iv) => iv.state !== 'unknown') ?? []
  return (
    <section className="card">
      <div className="row-between">
        <h2>Grid on / off</h2>
        <div className="daynav">
          <button onClick={() => setDate(shiftDate(date, -1))} aria-label="Previous day">‹</button>
          <span>{date === today ? 'Today' : dayLabel(Date.parse(`${date}T12:00:00Z`) / 1000)}</span>
          <button onClick={() => setDate(shiftDate(date, 1))} disabled={date >= today} aria-label="Next day">›</button>
        </div>
      </div>
      {!day ? <p className="muted">Loading…</p> : day.samples === 0 ? <p className="muted">No data for this day.</p> : (
        <>
          <GridTimeline intervals={day.intervals} dayStart={day.intervals[0]?.start ?? 0} />
          <Legend items={[
            { label: 'Grid on', kind: 'wash', color: 'var(--good)' },
            { label: 'Grid off (on battery)', kind: 'wash', color: 'var(--warning)' },
            { label: 'No data', kind: 'wash', color: 'var(--unknown)' },
          ]} />
          <div className="stats">
            <div><span className="muted">Grid on</span><strong>{dur(day.grid_on_s)}</strong></div>
            <div><span className="muted">Grid off</span><strong>{dur(day.off_grid_s)}</strong></div>
            <div><span className="muted">Cuts</span><strong>{day.outages}</strong></div>
            <div><span className="muted">Longest cut</span><strong>{dur(day.longest_outage_s)}</strong></div>
            <div><span className="muted">Used on battery</span><strong>{day.offgrid_energy_kwh} kWh</strong></div>
            <div><span className="muted">Solar</span><strong>{day.pv_kwh ?? '–'} kWh</strong></div>
            <div><span className="muted">Battery range</span><strong>{day.batt_soc_min ?? '–'}–{day.batt_soc_max ?? '–'}%</strong></div>
          </div>
          <table className="table">
            <thead><tr><th>Period</th><th>Grid</th><th>Length</th><th>Battery</th><th>House used</th></tr></thead>
            <tbody>
              {ivs.map((iv) => (
                <tr key={iv.start}>
                  <td>{clock(iv.start)}–{clock(iv.end)}</td>
                  <td><span className={`dot dot-${iv.state}`} aria-hidden />{iv.state === 'grid' ? 'on' : 'off'}</td>
                  <td>{dur(iv.duration_s)}</td>
                  <td>{iv.soc_start != null ? `${iv.soc_start}% → ${iv.soc_end}%` : '–'}</td>
                  <td>{iv.energy_kwh != null ? `${iv.energy_kwh.toFixed(2)} kWh · avg ${watts(iv.avg_load_w)}` : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  )
}
