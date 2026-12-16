import { WastedInfo } from '../components/WastedInfo'
import { DayBars } from '../charts/DayBars'
import { FULL_SOC, SolarChart } from '../charts/SolarChart'
import { PageHead } from '../components/PageHead'
import { KV, LegendItems, Panel, Stat } from '../components/ui'
import { IDLE_W, battW } from '../lib/derive'
import { LoadGauge } from '../visuals/LoadGauge'
import { clock, dur, shortDay, watts } from '../lib/format'
import type { PageCtx } from './context'

export function Solar({ live, reading: r, history, day, days, config, dayStart }: PageCtx) {
  const pv = r.pv_w ?? 0
  const lastOut = [...history].reverse().find((h) => (h.pv_w ?? 0) > IDLE_W)
  const heldBack = (r.batt_soc ?? 0) >= FULL_SOC && (battW(r) ?? 0) <= 100
  const status = pv > IDLE_W
    ? (heldBack ? 'Held back: battery full' : 'Producing')
    : lastOut && live.now - lastOut.ts < 3600 ? 'Little or no sun' : 'Idle, sun is down'
  const arr = config.pv.est_array_w
  const gMax = arr ?? config.pv.panel_count * (config.pv.est_panel_w ?? 400) // gauge scale
  const week = (days ?? []).slice(-7)
  // Leftover voltage with no power (dusk, night) is meaningless, so show 0 then.
  const panelV = pv > IDLE_W && r.pv_v != null ? Math.round(r.pv_v) : 0

  return (
    <>
      <PageHead title="Solar" live={live} />
      <div className="row">
        <Panel className="wide" title="Production" sub={clock(r.ts)}>
          <LoadGauge w={pv} max={gMax} tone="var(--solar)" label={`Solar ${Math.round(pv)} W of about ${gMax} W`}
            mark={day?.pv_peak_w ? { w: day.pv_peak_w, label: `Peak today ${watts(day.pv_peak_w)}` } : null} />
          <p className="note" style={{ textAlign: 'center', marginTop: -4 }}>
            {status}. Scale: the panels' rated size ({config.pv.panel_count} × ~{config.pv.est_panel_w} W). The tick on the outer ring is today's peak.
          </p>
          <div className="stats" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))' }}>
            <Stat label="Now" value={watts(pv)} sub={status} />
            <Stat label="Today" value={r.pv_day_kwh != null ? `${r.pv_day_kwh.toFixed(2)} kWh` : '–'}
              sub={day?.first_ts ? `counted by the inverter` : undefined} />
            <Stat label="Peak today" value={watts(day?.pv_peak_w)} sub={day?.pv_peak_ts ? `at ${clock(day.pv_peak_ts)}` : undefined} />
            <Stat label="Last output" value={lastOut ? clock(lastOut.ts) : '–'} sub={lastOut ? watts(lastOut.pv_w) : 'none in 24 h'} />
            <Stat label="Wasted today" value={day ? `≈ ${day.solar_wasted_kwh.toFixed(2)} kWh` : '–'}
              sub={day ? `estimate · held back ${dur(day.solar_held_back_s)}` : undefined} />
          </div>
        </Panel>
        <Panel className="narrow" title="Why output drops">
          <p className="note">
            Once the battery is full, the panels can only make what is used right now: the house load, since the house
            runs through the inverter when the grid is on or off. While the motor runs, the house is on the motor's own
            line, so the panels have almost nothing to feed. The inverter holds the panels back the rest of the time
            (shaded on the chart).
          </p>
          <p className="note">
            To use more of it: run heavy loads (water heater, washing) at midday while the battery is full, and avoid
            running the motor in sunny hours.
          </p>
        </Panel>
      </div>

      <Panel title="Today" sub="solar power">
        <SolarChart history={history} from={dayStart} to={dayStart + 86400} />
        <LegendItems items={[
          { label: 'Solar power', color: 'var(--solar)' },
          { label: 'Battery full: panels held back', color: 'var(--solar-soft)' },
        ]} />
      </Panel>

      <div className="row">
        <Panel className="wide" title="Last 7 days" sub="kWh per day">
          <DayBars fmt={(v) => `${v.toFixed(2)} kWh`} tick={(v) => `${v}`} total="Made"
            rows={week.map((d) => ({ label: shortDay(d.date), pv: d.pv_kwh, wasted: d.solar_wasted_kwh, empty: d.samples === 0 ? 'No data yet' : undefined }))}
            series={[{ key: 'pv', label: 'Made', color: 'var(--solar)' }, { key: 'wasted', label: 'Wasted, not made (estimate)', color: 'var(--solar)', ghost: true }]} />
          <LegendItems items={[{ label: 'Made', color: 'var(--solar)' }, { label: 'Wasted: could have made, not made (estimate)', color: 'var(--solar)', kind: 'dash' }]} />
          <WastedInfo />
        </Panel>
        <Panel className="narrow" title="Panels and inverter">
          <KV rows={[
            ['Panels', `${config.pv.panel_count}`, 'all on PV input 1'],
            ['Array size', arr ? `≈ ${(arr / 1000).toFixed(1)} kWp` : '–', config.pv.est_panel_w ? `estimate: ${config.pv.est_panel_w} W per panel` : undefined],
            ['Panel voltage now', `${panelV} / ${config.pv.typical_v ?? '–'} V`, pv > IDLE_W ? 'now / usual in sun' : 'no output, shown as 0'],
            ['Inverter solar input', config.inverter.mppt_v_max ? `up to ${config.inverter.mppt_v_max} V` : '–', 'MPPT range'],
            ['Inverter output limit', `${config.inverter.rated_w.toLocaleString('en-US')} W`],
          ]} />
        </Panel>
      </div>
    </>
  )
}
