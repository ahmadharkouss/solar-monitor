import { DayBars } from '../charts/DayBars'
import { FULL_SOC, SolarChart } from '../charts/SolarChart'
import { PageHead } from '../components/PageHead'
import { KV, LegendItems, Panel, Stat } from '../components/ui'
import { IDLE_W } from '../lib/derive'
import { clock, shortDay, watts } from '../lib/format'
import type { PageCtx } from './context'

export function Solar({ live, reading: r, history, day, days, config, dayStart }: PageCtx) {
  const pv = r.pv_w ?? 0
  const lastOut = [...history].reverse().find((h) => (h.pv_w ?? 0) > IDLE_W)
  const heldBack = r.mode === 'grid' && (r.batt_soc ?? 0) >= FULL_SOC
  const status = pv > IDLE_W
    ? (heldBack ? 'Held back: grid on, battery full' : 'Producing')
    : lastOut && live.now - lastOut.ts < 3600 ? 'Little or no sun' : 'Idle, sun is down'
  const arr = config.pv.est_array_w
  const week = (days ?? []).slice(-7)
  // Leftover voltage with no power (dusk, night) is meaningless, so show 0 then.
  const panelV = pv > IDLE_W && r.pv_v != null ? Math.round(r.pv_v) : 0

  return (
    <>
      <PageHead title="Solar" live={live} />
      <div className="row">
        <Panel className="wide" title="Production" sub={clock(r.ts)}>
          <div className="stats">
            <Stat label="Now" value={watts(pv)} sub={status} />
            <Stat label="Today" value={r.pv_day_kwh != null ? `${r.pv_day_kwh.toFixed(2)} kWh` : '–'}
              sub={day?.first_ts ? `counted by the inverter` : undefined} />
            <Stat label="Peak today" value={watts(day?.pv_peak_w)} sub={day?.pv_peak_ts ? `at ${clock(day.pv_peak_ts)}` : undefined} />
            <Stat label="Last output" value={lastOut ? clock(lastOut.ts) : '–'} sub={lastOut ? watts(lastOut.pv_w) : 'none in 24 h'} />
          </div>
        </Panel>
        <Panel className="narrow" title="Why output drops">
          <p className="note">
            With the grid on, the house runs on its own line, not through the inverter. Once the battery is full, the
            panels have nowhere to send power, so the inverter holds them back (shaded on the chart).
          </p>
          <p className="note">
            Running the house through the inverter in SBU or SUB mode would use this energy. That needs an
            electrician and a bypass switch.
          </p>
        </Panel>
      </div>

      <Panel title="Today" sub="solar power">
        <SolarChart history={history} from={dayStart} to={dayStart + 86400} />
        <LegendItems items={[
          { label: 'Solar power', color: 'var(--solar)' },
          { label: 'Grid on and battery full: panels held back', color: 'var(--solar-soft)' },
        ]} />
      </Panel>

      <div className="row">
        <Panel className="wide" title="Last 7 days" sub="kWh per day">
          <DayBars fmt={(v) => `${v.toFixed(2)} kWh`} tick={(v) => `${v}`}
            rows={week.map((d) => ({ label: shortDay(d.date), pv: d.pv_kwh, empty: d.samples === 0 ? 'No data yet' : undefined }))}
            series={[{ key: 'pv', label: 'Solar', color: 'var(--solar)' }]} />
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
