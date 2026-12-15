import type { Live, Runtime } from '../api/types'
import { projectionNotes } from '../lib/derive'
import { hm, untilLabel, w } from '../lib/format'
import { KV, Note, Panel } from './ui'

function Big({ hours, warn }: { hours: number; warn: boolean }) {
  const total = Math.round(hours * 60)
  const h = Math.floor(total / 60)
  const m = total % 60
  return (
    <div className={`runtime-big${warn ? ' warn' : ''}`} aria-label={hm(hours)}>
      {h > 0 && <><span className="n">{h}</span><span className="u">h</span></>}
      <span className="n">{h > 0 ? String(m).padStart(2, '0') : m}</span><span className="u">min</span>
    </div>
  )
}

function row(label: string, r: Runtime | null | undefined, now: number): [string, string, string?] {
  return r ? [`${label} · ${w(r.load_w)}`, hm(r.hours), `until ${untilLabel(r.until, now)}`] : [label, '–']
}

/** How long the battery lasts: the headline of the dashboard. */
export function RuntimeHero({ live }: { live: Live }) {
  const { runtime: rt, battery: b, now } = live
  const offGrid = live.grid.mode === 'off_grid'
  const proj = rt.projection
  // Off-grid: last hour's average load (steadier than one 5-minute snapshot).
  // Grid on: what would happen if it went off now, following the usual daily pattern.
  const head = offGrid ? (rt.at_recent_load ?? rt.at_current_load) : null
  const hours = offGrid ? head?.hours : proj?.hours
  const until = offGrid ? head?.until : proj?.until
  const soc = b.soc ?? 0
  const pn = projectionNotes(proj, now)

  return (
    <Panel className="hero" title={offGrid ? 'Battery lasts' : 'If the grid goes off now'}
      sub={offGrid ? (rt.at_recent_load ? 'last-hour average' : 'current load') : 'your usual day'}>
      <div className="stack" style={{ gap: 6 }}>
        {hours != null ? <Big hours={hours} warn={hours < 2} /> : (
          <div className="runtime-big"><span className="n" style={{ fontSize: 34 }}>
            {proj?.beyond_max ? `${proj.max_h ?? 72} h +` : '–'}
          </span></div>
        )}
        {until != null && <div style={{ fontSize: 16, lineHeight: '22px', fontWeight: 600 }}>until {untilLabel(until, now)}</div>}
        <div className="small muted mono">
          {offGrid && head ? `at ${w(head.load_w)}${rt.at_recent_load ? ", the last hour's average" : ', the latest reading'}`
            : proj ? `if the house uses what it usually does at each hour, with the usual sun` : 'needs a few days of outage data'}
        </div>
        {!offGrid && (pn.sun || pn.basis) && <div className="small muted">{[pn.sun, pn.basis].filter(Boolean).join(' ')}</div>}
      </div>

      <div className="stack" style={{ gap: 6 }}>
        <div style={{ position: 'relative', height: 14, borderRadius: 4, background: 'var(--panel-2)', border: '1px solid var(--line-strong)', overflow: 'hidden' }}>
          <div className={offGrid ? 'drift' : ''} style={{ width: `${soc}%`, height: '100%', background: 'var(--batt)', transition: 'width 1s ease' }} />
          <div style={{ position: 'absolute', left: `${b.cutoff_soc}%`, top: -2, bottom: -2, width: 2, background: 'var(--crit)' }} />
        </div>
        <div className="mono" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, lineHeight: '14px', color: 'var(--muted)' }}>
          <span>cut-off {b.cutoff_soc}%</span>
          <span>{soc}% · {b.usable_kwh?.toFixed(2)} kWh usable</span>
        </div>
      </div>

      <KV rows={[
        ...(offGrid ? [row('Load right now', rt.at_current_load, now)] : []),
        row('Usual load', rt.at_typical_load, now),
        ...(offGrid ? [[
          'Your usual day', proj?.hours != null ? hm(proj.hours) : proj?.beyond_max ? `${proj.max_h ?? 72} h +` : '–',
          proj?.until ? `until ${untilLabel(proj.until, now)}` : undefined,
        ] as [string, string, string?]] : []),
      ]} />
      {!b.cutoff_soc_confirmed && <Note>Cut-off {b.cutoff_soc}% is assumed. Check it in SmartESS and set it in config.yaml.</Note>}
    </Panel>
  )
}
