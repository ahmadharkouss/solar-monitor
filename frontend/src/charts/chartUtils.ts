import type { Reading } from '../api/types'

export const MAX_GAP_S = 1200 // samples further apart than this break lines

export type Band = { x1: number; x2: number }

/** Runs of consecutive samples that match ``pred``, for shading chart backgrounds.
 *  Runs closer than ``mergeGapS`` are joined, so flickering states read as one band. */
export function bandsWhere(rs: Reading[], pred: (r: Reading) => boolean, mergeGapS = 0): Band[] {
  const out: Band[] = []
  let cur: Band | null = null
  rs.forEach((r, i) => {
    const next = rs[i + 1]
    const end = next && next.ts - r.ts <= MAX_GAP_S ? next.ts : r.ts + 300
    if (pred(r)) {
      const last: Band | undefined = out[out.length - 1]
      if (cur && cur.x2 >= r.ts) cur.x2 = end
      else if (!cur && last && r.ts - last.x2 <= mergeGapS) { cur = last; cur.x2 = end }
      else {
        cur = { x1: r.ts, x2: end }
        out.push(cur)
      }
    } else cur = null
  })
  return out
}

/** Runs of off-grid time. */
export function offGridBands(rs: Reading[]): Band[] {
  return bandsWhere(rs, (r) => r.mode === 'off_grid')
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

export function wattTick(v: number): string {
  return v >= 1000 ? `${(v / 1000).toFixed(v % 1000 ? 1 : 0)} kW` : `${v} W`
}

export const axisProps = {
  stroke: 'var(--line-strong)',
  tick: { fill: 'var(--muted)', fontSize: 12 },
  tickLine: false,
} as const
