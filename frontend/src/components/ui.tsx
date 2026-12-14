import type { ReactNode } from 'react'
import { InfoIcon } from './Icons'

export function Panel({ title, sub, className = '', children, action }: {
  title?: ReactNode
  sub?: ReactNode
  className?: string
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section className={`panel ${className}`}>
      {(title || sub || action) && (
        <div className="panel-head">
          {title && <h2 className="ptitle">{title}</h2>}
          {sub && <span className="sub mono">{sub}</span>}
          {action}
        </div>
      )}
      {children}
    </section>
  )
}

export function KV({ rows }: { rows: [ReactNode, ReactNode, ReactNode?][] }) {
  return (
    <div className="kv">
      {rows.map(([k, v, sub], i) => (
        <div className="kv-row" key={i}>
          <span className="k">{k}</span>
          <span className="v">{v}{sub != null && <span className="sub">{sub}</span>}</span>
        </div>
      ))}
    </div>
  )
}

export function Stat({ label, value, sub }: { label: ReactNode; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="stat">
      <span className="lbl">{label}</span>
      <span className="v">{value}</span>
      {sub != null && <span className="s">{sub}</span>}
    </div>
  )
}

export function Meter({ pct, color }: { pct: number; color: string }) {
  return (
    <div className="meter"><div style={{ width: `${Math.max(0, Math.min(100, pct))}%`, background: color }} /></div>
  )
}

export function Segmented<T extends string>({ value, options, onChange, label }: {
  value: T
  options: [T, string][]
  onChange: (v: T) => void
  label: string
}) {
  return (
    <div className="seg-ctl" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>{text}</button>
      ))}
    </div>
  )
}

export function Note({ children }: { children: ReactNode }) {
  return <div className="note-icon"><InfoIcon />{children}</div>
}

type LegendKind = 'box' | 'line' | 'dash' | 'hatch'

export function LegendItems({ items }: { items: { label: string; color?: string; kind?: LegendKind }[] }) {
  return (
    <div className="legend">
      {items.map((it) => {
        const kind = it.kind ?? 'box'
        const cls = kind === 'line' ? 'line' : kind === 'dash' ? 'dash' : kind === 'hatch' ? 'seg-off_grid' : ''
        const style = kind === 'dash' ? { color: it.color } : kind === 'hatch' ? undefined : { background: it.color }
        return <span key={it.label}><i className={cls} style={style} />{it.label}</span>
      })}
    </div>
  )
}
