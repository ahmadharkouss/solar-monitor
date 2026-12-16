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

const GRID: Src = { name: 'Grid', color: 'var(--on)', soft: 'var(--on-soft)' }
const MOTOR: Src = { name: 'Motor', color: 'var(--motor)', soft: 'var(--motor-soft)' }
const NONE: Src = { name: 'Neither', color: 'var(--off)', soft: 'var(--off-soft)' }

/** Who powers the house in each case: the output priority as it plays out with this wiring. */
function OutputCard({ raw }: { raw: string }) {
  const order = raw.split(/\s+/).map(src).map((s) => s.name).join(' → ')
  return (
    <div className="prio-card">
      <div className="prio-head"><span className="prio-title">Powers the house</span><span className="prio-what">output priority</span></div>
      <div className="prio-order">
        In practice: <Chip s={src('Solar')} rank={1} /> → <Chip s={GRID} rank={2} /> → <Chip s={src('Bat')} rank={3} />
      </div>
      <ol className="prio-steps">
        <Step s={GRID} text="The automatic switch keeps the house on the inverter. Solar runs it first; the grid covers the rest." />
        <Step s={MOTOR} text="The house moves to the motor's own line. The inverter powers nothing; it only charges the battery." />
        <Step s={NONE} text="Solar first, then the battery, down to the cut-off." />
      </ol>
      <div className="prio-raw">
        The inverter calls this setting “{raw}” ({order}). Your readings show solar used first even with the grid on; what the
        setting really does here is keep the battery out of use while the grid is on.
      </div>
    </div>
  )
}

/** Charger priority, e.g. "Solar + Utility": where the battery's charge comes from. */
function ChargeCard({ raw, gridMax }: { raw: string; gridMax?: string }) {
  const solar = src('Solar')
  const cap = gridMax ? `, up to ${gridMax}` : ''
  const both = /\+/.test(raw)
  const steps: [Src, string][] | null =
    both ? [[solar, 'As much as the panels make.'], [GRID, `Tops up the rest${cap}.`], [MOTOR, `Charges it${cap} (seen at night, about 3.3 kW). With sun too: expected to top up like the grid, not seen yet.`]]
      : /only/i.test(raw) ? [[solar, 'Only source: the grid and the motor never charge the battery.']]
        : /^solar/i.test(raw) ? [[solar, 'First choice.'], [GRID, `Only when there is no solar${cap}.`], [MOTOR, `Only when there is no solar${cap}.`]]
          : /^utility/i.test(raw) ? [[GRID, `First choice${cap}.`], [MOTOR, `First choice${cap}.`], [solar, 'Only when neither is on.']]
            : null
  return (
    <div className="prio-card">
      <div className="prio-head"><span className="prio-title">Charges the battery</span><span className="prio-what">charging (input) priority</span></div>
      {steps ? (
        <ol className="prio-steps">
          {both && <li className="prio-together">solar, plus the grid or the motor when on</li>}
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
            {SOURCE} means the grid or the generator; the inverter calls them both “Utility”. The app tells them apart by
            the input frequency: the motor runs fast (above {c.motor_min_hz ?? 50.8} Hz), the grid about 49–50 Hz.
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
            ['Grid on', obs?.grid_on_load_w != null ? `≈ ${obs.grid_on_load_w} W through the inverter` : '–',
              `automatic switch keeps the house on the inverter${obs?.grid_on_load_w != null ? `; average over ${obs.days} days` : ''}`],
            ['Motor on', 'House on the motor line', 'the inverter only charges the battery'],
          ]} />
        </Panel>
        <Panel className="third" title="Inverter settings" sub={c.inverter_settings ? `as reported ${clock(c.inverter_settings.ts)}` : undefined}>
          {c.inverter_settings ? <KV rows={[
            [`Max ${SOURCE} charging`, plain(inv['Max AC Charging Current']), kw(amps(inv['Max AC Charging Current']))],
            ['Fastest charge seen', mc ? `${mc.a} A` : '–',
              mc ? `${mc.w != null ? `≈ ${(mc.w / 1000).toFixed(1)} kW, ` : ''}${dayLabel(mc.ts)} ${clock(mc.ts)}, ${mc.supply === 'motor' ? 'motor on' : mc.supply === 'grid' ? 'grid on' : 'solar only'} · last ${obs?.days} days` : undefined],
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
            ['Grid / motor present above', `${c.grid_on_min_v} V`],
            ['Counted as the motor', c.motor_min_hz ? `${c.motor_min_hz} Hz and up` : 'not set', 'input frequency'],
          ]} />
        </Panel>
      </div>
    </>
  )
}
