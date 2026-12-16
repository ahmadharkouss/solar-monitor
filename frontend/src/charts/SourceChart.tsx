import { Area, AreaChart, CartesianGrid, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { Reading } from '../api/types'
import { houseSplit, supplyOf } from '../lib/derive'
import { clock, w } from '../lib/format'
import { TipBox } from './ChartParts'
import { axisProps, bandsWhere, hourTicks, wattTick, withGaps } from './chartUtils'

type Row = { ts: number; solar: number | null; battery: number | null; grid: number | null; supply: string | null }

/** House load stacked by source: solar, battery (grid off) and grid (grid on). Motor time is shaded:
 * the house is then on the motor's own line and not measured. */
export function SourceChart({ history, from, to, height = 240 }: {
  history: Reading[]; from: number; to: number; height?: number
}) {
  const rs = history.filter((r) => r.ts >= from && r.ts <= to)
  const data = withGaps<Row>(
    rs.map((r) => {
      const s = houseSplit(r)
      return { ts: r.ts, solar: s?.solar ?? null, battery: s?.battery ?? null, grid: s?.grid ?? null, supply: supplyOf(r) }
    }),
    (ts) => ({ ts, solar: null, battery: null, grid: null, supply: null }),
  )
  const motorOn = bandsWhere(rs, (r) => supplyOf(r) === 'motor')
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 12, right: 16, bottom: 0, left: -4 }}>
        <CartesianGrid stroke="var(--line)" vertical={false} />
        {motorOn.map((b) => (
          <ReferenceArea key={b.x1} x1={Math.max(b.x1, from)} x2={Math.min(b.x2, to)} fill="var(--motor-soft)" fillOpacity={1} ifOverflow="hidden" />
        ))}
        <XAxis dataKey="ts" type="number" domain={[from, to]} ticks={hourTicks(from, to, 3)} tickFormatter={(t) => clock(t)} {...axisProps} />
        <YAxis tickFormatter={wattTick} {...axisProps} axisLine={false} />
        <Tooltip
          cursor={{ stroke: 'var(--line-strong)' }}
          content={({ active, payload }) => {
            const p = active && (payload?.[0]?.payload as Row | undefined)
            if (!p) return null
            if (p.supply === 'motor') return <TipBox title={clock(p.ts)} rows={[['House', 'on the motor line, not measured']]} />
            const total = (p.solar ?? 0) + (p.battery ?? 0) + (p.grid ?? 0)
            const pct = (v: number | null) => (total > 0 && v != null ? ` (${Math.round((v / total) * 100)}%)` : '')
            return <TipBox title={clock(p.ts)} rows={[
              ['Solar, direct', `${w(p.solar)}${pct(p.solar)}`, 'var(--solar)'],
              ...(p.supply === 'grid' ? [['Grid', `${w(p.grid)}${pct(p.grid)}`, 'var(--on)'] as [string, string, string]]
                : [['Battery', `${w(p.battery)}${pct(p.battery)}`, 'var(--batt)'] as [string, string, string]]),
              ['House total', w(total)],
            ]} />
          }}
        />
        <Area dataKey="grid" stackId="a" stroke="var(--on)" strokeWidth={2} fill="var(--on)" fillOpacity={0.2} isAnimationActive={false} />
        <Area dataKey="battery" stackId="a" stroke="var(--batt)" strokeWidth={2} fill="var(--batt)" fillOpacity={0.25} isAnimationActive={false} />
        <Area dataKey="solar" stackId="a" stroke="var(--solar)" strokeWidth={2} fill="var(--solar)" fillOpacity={0.3} isAnimationActive={false} />
      </AreaChart>
    </ResponsiveContainer>
  )
}
