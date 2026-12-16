import { useState } from 'react'
import { DayBars } from '../charts/DayBars'
import { LoadChart } from '../charts/LoadChart'
import { wattTick } from '../charts/chartUtils'
import { PageHead } from '../components/PageHead'
import { KV, LegendItems, Note, Panel, Segmented, Stat } from '../components/ui'
import { acCurrent, battW, loadStats, supplyOf } from '../lib/derive'
import { clock, dur, kwh, shortDay, w } from '../lib/format'
import { LoadGauge } from '../visuals/LoadGauge'
import type { PageCtx } from './context'

type Range = 'hour' | 'today' | 'week'

const amps = (watts: number | null, volts: number | null) => {
  const a = acCurrent(watts, volts)
  return a == null ? undefined : `${a.toFixed(1)} A`
}

const LEGEND = [
  { label: 'House load', color: 'var(--load)' },
  { label: 'Grid on (house through the inverter)', color: 'var(--on-soft)' },
  { label: 'Motor on, house not measured', color: 'var(--motor-soft)' },
]

export function Load({ live, reading: r, history, day, days, config, dayStart }: PageCtx) {
  const [range, setRange] = useState<Range>('today')
  const rated = config.inverter.rated_w
  const volts = r.ac_out_v ?? 230
  const maxA = rated / volts
  const supply = supplyOf(r)
  // The house runs through the inverter unless the motor is on (it then has its own line).
  const onInverter = supply === 'off' || supply === 'grid'
  const b = battW(r)
  const fmtHigh = (n: number) => (n === 0 ? 'Never' : `${n} reading${n === 1 ? '' : 's'}`)

  const hourStats = loadStats(history.filter((h) => h.ts >= live.now - 3600), rated)
  const todayStats = loadStats(history.filter((h) => h.ts >= dayStart), rated)
  const week = (days ?? []).slice(-7)
  const weekWithCuts = week.filter((d) => d.off_grid_s > 0)
  const weekPeak = week.reduce<typeof week[number] | null>((a, d) => ((d.offgrid_peak_load_w ?? 0) > (a?.offgrid_peak_load_w ?? 0) ? d : a), null)
  const weekOffS = weekWithCuts.reduce((s, d) => s + d.off_grid_s, 0)
  const weekAvg = weekOffS ? weekWithCuts.reduce((s, d) => s + (d.offgrid_avg_load_w ?? 0) * d.off_grid_s, 0) / weekOffS : null

  return (
    <>
      <PageHead title="Load" live={live} />
      <div className="row">
        <Panel className="wide" title="House load" sub={onInverter ? `Live · ${clock(r.ts)}${supply === 'grid' ? ' · grid on' : ''}` : 'Motor on'}>
          <LoadGauge w={onInverter ? r.load_w : null} max={rated} />
          {onInverter ? (
            <p className="note" style={{ textAlign: 'center' }}>
              {w(rated - (r.load_w ?? 0))} to spare before the inverter overloads. Green below 70%, amber below 90%, then red.
              {supply === 'grid' && ' The grid is on: the house runs through the inverter, on solar first.'}
            </p>
          ) : (
            <p className="note" style={{ textAlign: 'center' }}>
              The motor is on, so the house runs on the motor's own line and the inverter isn't powering it.
              The house load isn't measured until the motor stops.
            </p>
          )}
        </Panel>
        <Panel className="narrow" title="Electrical" sub="AC output">
          <KV rows={[
            ['Current to the house', onInverter ? (amps(r.load_w, r.ac_out_v) ?? '–') : '–', `of ${maxA.toFixed(1)} A max`],
            ['Output voltage', r.ac_out_v != null ? `${r.ac_out_v.toFixed(1)} V` : '–'],
            ['Frequency', r.ac_out_hz != null ? `${r.ac_out_hz.toFixed(1)} Hz` : '–'],
            ['Battery side', b != null && r.batt_a != null && r.batt_v != null
              ? `${Math.abs(r.batt_a).toFixed(1)} A @ ${r.batt_v.toFixed(1)} V` : '–',
            b == null ? undefined : b < -20 ? 'discharging' : b > 20 ? 'charging' : 'standby'],
            ['Inverter limit', `${rated.toLocaleString('en-US')} W · ${maxA.toFixed(1)} A`],
          ]} />
          <Note>Battery current is higher than house current because the battery is ~52 V and the house 230 V: same power, about 4.4× the amps.</Note>
        </Panel>
      </div>

      <Panel title="Load history" sub="whenever the house runs through the inverter (not while the motor is on)"
        action={<Segmented label="Time range" value={range} onChange={setRange}
          options={[['hour', 'Last hour'], ['today', 'Today'], ['week', '7 days']]} />}>
        {range === 'hour' && (
          <div className="stack fade-in" key="hour">
            <LoadChart history={history} from={live.now - 3600} to={live.now} ratedW={rated} stepH={0.25} />
            <LegendItems items={LEGEND} />
            <div className="stats">
              <Stat label="Peak" value={w(hourStats.peak)} sub={hourStats.peakTs ? `${clock(hourStats.peakTs)} · ${amps(hourStats.peak, volts)}` : 'no readings off-grid'} />
              <Stat label="Average" value={w(hourStats.avg)} sub={amps(hourStats.avg, volts)} />
              <Stat label="Now" value={onInverter ? w(r.load_w) : 'motor line'} sub={onInverter ? amps(r.load_w, r.ac_out_v) : undefined} />
              <Stat label="Above 80% of limit" value={fmtHigh(hourStats.highCount)} />
            </div>
          </div>
        )}
        {range === 'today' && (
          <div className="stack fade-in" key="today">
            <LoadChart history={history} from={dayStart} to={dayStart + 86400} ratedW={rated} stepH={3} />
            <LegendItems items={LEGEND} />
            <div className="stats">
              <Stat label="Peak" value={w(todayStats.peak)} sub={todayStats.peakTs ? `${clock(todayStats.peakTs)} · ${amps(todayStats.peak, volts)}` : undefined} />
              <Stat label="Average during cuts" value={w(todayStats.avg)} sub={amps(todayStats.avg, volts)} />
              <Stat label="Energy used in cuts" value={kwh(day?.energy.house_kwh ?? todayStats.energyKwh)} sub={day ? `${dur(day.off_grid_s)} of cuts` : undefined} />
              <Stat label="Above 80% of limit" value={fmtHigh(todayStats.highCount)} />
            </div>
          </div>
        )}
        {range === 'week' && (
          <div className="stack fade-in" key="week">
            <DayBars stacked={false} fmt={w} tick={wattTick}
              rows={week.map((d) => ({
                label: shortDay(d.date),
                avg: d.offgrid_avg_load_w, peak: d.offgrid_peak_load_w,
                empty: d.samples === 0 ? 'No data' : d.off_grid_s === 0 ? 'No cut: grid on all day' : undefined,
              }))}
              series={[
                { key: 'avg', label: 'Average during cuts', color: 'var(--load)' },
                { key: 'peak', label: 'Peak', color: 'color-mix(in srgb, var(--load) 35%, transparent)' },
              ]} />
            <LegendItems items={[
              { label: 'Average during cuts', color: 'var(--load)' },
              { label: 'Peak', color: 'color-mix(in srgb, var(--load) 35%, transparent)' },
            ]} />
            <div className="stats">
              <Stat label="Highest peak" value={w(weekPeak?.offgrid_peak_load_w)}
                sub={weekPeak?.offgrid_peak_ts ? `${shortDay(weekPeak.date)} ${clock(weekPeak.offgrid_peak_ts)}` : undefined} />
              <Stat label="Average during cuts" value={w(weekAvg)} sub={amps(weekAvg, volts)} />
              <Stat label="Days with cuts" value={`${weekWithCuts.length} of ${week.length}`} />
              <Stat label="Above 80% of limit" value={fmtHigh(week.reduce((s, d) => s + d.offgrid_high_load_samples, 0))} />
            </div>
          </div>
        )}
        <Note>Current = load ÷ output voltage. Readings are 5-minute snapshots, so short spikes between them are missed.</Note>
      </Panel>
    </>
  )
}
