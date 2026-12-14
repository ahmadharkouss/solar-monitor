import { Area, AreaChart, CartesianGrid, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { Reading } from '../api/types'
import { battW } from '../lib/derive'
import { clock, w } from '../lib/format'
import { TipBox } from './ChartParts'
import { axisProps, bandsWhere, hourTicks, wattTick, withGaps } from './chartUtils'

type Row = { ts: number; pv: number | null; soc: number | null; mode: string | null }

export const FULL_SOC = 98

/** Solar power over the day. Shaded: battery full and not charging, so the panels are held back. */
export function SolarChart({ history, from, to, height = 240 }: { history: Reading[]; from: number; to: number; height?: number }) {
  const rs = history.filter((r) => r.ts >= from && r.ts <= to)
  const data = withGaps<Row>(
    rs.map((r) => ({ ts: r.ts, pv: r.pv_w, soc: r.batt_soc, mode: r.mode })),
    (ts) => ({ ts, pv: null, soc: null, mode: null }),
  )
  // same rule as the backend's wasted-solar estimate: battery full and not taking charge
  const held = bandsWhere(rs, (r) => (r.batt_soc ?? 0) >= FULL_SOC && (battW(r) ?? 0) <= 100 && (r.pv_w ?? 0) > 0, 1200)
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 12, right: 16, bottom: 0, left: -4 }}>
        <CartesianGrid stroke="var(--line)" vertical={false} />
        {held.map((b) => (
          <ReferenceArea key={b.x1} x1={Math.max(b.x1, from)} x2={Math.min(b.x2, to)} fill="var(--solar-soft)" fillOpacity={1} ifOverflow="hidden" />
        ))}
        <XAxis dataKey="ts" type="number" domain={[from, to]} ticks={hourTicks(from, to, 3)} tickFormatter={(t) => clock(t)} {...axisProps} />
        <YAxis tickFormatter={wattTick} {...axisProps} axisLine={false} />
        <Tooltip
          cursor={{ stroke: 'var(--line-strong)' }}
          content={({ active, payload }) => {
            const p = active && (payload?.[0]?.payload as Row | undefined)
            if (!p) return null
            return <TipBox title={clock(p.ts)} rows={[
              ['Solar', w(p.pv), 'var(--solar)'],
              ['Battery', p.soc != null ? `${p.soc}%` : '–'],
              ['Grid', p.mode === 'grid' ? 'on' : p.mode === 'off_grid' ? 'off' : '–'],
            ]} />
          }}
        />
        <Area dataKey="pv" stroke="var(--solar)" strokeWidth={2} fill="var(--solar)" fillOpacity={0.18} isAnimationActive={false} />
      </AreaChart>
    </ResponsiveContainer>
  )
}
