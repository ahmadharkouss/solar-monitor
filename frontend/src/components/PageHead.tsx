import type { Live } from '../api/types'
import { gridStatus } from '../lib/derive'

export function PageHead({ title, live }: { title: string; live?: Live }) {
  const g = live ? gridStatus(live) : null
  return (
    <div className="page-head">
      <h1>{title}</h1>
      {g && (
        <span key={g.cls} className={`pill ${g.cls} mono pulse-once`} role="status">
          <span className="led" style={{ background: g.cls === 'on' ? 'var(--on)' : g.cls === 'motor' ? 'var(--motor)' : g.cls === 'off' ? 'var(--off)' : 'var(--muted)' }} />
          {g.text}
        </span>
      )}
    </div>
  )
}
