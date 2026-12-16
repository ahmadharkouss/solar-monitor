import { supplyLabel, supplyOf } from '../lib/derive'
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { Projection, Reading } from '../api/types'
import { clock, watts } from '../lib/format'
import { EndLabel, TipBox } from './ChartParts'
import { axisProps, bandsWhere, hourTicks, offGridBands, withGaps } from './chartUtils'

type SocRow = { ts: number; soc: number | null; proj: number | null; mode?: string | null; pv?: number | null }

const SOLAR_ON_W = 50 // the strip marks when the panels make at least this
const STRIP: [number, number] = [-9, -2] // strip under the 0 % line, in axis units

export function BatteryChart({ history, projection, now, from, cutoffSoc, warnSoc, height = 260 }: {
  history: Reading[]
  projection: Projection | null
  now: number
  from: number
  cutoffSoc: number
  /** low-battery alarm level (the inverter beeps) */
  warnSoc?: number | null
  height?: number
}) {
  const hist: SocRow[] = withGaps<SocRow>(
    history.filter((r) => r.batt_soc != null).map((r) => ({ ts: r.ts, soc: r.batt_soc, proj: null, mode: supplyLabel(supplyOf(r)), pv: r.pv_w })),
    (ts) => ({ ts, soc: null, proj: null, mode: null }),
  )
  const last = hist.length ? hist[hist.length - 1] : null
  const proj: SocRow[] = projection && last?.soc != null
    ? [{ ts: last.ts, soc: null, proj: last.soc }, ...projection.points.filter((p) => p.ts > last.ts).map((p) => ({ ts: p.ts, soc: null, proj: p.soc }))]
    : []
  const data = [...hist, ...proj]
  const to = Math.max(now + 3600, proj.length ? proj[proj.length - 1].ts : now)
  const bands = offGridBands(history)
  const sun = bandsWhere(history, (r) => (r.pv_w ?? 0) >= SOLAR_ON_W, 900)
  const lastHist = hist.length - 1
  const lastProj = data.length - 1

  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 12, right: 72, bottom: 0, left: -12 }}>
        <CartesianGrid stroke="var(--line)" vertical={false} />
        {bands.map((b) => (
          <ReferenceArea key={b.x1} x1={Math.max(b.x1, from)} x2={b.x2} fill="var(--off-soft)" fillOpacity={1} ifOverflow="hidden" />
        ))}
        {sun.map((b) => (
          <ReferenceArea key={`sun-${b.x1}`} x1={Math.max(b.x1, from)} x2={b.x2} y1={STRIP[0]} y2={STRIP[1]}
            fill="var(--solar)" fillOpacity={0.85} ifOverflow="hidden" />
        ))}
        <XAxis dataKey="ts" type="number" domain={[from, to]} ticks={hourTicks(from, to, 3)} tickFormatter={(t) => clock(t)} {...axisProps} />
        <YAxis domain={[STRIP[0], 100]} ticks={[0, 25, 50, 75, 100]} tickFormatter={(v) => `${v}%`} {...axisProps} axisLine={false} />
        {warnSoc != null && warnSoc > cutoffSoc && (
          <ReferenceLine y={warnSoc} stroke="var(--off)" strokeDasharray="5 4" strokeWidth={1.5}
            label={{ value: `low-battery alarm ${warnSoc}%`, position: 'insideBottomLeft', fill: 'var(--muted)', fontSize: 12 }} />
        )}
        <ReferenceLine y={cutoffSoc} stroke="var(--crit)" strokeOpacity={0.6}
          label={{ value: `cut-off ${cutoffSoc}%`, position: warnSoc != null && warnSoc > cutoffSoc ? 'insideTopLeft' : 'insideBottomLeft', fill: 'var(--muted)', fontSize: 12 }} />
        <ReferenceLine x={now} stroke="var(--line-strong)" label={{ value: 'now', position: 'insideTopRight', fill: 'var(--muted)', fontSize: 12 }} />
        <Tooltip
          cursor={{ stroke: 'var(--line-strong)' }}
          content={({ active, payload }) => {
            const p = active && payload?.[0]?.payload as SocRow | undefined
            if (!p) return null
            return p.proj != null && p.soc == null
              ? <TipBox title={`${clock(p.ts)} · projected`} rows={[['Battery', `${p.proj.toFixed(0)}%`, 'var(--batt)'], ['Assumes', 'your usual use and sun']]} />
              : <TipBox title={clock(p.ts)} rows={[
                  ['Battery', p.soc != null ? `${p.soc}%` : '–', 'var(--batt)'],
                  ['Supply', p.mode ?? '–'],
                  ['Solar', p.pv != null ? watts(p.pv) : '–', 'var(--solar)'],
                ]} />
          }}
        />
        <Line dataKey="soc" stroke="var(--batt)" strokeWidth={2} dot={false} isAnimationActive={false}
          label={<EndLabel text="Battery" lastIndex={lastHist} />} />
        <Line dataKey="proj" stroke="var(--batt)" strokeWidth={2} strokeDasharray="4 4" dot={false} isAnimationActive={false}
          label={<EndLabel text="Projected" lastIndex={lastProj} />} />
      </LineChart>
    </ResponsiveContainer>
  )
}
