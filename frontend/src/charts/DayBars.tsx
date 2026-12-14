import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { TipBox } from './ChartParts'
import { axisProps } from './chartUtils'

export interface Series { key: string; label: string; color: string }
export type DayRow = { label: string; empty?: string } & Record<string, number | string | null | undefined>

/** Bars per day; several series stack. Days with ``empty`` show that text in the tooltip. */
export function DayBars({ rows, series, fmt, tick = fmt, height = 220, refLine, stacked = series.length > 1, signed = false }: {
  rows: DayRow[]
  series: Series[]
  fmt: (v: number) => string
  tick?: (v: number) => string
  height?: number
  refLine?: { y: number; label: string }
  stacked?: boolean
  /** values can be negative (e.g. battery out): bars grow down from zero */
  signed?: boolean
}) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={rows} margin={{ top: 12, right: 8, bottom: 0, left: -4 }} barCategoryGap="28%" stackOffset={signed ? 'sign' : undefined}>
        <CartesianGrid stroke="var(--line)" vertical={false} />
        <XAxis dataKey="label" {...axisProps} />
        <YAxis tickFormatter={tick} {...axisProps} axisLine={false} />
        {signed && <ReferenceLine y={0} stroke="var(--line-strong)" />}
        {refLine && (
          <ReferenceLine y={refLine.y} stroke="var(--crit)" strokeDasharray="4 4"
            label={{ value: refLine.label, position: 'insideTopLeft', fill: 'var(--muted)', fontSize: 12 }} />
        )}
        <Tooltip
          cursor={{ fill: 'var(--panel-2)' }}
          content={({ active, payload }) => {
            const p = active && (payload?.[0]?.payload as DayRow | undefined)
            if (!p) return null
            if (p.empty) return <TipBox title={p.label} rows={[['', p.empty]]} />
            return <TipBox title={p.label} rows={series.map((s) => [s.label, p[s.key] != null ? fmt(signed ? Math.abs(Number(p[s.key])) : Number(p[s.key])) : '–', s.color])} />
          }}
        />
        {series.map((s, i) => (
          <Bar key={s.key} dataKey={s.key} stackId={stacked ? 'a' : undefined} fill={s.color} isAnimationActive
            radius={!stacked || (!signed && i === series.length - 1) ? [4, 4, 0, 0] : 0} stroke="var(--panel)" strokeWidth={stacked ? 1 : 0} />
        ))}
      </BarChart>
    </ResponsiveContainer>
  )
}
