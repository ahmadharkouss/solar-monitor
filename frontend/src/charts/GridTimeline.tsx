import type { Interval } from '../api/types'
import { clock, dur } from '../lib/format'

const STATE_LABEL = { grid: 'Grid on', off_grid: 'Grid off', unknown: 'No data' } as const

export function GridTimeline({ intervals, dayStart }: { intervals: Interval[]; dayStart: number }) {
  const span = 86400
  return (
    <div className="timeline">
      <div className="timeline-bar" role="img" aria-label="Grid on and off periods for the day">
        {intervals.map((iv) => (
          <div
            key={iv.start}
            className={`seg seg-${iv.state}`}
            style={{ left: `${((iv.start - dayStart) / span) * 100}%`, width: `${(iv.duration_s / span) * 100}%` }}
            title={`${STATE_LABEL[iv.state]} · ${clock(iv.start)}–${clock(iv.end)} · ${dur(iv.duration_s)}`}
          />
        ))}
      </div>
      <div className="timeline-axis">
        {[0, 3, 6, 9, 12, 15, 18, 21, 24].map((h) => (
          <span key={h} style={{ left: `${(h / 24) * 100}%` }}>{String(h).padStart(2, '0')}</span>
        ))}
      </div>
    </div>
  )
}
