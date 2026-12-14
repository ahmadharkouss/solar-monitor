import { Area, AreaChart, CartesianGrid, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { Reading } from '../api/types'
import { acCurrent } from '../lib/derive'
import { clock, w } from '../lib/format'
import { TipBox } from './ChartParts'
import { axisProps, bandsWhere, hourTicks, wattTick, withGaps } from './chartUtils'

type Row = { ts: number; load: number | null; volts: number | null; mode: string | null }

/** Off-grid house load over [from, to]; grid-on time is shaded (the load isn't measured then). */
export function LoadChart({ history, from, to, ratedW, stepH, height = 240 }: {
  history: Reading[]; from: number; to: number; ratedW: number; stepH: number; height?: number
}) {
  const rs = history.filter((r) => r.ts >= from && r.ts <= to)
  const data = withGaps<Row>(
    rs.map((r) => ({ ts: r.ts, load: r.mode === 'off_grid' ? r.load_w : null, volts: r.ac_out_v, mode: r.mode })),
    (ts) => ({ ts, load: null, volts: null, mode: null }),
  )
  const peak = Math.max(0, ...rs.filter((r) => r.mode === 'off_grid').map((r) => r.load_w ?? 0))
  // Keep normal loads readable: scale to the data, not to the 5.6 kW limit, unless the load gets close.
  const top = Math.min(ratedW * 1.05, Math.max(1500, Math.ceil((peak * 1.25) / 500) * 500))
  const gridOn = bandsWhere(rs, (r) => r.mode === 'grid')
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 12, right: 16, bottom: 0, left: -4 }}>
        <CartesianGrid stroke="var(--line)" vertical={false} />
        {gridOn.map((b) => (
          <ReferenceArea key={b.x1} x1={Math.max(b.x1, from)} x2={Math.min(b.x2, to)} fill="var(--on-soft)" fillOpacity={1} ifOverflow="hidden" />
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
              ['House load', p.mode === 'grid' ? 'grid on, not measured' : w(p.load), 'var(--load)'],
              ...(a != null ? [['Current', `${a.toFixed(1)} A`] as [string, string]] : []),
            ]} />
          }}
        />
        <Area dataKey="load" stroke="var(--load)" strokeWidth={2} fill="var(--load)" fillOpacity={0.15} isAnimationActive={false} />
      </AreaChart>
    </ResponsiveContainer>
  )
}
