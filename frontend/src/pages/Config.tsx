import { PageHead } from '../components/PageHead'
import { KV, Note, Panel } from '../components/ui'
import { ago, clock } from '../lib/format'
import type { PageCtx } from './context'

export function Config({ live, reading: r, config: c }: PageCtx) {
  const yes = c.battery.cutoff_soc_confirmed
  return (
    <>
      <PageHead title="Config" />
      <Note>Read-only. Change these in backend/config.yaml and restart the backend. The app never changes inverter settings.</Note>
      <div className="row">
        <Panel className="third" title="Inverter">
          <KV rows={[
            ['Model', c.inverter.model || '–'],
            ['Continuous rating', `${c.inverter.rated_w.toLocaleString('en-US')} W`],
            ['Max output current', r.ac_out_v ? `${(c.inverter.rated_w / r.ac_out_v).toFixed(1)} A` : '–', 'rating ÷ output voltage'],
            ['Solar input (MPPT)', c.inverter.mppt_v_max ? `up to ${c.inverter.mppt_v_max} V` : '–'],
            ['Efficiency in estimates', `${Math.round(c.inverter.efficiency * 100)}%`],
            ['With the grid on', 'House bypasses the inverter'],
          ]} />
        </Panel>
        <Panel className="third" title="Battery">
          <KV rows={[
            ['Model', c.battery.model || '–', c.battery.count > 1 ? `× ${c.battery.count}` : undefined],
            ['Chemistry', c.battery.chemistry || '–'],
            ['Capacity', `${c.battery.capacity_kwh} kWh`, `${c.battery.capacity_ah} Ah at ${c.battery.nominal_v} V`],
            ['Low-battery cut-off', `${c.battery.cutoff_soc}%`, yes ? 'confirmed' : 'assumed: check SmartESS'],
          ]} />
        </Panel>
        <Panel className="third" title="Solar">
          <KV rows={[
            ['Panels', `${c.pv.panel_count}`],
            ['Array size', c.pv.est_array_w ? `≈ ${(c.pv.est_array_w / 1000).toFixed(1)} kWp` : '–', c.pv.est_panel_w ? `estimate, ${c.pv.est_panel_w} W per panel` : undefined],
          ]} />
        </Panel>
        <Panel className="third" title="Dashboard">
          <KV rows={[
            ['Time zone', c.timezone],
            ['Cloud polling', `every ${Math.round(c.poll_interval_s / 60)} min`],
            ['Page refresh', 'every 60 s'],
            ['Last reading', clock(r.ts), ago(live.age_s)],
            ['Grid counted as on above', `${c.grid_on_min_v} V`],
          ]} />
        </Panel>
      </div>
    </>
  )
}
