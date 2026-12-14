import { useState } from 'react'
import { DayBars } from '../charts/DayBars'
import { GridDayBar } from '../components/GridDayBar'
import { ChevronLeft, ChevronRight } from '../components/Icons'
import { PageHead } from '../components/PageHead'
import { KV, Panel, Stat } from '../components/ui'
import { useDaySummary } from '../hooks/useDaySummary'
import { clock, dayLabel, dur, hmShort, kwh, shortDay } from '../lib/format'
import type { PageCtx } from './context'

function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

export function Grid({ live, reading: r, today, day, days, dayStart }: PageCtx) {
  const [date, setDate] = useState(today)
  const isToday = date === today
  const { day: picked } = useDaySummary(date, isToday ? r.ts : 'past')
  const shown = isToday ? day : picked
  const offGrid = r.mode === 'off_grid'
  const outages = (shown?.intervals ?? []).filter((iv) => iv.state === 'off_grid').reverse()
  const firstDay = days?.find((d) => d.samples > 0)?.date
  const week = (days ?? []).slice(-7)

  return (
    <>
      <PageHead title="Grid" live={live} />
      <div className="row">
        <Panel className="narrow" title="Grid status" sub={clock(r.ts)}>
          <KV rows={[
            [offGrid ? 'Off since' : 'On since', live.grid.since ? clock(live.grid.since) : '–', live.grid.since ? dur(live.now - live.grid.since) : undefined],
            ['Grid voltage', r.grid_v != null ? `${r.grid_v.toFixed(1)} V` : '–'],
            ['House supplied by', offGrid ? 'Battery and solar, via inverter' : 'Grid line (bypasses inverter)'],
            ['Inverter mode', r.inverter_mode ?? '–'],
          ]} />
        </Panel>
        <Panel className="wide" title="Today" sub={dayLabel(live.now)}>
          {day && (
            <>
              <div className="stats">
                <Stat label="Grid on" value={dur(day.grid_on_s)} />
                <Stat label="Grid off" value={dur(day.off_grid_s)} />
                <Stat label="Cuts" value={day.outages} sub={day.outages ? `longest ${dur(day.longest_outage_s)}` : undefined} />
                <Stat label="House used in cuts" value={kwh(day.energy.house_kwh)} />
              </div>
              <GridDayBar intervals={day.intervals} dayStart={dayStart} now={live.now} />
            </>
          )}
        </Panel>
      </div>

      <Panel title="Outage log" action={
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button className="btn" type="button" aria-label="Previous day" disabled={!!firstDay && date <= firstDay}
            onClick={() => setDate(shiftDate(date, -1))}><ChevronLeft /></button>
          <span className="mono" style={{ minWidth: 110, textAlign: 'center', fontWeight: 600 }}>{isToday ? 'Today' : shortDay(date)}</span>
          <button className="btn" type="button" aria-label="Next day" disabled={isToday}
            onClick={() => setDate(shiftDate(date, 1))}><ChevronRight /></button>
        </div>
      }>
        {!shown ? <p className="note">Loading…</p> : outages.length === 0 ? (
          <p className="note">{shown.samples === 0 ? 'No readings for this day.' : 'No power cuts this day.'}</p>
        ) : (
          <div className="table-wrap">
            <table className="t">
              <thead><tr><th>Cut</th><th>Duration</th><th>Battery</th><th className="r">House used</th><th className="r">Avg load</th><th>Status</th></tr></thead>
              <tbody>
                {outages.map((o) => {
                  const ongoing = isToday && live.now - o.end < 1200 && offGrid
                  return (
                    <tr key={o.start}>
                      <td>{clock(o.start)} – {ongoing ? 'now' : clock(o.end)}</td>
                      <td>{dur(o.duration_s)}</td>
                      <td>{o.soc_start ?? '–'}% → {o.soc_end ?? '–'}%</td>
                      <td className="r">{kwh(o.energy_kwh)}</td>
                      <td className="r">{o.avg_load_w != null ? `${o.avg_load_w} W` : '–'}</td>
                      <td><span className={`pill ${ongoing ? 'off' : 'on'}`}>{ongoing ? 'Ongoing' : 'Restored'}</span></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        {shown && !isToday && <GridDayBar intervals={shown.intervals} dayStart={shown.intervals[0]?.start ?? dayStart} now={isToday ? live.now : undefined} />}
      </Panel>

      <Panel title="Hours without grid" sub="last 7 days">
        <DayBars fmt={(h) => hmShort(h * 3600)} tick={(h) => `${h} h`}
          rows={week.map((d) => ({
            label: shortDay(d.date), off: d.off_grid_s / 3600,
            empty: d.samples === 0 ? 'No data yet' : d.off_grid_s === 0 ? 'No cuts' : undefined,
          }))}
          series={[{ key: 'off', label: 'Grid off', color: 'var(--off)' }]} />
      </Panel>
    </>
  )
}
