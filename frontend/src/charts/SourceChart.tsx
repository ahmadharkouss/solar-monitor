import { Area, AreaChart, CartesianGrid, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { Reading } from '../api/types'
import { houseSplit } from '../lib/derive'
import { clock, w } from '../lib/format'
import { TipBox } from './ChartParts'
import { axisProps, bandsWhere, hourTicks, wattTick, withGaps } from './chartUtils'

type Row = { ts: number; solar: number | null; battery: number | null; mode: string | null }

/** House load while off-grid, stacked by source: solar straight to the house, and battery. */
export function SourceChart({ history, from, to, height = 240 }: {
  history: Reading[]; from: number; to: number; height?: number
}) {
  const rs = history.filter((r) => r.ts >= from && r.ts <= to)
  const data = withGaps<Row>(
    rs.map((r) => {
      const s = houseSplit(r)
      return { ts: r.ts, solar: s?.solar ?? null, battery: s?.battery ?? null, mode: r.mode }
    }),
    (ts) => ({ ts, solar: null, battery: null, mode: null }),
  )
  const gridOn = bandsWhere(rs, (r) => r.mode === 'grid')
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 12, right: 16, bottom: 0, left: -4 }}>
        <CartesianGrid stroke="var(--line)" vertical={false} />
        {gridOn.map((b) => (
          <ReferenceArea key={b.x1} x1={Math.max(b.x1, from)} x2={Math.min(b.x2, to)} fill="var(--on-soft)" fillOpacity={1} ifOverflow="hidden" />
        ))}
        <XAxis dataKey="ts" type="number" domain={[from, to]} ticks={hourTicks(from, to, 3)} tickFormatter={(t) => clock(t)} {...axisProps} />
        <YAxis tickFormatter={wattTick} {...axisProps} axisLine={false} />
        <Tooltip
          cursor={{ stroke: 'var(--line-strong)' }}
          content={({ active, payload }) => {
            const p = active && (payload?.[0]?.payload as Row | undefined)
            if (!p) return null
            if (p.mode === 'grid') return <TipBox title={clock(p.ts)} rows={[['House', 'on grid, not measured']]} />
            const total = (p.solar ?? 0) + (p.battery ?? 0)
            const pct = (v: number | null) => (total > 0 && v != null ? ` (${Math.round((v / total) * 100)}%)` : '')
            return <TipBox title={clock(p.ts)} rows={[
              ['Solar, direct', `${w(p.solar)}${pct(p.solar)}`, 'var(--solar)'],
              ['Battery', `${w(p.battery)}${pct(p.battery)}`, 'var(--batt)'],
              ['House total', w(total)],
            ]} />
          }}
        />
        <Area dataKey="battery" stackId="a" stroke="var(--batt)" strokeWidth={2} fill="var(--batt)" fillOpacity={0.25} isAnimationActive={false} />
        <Area dataKey="solar" stackId="a" stroke="var(--solar)" strokeWidth={2} fill="var(--solar)" fillOpacity={0.3} isAnimationActive={false} />
      </AreaChart>
    </ResponsiveContainer>
  )
}
