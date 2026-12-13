import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { Reading } from '../api/types'
import { clock, watts } from '../lib/format'
import { EndLabel, TipBox } from './ChartParts'
import { axisProps, hourTicks, offGridBands, withGaps } from './chartUtils'

type PowerRow = { ts: number; load: number | null; pv: number | null; mode?: string | null }

export function PowerChart({ history, now, from }: { history: Reading[]; now: number; from: number }) {
  // House load is only measured while off-grid; on grid the inverter sees ~0 W.
  const data: PowerRow[] = withGaps<PowerRow>(
    history.map((r) => ({ ts: r.ts, load: r.mode === 'off_grid' ? r.load_w : null, pv: r.pv_w, mode: r.mode })),
    (ts) => ({ ts, load: null, pv: null, mode: null }),
  )
  const bands = offGridBands(history)
  const lastLoad = data.map((d) => d.load != null).lastIndexOf(true)
  const lastPv = data.map((d) => d.pv != null).lastIndexOf(true)
  const to = now + 3600

  return (
    <ResponsiveContainer width="100%" height={220}>
      <LineChart data={data} margin={{ top: 12, right: 72, bottom: 0, left: -4 }}>
        <CartesianGrid stroke="var(--grid)" vertical={false} />
        {bands.map((b) => (
          <ReferenceArea key={b.x1} x1={Math.max(b.x1, from)} x2={b.x2} fill="var(--offgrid-wash)" fillOpacity={1} ifOverflow="hidden" />
        ))}
        <XAxis dataKey="ts" type="number" domain={[from, to]} ticks={hourTicks(from, to, 3)} tickFormatter={(t) => clock(t)} {...axisProps} />
        <YAxis tickFormatter={(v) => (v >= 1000 ? `${v / 1000} kW` : `${v} W`)} {...axisProps} axisLine={false} />
        <Tooltip
          cursor={{ stroke: 'var(--baseline)' }}
          content={({ active, payload }) => {
            const p = active && payload?.[0]?.payload as PowerRow | undefined
            if (!p) return null
            return <TipBox title={clock(p.ts)} rows={[
              ['House load', p.mode === 'grid' ? 'not measured (grid on)' : watts(p.load), 'var(--series-1)'],
              ['Solar', watts(p.pv), 'var(--series-2)'],
            ]} />
          }}
        />
        <Line dataKey="load" stroke="var(--series-1)" strokeWidth={2} dot={false} isAnimationActive={false}
          label={<EndLabel text="House" lastIndex={lastLoad} />} />
        <Line dataKey="pv" stroke="var(--series-2)" strokeWidth={2} dot={false} isAnimationActive={false}
          label={<EndLabel text="Solar" lastIndex={lastPv} />} />
      </LineChart>
    </ResponsiveContainer>
  )
}
