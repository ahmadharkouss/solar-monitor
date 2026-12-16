import { Area, AreaChart, CartesianGrid, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { Reading } from '../api/types'
import { acCurrent, supplyOf } from '../lib/derive'
import { clock, w } from '../lib/format'
import { TipBox } from './ChartParts'
import { axisProps, bandsWhere, hourTicks, wattTick, withGaps } from './chartUtils'

type Row = { ts: number; load: number | null; volts: number | null; supply: string | null }

/** House load over [from, to] while the house runs through the inverter. Grid-on time is shaded green;
 * motor time is shaded brown and has no line (the house is then on the motor's own line). */
export function LoadChart({ history, from, to, ratedW, stepH, height = 240 }: {
  history: Reading[]; from: number; to: number; ratedW: number; stepH: number; height?: number
}) {
  const rs = history.filter((r) => r.ts >= from && r.ts <= to)
  const data = withGaps<Row>(
    rs.map((r) => {
      const s = supplyOf(r)
      return { ts: r.ts, load: s === 'motor' ? null : r.load_w, volts: r.ac_out_v, supply: s }
    }),
    (ts) => ({ ts, load: null, volts: null, supply: null }),
  )
  const peak = Math.max(0, ...rs.filter((r) => supplyOf(r) !== 'motor').map((r) => r.load_w ?? 0))
  // Keep normal loads readable: scale to the data, not to the 5.6 kW limit, unless the load gets close.
  const top = Math.min(ratedW * 1.05, Math.max(1500, Math.ceil((peak * 1.25) / 500) * 500))
  const gridOn = bandsWhere(rs, (r) => supplyOf(r) === 'grid')
  const motorOn = bandsWhere(rs, (r) => supplyOf(r) === 'motor')
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 12, right: 16, bottom: 0, left: -4 }}>
        <CartesianGrid stroke="var(--line)" vertical={false} />
        {gridOn.map((b) => (
          <ReferenceArea key={b.x1} x1={Math.max(b.x1, from)} x2={Math.min(b.x2, to)} fill="var(--on-soft)" fillOpacity={1} ifOverflow="hidden" />
        ))}
        {motorOn.map((b) => (
          <ReferenceArea key={`m${b.x1}`} x1={Math.max(b.x1, from)} x2={Math.min(b.x2, to)} fill="var(--motor-soft)" fillOpacity={1} ifOverflow="hidden" />
        ))}
        <XAxis dataKey="ts" type="number" domain={[from, to]} ticks={hourTicks(from, to, stepH)} tickFormatter={(t) => clock(t)} {...axisProps} />
        <YAxis domain={[0, top]} tickFormatter={wattTick} {...axisProps} axisLine={false} />
        <ReferenceLine y={0.8 * ratedW} stroke="var(--warn)" strokeDasharray="4 4" ifOverflow="hidden"
          label={{ value: '80% of limit', position: 'insideTopLeft', fill: 'var(--muted)', fontSize: 12 }} />
        <ReferenceLine y={ratedW} stroke="var(--crit)" strokeDasharray="4 4" ifOverflow="hidden"
          label={{ value: 'inverter limit', position: 'insideTopLeft', fill: 'var(--muted)', fontSize: 12 }} />
        <Tooltip
          cursor={{ stroke: 'var(--line-strong)' }}
          content={({ active, payload }) => {
            const p = active && (payload?.[0]?.payload as Row | undefined)
            if (!p) return null
            const a = acCurrent(p.load, p.volts)
            return <TipBox title={clock(p.ts)} rows={[
              ['House load', p.supply === 'motor' ? 'on the motor line, not measured' : w(p.load), 'var(--load)'],
              ['Supply', p.supply === 'motor' ? 'motor' : p.supply === 'grid' ? 'grid (solar first)' : p.supply === 'off' ? 'solar / battery' : '–'],
              ...(a != null ? [['Current', `${a.toFixed(1)} A`] as [string, string]] : []),
            ]} />
          }}
        />
        <Area dataKey="load" stroke="var(--load)" strokeWidth={2} fill="var(--load)" fillOpacity={0.15} isAnimationActive={false} />
      </AreaChart>
    </ResponsiveContainer>
  )
}
