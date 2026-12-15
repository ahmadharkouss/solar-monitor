// Half-circle gauge: house load against the inverter's continuous rating.
// The outer ring marks the zones (green < 70 %, amber < 90 %, red above).
// With ``tone`` it is a plain gauge in one colour (e.g. solar output against the array size).

const R = 110
const CX = 140
const CY = 140
const HALF = Math.PI * R // arc length of the half circle

function point(frac: number, r = R): [number, number] {
  const a = Math.PI * (1 - frac) // 0 -> left, 1 -> right
  return [CX + r * Math.cos(a), CY - r * Math.sin(a)]
}

function arc(f0: number, f1: number, r: number): string {
  const [x0, y0] = point(f0, r)
  const [x1, y1] = point(f1, r)
  return `M ${x0.toFixed(1)} ${y0.toFixed(1)} A ${r} ${r} 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`
}

function zoneColor(frac: number): string {
  return frac >= 0.9 ? 'var(--crit)' : frac >= 0.7 ? 'var(--warn)' : 'var(--load)'
}

export function LoadGauge({ w, max, label, tone, mark, caption }: {
  w: number | null
  max: number
  label?: string
  /** single colour, no warning zones */
  tone?: string
  /** a small marker on the outer ring, e.g. today's peak */
  mark?: { w: number; label: string } | null
  /** text under the number (default: "N% of max W") */
  caption?: string
}) {
  const frac = w == null ? 0 : Math.max(0, Math.min(1, w / max))
  const [tx, ty] = point(frac)
  const color = tone ?? zoneColor(frac)
  const mf = mark ? Math.max(0, Math.min(1, mark.w / max)) : null
  return (
    <svg role="img" aria-label={label ?? `House load ${w ?? 'unknown'} W of ${max} W`} viewBox="0 -16 280 186"
      style={{ width: '100%', maxWidth: 380, display: 'block', margin: '0 auto' }}>
      {/* zones */}
      {tone ? <path d={arc(0, 1, R + 18)} fill="none" stroke="var(--line)" strokeWidth={4} /> : (
        <>
          <path d={arc(0, 0.7, R + 18)} fill="none" stroke="var(--load)" strokeWidth={4} />
          <path d={arc(0.705, 0.9, R + 18)} fill="none" stroke="var(--warn)" strokeWidth={4} />
          <path d={arc(0.905, 1, R + 18)} fill="none" stroke="var(--crit)" strokeWidth={4} />
        </>
      )}
      {mf != null && (() => {
        const [x0, y0] = point(mf, R + 12)
        const [x1, y1] = point(mf, R + 24)
        return (
          <g>
            <title>{mark!.label}</title>
            <line x1={x0} y1={y0} x2={x1} y2={y1} stroke={color} strokeWidth={3} strokeLinecap="round" />
          </g>
        )
      })()}
      {/* track + value */}
      <path d={arc(0, 1, R)} fill="none" stroke="var(--panel-2)" strokeWidth={26} strokeLinecap="round" />
      <path className="sweep" d={arc(0, 1, R)} fill="none" stroke={color} strokeWidth={26} strokeLinecap="round"
        strokeDasharray={HALF} strokeDashoffset={HALF * (1 - frac)} />
      {/* ticks at 0, 50 %, 100 % */}
      {[0, 0.5, 1].map((f) => {
        const [x0, y0] = point(f, R - 20)
        const [x1, y1] = point(f, R - 28)
        return <line key={f} x1={x0} y1={y0} x2={x1} y2={y1} stroke="var(--line-strong)" strokeWidth={2} />
      })}
      <text x={CX - R} y={CY + 22} textAnchor="middle" fontSize={11} fill="var(--muted)">0</text>
      <text x={CX} y={CY - R - 26} textAnchor="middle" fontSize={11} fill="var(--muted)">{(max / 2000).toFixed(1)} kW</text>
      <text x={CX + R} y={CY + 22} textAnchor="middle" fontSize={11} fill="var(--muted)">{(max / 1000).toFixed(1)} kW</text>
      {w != null && <circle className="blink" cx={tx} cy={ty} r={7} fill="var(--panel)" stroke={color} strokeWidth={3} />}
      <text x={CX} y={CY - 6} textAnchor="middle" fontSize={40} fontWeight={700} fill="var(--text)"
        style={{ fontVariantNumeric: 'tabular-nums' }}>
        {w == null ? '–' : Math.round(w).toLocaleString('en-US')}
        <tspan fontSize={18} fill="var(--muted)" dx={4}>W</tspan>
      </text>
      <text x={CX} y={CY + 18} textAnchor="middle" fontSize={13} fill="var(--muted)">
        {w == null ? 'not measured' : caption ?? `${Math.round(frac * 100)}% of ${max.toLocaleString('en-US')} W`}
      </text>
    </svg>
  )
}
