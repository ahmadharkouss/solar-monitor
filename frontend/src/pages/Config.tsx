import { PageHead } from '../components/PageHead'
import { KV, Note, Panel } from '../components/ui'
import { ago, clock, dayLabel } from '../lib/format'
import type { PageCtx } from './context'

// The inverter calls the grid "Utility"; here the grid or the generator (motor).
const SOURCE = 'Grid/Motor'

function plain(v: string | undefined): string {
  if (!v) return '–'
  return v.replace(/Utility/g, SOURCE).replace(/\bBat\b/g, 'Battery')
}

const amps = (v: string | undefined) => (v ? parseFloat(v) : NaN)

type Src = { name: string; color: string; soft: string }
const SRC: Record<string, Src> = {
  Utility: { name: SOURCE, color: 'var(--on)', soft: 'var(--on-soft)' },
  Solar: { name: 'Solar', color: 'var(--solar)', soft: 'var(--solar-soft)' },
  Bat: { name: 'Battery', color: 'var(--batt)', soft: 'var(--batt-soft)' },
}
const src = (k: string): Src => SRC[k] ?? { name: k, color: 'var(--muted)', soft: 'var(--panel-2)' }
const isOn = (s: Src) => (s.name === SOURCE ? 'on' : s.name === 'Solar' ? 'enough sun' : 'charged')

function Chip({ s, rank }: { s: Src; rank?: number }) {
  return (
    <span className="prio-chip" style={{ background: s.soft, borderColor: s.color }}>
      {rank != null && <span className="prio-rank" style={{ background: s.color }}>{rank}</span>}
      {s.name}
    </span>
  )
}

function Step({ s, rank, text }: { s: Src; rank?: number; text: string }) {
  return (
    <li className="prio-step">
      <Chip s={s} rank={rank} />
      <span className="prio-text">{text}</span>
    </li>
  )
}

/** Output priority, e.g. "Utility Solar Bat": who powers the inverter's output, in order. */
function OutputCard({ raw }: { raw: string }) {
  const order = raw.split(/\s+/).map(src)
  const text = (i: number) =>
    i === 0 ? `First choice: used whenever it is ${isOn(order[0])}.`
      : i === 1 ? `When ${order[0].name} is not ${isOn(order[0])}.`
        : `Last: when ${order.slice(0, i).map((o) => o.name).join(' and ')} can't cover it.`
  return (
    <div className="prio-card">
      <div className="prio-head"><span className="prio-title">Powers the house</span><span className="prio-what">output priority</span></div>
      <ol className="prio-steps">{order.map((s, i) => <Step key={s.name} s={s} rank={i + 1} text={text(i)} />)}</ol>
      <div className="prio-raw">Inverter setting: “{raw}”</div>
    </div>
  )
}

/** Charger priority, e.g. "Solar + Utility": where the battery's charge comes from. */
function ChargeCard({ raw, gridMax }: { raw: string; gridMax?: string }) {
  const solar = src('Solar'), grid = src('Utility')
  const cap = gridMax ? `, up to ${gridMax}` : ''
  const steps: [Src, string][] | null =
    /\+/.test(raw) ? [[solar, 'As much as the panels make.'], [grid, `Tops up the rest${cap}.`]]
      : /only/i.test(raw) ? [[solar, `Only source: ${grid.name} never charges the battery.`]]
        : /^solar/i.test(raw) ? [[solar, 'First choice.'], [grid, `Only when there is no solar${cap}.`]]
          : /^utility/i.test(raw) ? [[grid, `First choice${cap}.`], [solar, `Only when ${grid.name} is off.`]]
            : null
  const both = /\+/.test(raw)
  return (
    <div className="prio-card">
      <div className="prio-head"><span className="prio-title">Charges the battery</span><span className="prio-what">charging (input) priority</span></div>
      {steps ? (
        <ol className="prio-steps">
          {both && <li className="prio-together">both at the same time</li>}
          {steps.map(([s, t], i) => <Step key={s.name} s={s} rank={both ? undefined : i + 1} text={t} />)}
        </ol>
      ) : <div className="prio-text">{plain(raw)}</div>}
      <div className="prio-raw">Inverter setting: “{raw}”</div>
    </div>
  )
}

