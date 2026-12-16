import type { Interval } from '../api/types'
import { clock, dur } from '../lib/format'
import { LegendItems } from './ui'

const LABEL = { grid: 'Grid on', motor: 'Motor on', off_grid: 'Grid off', unknown: 'No data' } as const
const DAY = 86400

/** 24 h bar: green = grid on, brown = motor on, hatched amber = grid off, grey = no data. */
export function GridDayBar({ intervals, dayStart, now }: { intervals: Interval[]; dayStart: number; now?: number }) {
  const pct = (t: number) => `${(((t - dayStart) / DAY) * 100).toFixed(3)}%`
  const desc = intervals.filter((i) => i.state !== 'unknown')
    .map((i) => `${LABEL[i.state]} ${clock(i.start)} to ${clock(i.end)}`).join(', ')
  return (
    <div className="stack" style={{ gap: 6 }}>
      <div className="segbar" role="img" aria-label={`Grid today: ${desc || 'no data'}`}>
        {intervals.map((iv) => (
          <div key={iv.start} className={`seg seg-${iv.state}`} style={{ left: pct(iv.start), width: `${(iv.duration_s / DAY) * 100}%` }}
            title={`${LABEL[iv.state]} · ${clock(iv.start)}–${clock(iv.end)} · ${dur(iv.duration_s)}`} />
        ))}
        {now != null && now < dayStart + DAY && <div className="now" style={{ left: pct(now) }} />}
      </div>
      <div className="axis24">
        {[0, 3, 6, 9, 12, 15, 18, 21, 24].map((h) => (
          <span key={h} style={{ left: `${(h / 24) * 100}%` }}>{String(h).padStart(2, '0')}</span>
        ))}
      </div>
      <LegendItems items={[
        { label: 'Grid on', color: 'var(--on)' },
        { label: 'Motor on', color: 'var(--motor)' },
        { label: 'Grid off (house on solar / battery)', kind: 'hatch' },
        { label: 'No data', color: 'var(--nodata)' },
      ]} />
    </div>
  )
}
