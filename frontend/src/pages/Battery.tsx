import { BatteryChart } from '../charts/BatteryChart'
import { PageHead } from '../components/PageHead'
import { KV, LegendItems, Panel, Stat } from '../components/ui'
import type { Runtime } from '../api/types'
import { battState, battW, projectionNotes } from '../lib/derive'
import { clock, hm, untilLabel, w, watts } from '../lib/format'
import { BatteryGraphic } from '../visuals/BatteryGraphic'
import type { PageCtx } from './context'

function RuntimeCard({ title, r, note, hint, extra, now, highlight }: {
  title: string; r: Runtime | null | undefined; note?: string; hint: string; extra?: (string | null)[]
  now: number; highlight?: boolean
}) {
  return (
    <div className="stat" style={highlight ? { background: 'var(--batt-soft)', outline: '1px solid var(--batt)' } : undefined}>
      <span className="lbl">{title}{highlight && ' · shown on Overview'}</span>
      <span className="v">{r ? hm(r.hours) : '–'}</span>
      <span className="s">{r ? `at ${w(r.load_w)} · until ${untilLabel(r.until, now)}` : note}</span>
      <span className="s" style={{ marginTop: 4 }}>{hint}</span>
      {extra?.filter(Boolean).map((x) => <span key={x} className="s" style={{ marginTop: 4 }}>{x}</span>)}
    </div>
  )
}

export function Battery({ live, reading: r, history, config, dayStart }: PageCtx) {
  const bt = live.battery
  const b = battW(r) ?? 0
  const st = battState(r)
  const rt = live.runtime
  const offGrid = r.mode === 'off_grid'
  const proj = rt.projection
  const pn = projectionNotes(proj, live.now)
  const chem = [config.battery.chemistry, config.battery.model].filter(Boolean).join(' · ')

  return (
    <>
      <PageHead title="Battery" live={live} />
      <div className="row">
        <Panel className="wide" title="State of charge" sub={`${chem} · ${bt.capacity_kwh} kWh`}>
          <div style={{ display: 'flex', gap: 24, alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ flex: '0 0 160px' }}><BatteryGraphic soc={bt.soc} cutoff={bt.cutoff_soc} state={st} /></div>
            <div className="stats" style={{ flex: '1 1 260px' }}>
              <Stat label="Charge" value={`${bt.soc ?? '–'}%`}
                sub={st === 'charging' ? `charging ${watts(b)}` : st === 'discharging' ? `discharging ${watts(-b)}` : 'standby'} />
              <Stat label="Stored" value={`${bt.stored_kwh?.toFixed(2) ?? '–'} kWh`} sub={`of ${bt.capacity_kwh} kWh`} />
              <Stat label="Usable" value={`${bt.usable_kwh?.toFixed(2) ?? '–'} kWh`} sub={`above the ${bt.cutoff_soc}% cut-off`} />
            </div>
          </div>
          <LegendItems items={[{ label: `Dashed red line: inverter cut-off ${bt.cutoff_soc}%${bt.cutoff_soc_confirmed ? '' : ' (assumed)'}`, kind: 'dash', color: 'var(--crit)' }]} />
        </Panel>
        <Panel className="narrow" title="Pack telemetry" sub={clock(r.ts)}>
          <KV rows={[
            ['Voltage', r.batt_v != null ? `${r.batt_v.toFixed(1)} V` : '–'],
            ['Current', r.batt_a != null ? `${r.batt_a > 0 ? '+' : ''}${r.batt_a.toFixed(1)} A` : '–', '+ charging, − discharging'],
            ['Power', `${b > 0 ? '+' : ''}${Math.round(b).toLocaleString('en-US')} W`],
            ['Inverter efficiency', `${Math.round(bt.inverter_efficiency * 100)}%`, 'used in estimates'],
            ['Cut-off', `${bt.cutoff_soc}%`, bt.cutoff_soc_confirmed ? 'confirmed' : 'assumed, check SmartESS'],
            ['Inverter mode', r.inverter_mode ?? '–'],
          ]} />
        </Panel>
      </div>

      <Panel title="How long it lasts" sub="the same battery at different loads">
        <div className="stats">
          <RuntimeCard title="Load right now" r={offGrid ? rt.at_current_load : null} now={live.now}
            note="grid or motor on: the battery isn't running the house" hint="One 5-minute reading: jumps when appliances switch." />
          <RuntimeCard title="Last hour" r={rt.at_recent_load} now={live.now} highlight={offGrid}
            note="no off-grid readings in the last hour" hint="Average of the last hour's off-grid readings." />
          <RuntimeCard title="Usual" r={rt.at_typical_load} now={live.now}
            note="needs outage history" hint="Average off-grid load over 7 days." />
          <RuntimeCard title="Your usual day" now={live.now} highlight={!offGrid}
            r={proj?.hours != null && proj.until != null ? { hours: proj.hours, until: proj.until, load_w: proj.avg_load_w } : null}
            note={proj?.beyond_max ? `more than ${proj.max_h ?? 72} h` : 'needs outage history'}
            hint="Follows your usual use at each hour (more in the evening, less at night) and the usual sun."
            extra={[pn.sun, pn.basis]} />
        </div>
        <p className="note">
          Formula: ({bt.soc}% − {bt.cutoff_soc}%) × {bt.capacity_kwh} kWh = {bt.usable_kwh?.toFixed(2)} kWh usable,
          divided by (load ÷ {bt.inverter_efficiency}) for the inverter's losses.
        </p>
      </Panel>

      <Panel title="Battery over time" sub="today, with the projection for your usual day">
        <BatteryChart history={history.filter((h) => h.ts >= dayStart)} projection={proj} now={live.now} from={dayStart} cutoffSoc={bt.cutoff_soc} warnSoc={bt.warn_soc} />
        <LegendItems items={[
          { label: 'Measured', color: 'var(--batt)', kind: 'line' },
          { label: 'Projection', color: 'var(--batt)', kind: 'dash' },
          { label: 'Grid off', color: 'var(--off-soft)' },
          { label: 'Solar producing (strip at the bottom)', color: 'var(--solar)' },
        ]} />
      </Panel>
    </>
  )
}