export function Config({ live, reading: r, config: c }: PageCtx) {
  const yes = c.battery.cutoff_soc_confirmed
  const inv = c.inverter_settings?.values ?? {}
  const obs = c.observed
  const mc = obs?.max_charge
  const kwShort = (a: number) => (Number.isFinite(a) ? `${a} A (≈ ${(a * c.battery.nominal_v / 1000).toFixed(1)} kW)` : undefined)
  const kw = (a: number) => (Number.isFinite(a) ? `≈ ${(a * c.battery.nominal_v / 1000).toFixed(1)} kW at ${c.battery.nominal_v} V` : undefined)
  return (
    <>
      <PageHead title="Config" />
      <Note>Read-only. Change these in backend/config.yaml and restart the backend. The app never changes inverter settings.</Note>
      {c.inverter_settings && (inv['Output Source Priority'] || inv['Charger Source Priority']) && (
        <Panel title="Where the power comes from" sub={`inverter settings, as reported ${clock(c.inverter_settings.ts)}`}>
          <div className="prio-grid">
            {inv['Output Source Priority'] && <OutputCard raw={inv['Output Source Priority']} />}
            {inv['Charger Source Priority'] && <ChargeCard raw={inv['Charger Source Priority']} gridMax={kwShort(amps(inv['Max AC Charging Current']))} />}
          </div>
          <p className="note">
            {SOURCE} means the grid or the generator; the inverter calls it “Utility”.
            In your readings, while {SOURCE} is on and the sun is up, solar still covers most of what runs through the inverter.
          </p>
        </Panel>
      )}
      <div className="row">
        <Panel className="third" title="Inverter">
          <KV rows={[
            ['Model', c.inverter.model || '–'],
            ['Continuous rating', `${c.inverter.rated_w.toLocaleString('en-US')} W`],
            ['Max output current', r.ac_out_v ? `${(c.inverter.rated_w / r.ac_out_v).toFixed(1)} A` : '–', 'rating ÷ output voltage'],
            ['Solar input (MPPT)', c.inverter.mppt_v_max ? `up to ${c.inverter.mppt_v_max} V` : '–'],
            ['Efficiency in estimates', `${Math.round(c.inverter.efficiency * 100)}%`],
            [`${SOURCE} on`, obs?.grid_on_load_w != null ? `≈ ${obs.grid_on_load_w} W through the inverter` : '–',
              obs?.grid_on_loaded_share != null ? `average over ${obs.days} days; something was running in ${Math.round(obs.grid_on_loaded_share * 100)}% of readings` : undefined],
          ]} />
        </Panel>
        <Panel className="third" title="Inverter settings" sub={c.inverter_settings ? `as reported ${clock(c.inverter_settings.ts)}` : undefined}>
          {c.inverter_settings ? <KV rows={[
            [`Max ${SOURCE} charging`, plain(inv['Max AC Charging Current']), kw(amps(inv['Max AC Charging Current']))],
            ['Fastest charge seen', mc ? `${mc.a} A` : '–',
              mc ? `${mc.w != null ? `≈ ${(mc.w / 1000).toFixed(1)} kW, ` : ''}${dayLabel(mc.ts)} ${clock(mc.ts)}, ${mc.mode === 'grid' ? `${SOURCE} on` : 'solar only'} · last ${obs?.days} days` : undefined],
            ['AC input range', plain(inv['AC Input Range']), inv['AC Input Range'] === 'Appliance' ? `accepts a wide ${SOURCE} voltage range` : undefined],
            ['Battery type', inv['Battery Type'] === 'Lib' ? 'Lithium (Lib)' : plain(inv['Battery Type'])],
            ['Bulk / float voltage', `${plain(inv['Battery Bulk Voltage'])} / ${plain(inv['Battery Float Voltage'])}`],
          ]} /> : <Note>Shown after the next cloud reading.</Note>}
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
