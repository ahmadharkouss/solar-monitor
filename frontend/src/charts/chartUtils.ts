import type { Reading } from '../api/types'

export const MAX_GAP_S = 1200 // samples further apart than this break lines

/** Runs of off-grid time, for shading chart backgrounds. */
export function offGridBands(rs: Reading[]): { x1: number; x2: number }[] {
  const out: { x1: number; x2: number }[] = []
  let cur: { x1: number; x2: number } | null = null
  rs.forEach((r, i) => {
    const next = rs[i + 1]
    const end = next && next.ts - r.ts <= MAX_GAP_S ? next.ts : r.ts + 300
    if (r.mode === 'off_grid') {
      if (cur && cur.x2 >= r.ts) cur.x2 = end
      else {
        cur = { x1: r.ts, x2: end }
        out.push(cur)
      }
    } else cur = null
  })
  return out
}

/** Insert null points where samples are far apart so lines show the gap. */
export function withGaps<T extends { ts: number }>(rows: T[], blank: (ts: number) => T): T[] {
  const out: T[] = []
  rows.forEach((r, i) => {
    if (i > 0 && r.ts - rows[i - 1].ts > MAX_GAP_S) out.push(blank(rows[i - 1].ts + 1))
    out.push(r)
  })
  return out
}

export function hourTicks(from: number, to: number, stepH: number): number[] {
  const step = stepH * 3600
  const first = Math.ceil(from / step) * step
  const ticks: number[] = []
  for (let t = first; t <= to; t += step) ticks.push(t)
  return ticks
}

export const axisProps = {
  stroke: 'var(--baseline)',
  tick: { fill: 'var(--text-secondary)', fontSize: 12 },
  tickLine: false,
} as const
