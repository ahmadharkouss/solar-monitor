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
import { clock } from '../lib/format'
import { EndLabel, TipBox } from './ChartParts'
import { axisProps, hourTicks, offGridBands, withGaps } from './chartUtils'

type SocRow = { ts: number; soc: number | null; proj: number | null; mode?: string | null }

export function BatteryChart({ history, projection, now, from, cutoffSoc }: {
  history: Reading[]
  projection: Projection | null
  now: number
  from: number
  cutoffSoc: number
}) {
  const hist: SocRow[] = withGaps<SocRow>(
    history.filter((r) => r.batt_soc != null).map((r) => ({ ts: r.ts, soc: r.batt_soc, proj: null, mode: r.mode })),
    (ts) => ({ ts, soc: null, proj: null, mode: null }),
  )
  const last = hist.length ? hist[hist.length - 1] : null
  const proj: SocRow[] = projection && last?.soc != null
    ? [{ ts: last.ts, soc: null, proj: last.soc }, ...projection.points.filter((p) => p.ts > last.ts).map((p) => ({ ts: p.ts, soc: null, proj: p.soc }))]
    : []
  const data = [...hist, ...proj]
  const to = Math.max(now + 3600, proj.length ? proj[proj.length - 1].ts : now)
  const bands = offGridBands(history)
  const lastHist = hist.length - 1
  const lastProj = data.length - 1

  return (
    <ResponsiveContainer width="100%" height={260}>
      <LineChart data={data} margin={{ top: 12, right: 72, bottom: 0, left: -12 }}>
        <CartesianGrid stroke="var(--grid)" vertical={false} />
        {bands.map((b) => (
          <ReferenceArea key={b.x1} x1={Math.max(b.x1, from)} x2={b.x2} fill="var(--offgrid-wash)" fillOpacity={1} ifOverflow="hidden" />
        ))}
        <XAxis dataKey="ts" type="number" domain={[from, to]} ticks={hourTicks(from, to, 3)} tickFormatter={(t) => clock(t)} {...axisProps} />
        <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tickFormatter={(v) => `${v}%`} {...axisProps} axisLine={false} />
        <ReferenceLine y={cutoffSoc} stroke="var(--critical)" strokeOpacity={0.6}
          label={{ value: `cut-off ${cutoffSoc}%`, position: 'insideBottomLeft', fill: 'var(--text-secondary)', fontSize: 12 }} />
        <ReferenceLine x={now} stroke="var(--baseline)" label={{ value: 'now', position: 'insideTopRight', fill: 'var(--text-secondary)', fontSize: 12 }} />
        <Tooltip
          cursor={{ stroke: 'var(--baseline)' }}
          content={({ active, payload }) => {
            const p = active && payload?.[0]?.payload as SocRow | undefined
            if (!p) return null
            return p.proj != null && p.soc == null
              ? <TipBox title={`${clock(p.ts)} · projected`} rows={[['Battery', `${p.proj.toFixed(0)}%`, 'var(--series-1)']]} />
              : <TipBox title={clock(p.ts)} rows={[
                  ['Battery', p.soc != null ? `${p.soc}%` : '–', 'var(--series-1)'],
                  ['Grid', p.mode === 'off_grid' ? 'off (on battery)' : p.mode === 'grid' ? 'on' : '–'],
                ]} />
          }}
        />
        <Line dataKey="soc" stroke="var(--series-1)" strokeWidth={2} dot={false} isAnimationActive={false}
          label={<EndLabel text="Battery" lastIndex={lastHist} />} />
        <Line dataKey="proj" stroke="var(--series-1)" strokeWidth={2} strokeDasharray="4 4" dot={false} isAnimationActive={false}
          label={<EndLabel text="Projected" lastIndex={lastProj} />} />
      </LineChart>
    </ResponsiveContainer>
  )
}
