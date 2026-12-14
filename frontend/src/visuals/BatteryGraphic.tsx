// Upright battery: fill = state of charge, dashed line = inverter cut-off.
// Charging: a wave runs across the top. Discharging: the level drifts gently.
import type { BattState } from '../lib/derive'

const X = 30, Y = 22, W = 120, H = 220 // inner cell area

function socColor(soc: number, cutoff: number): string {
  return soc <= cutoff + 10 ? 'var(--crit)' : soc <= cutoff + 25 ? 'var(--warn)' : 'var(--batt)'
}

export function BatteryGraphic({ soc, cutoff, state }: { soc: number | null; cutoff: number; state: BattState }) {
  const s = Math.max(0, Math.min(100, soc ?? 0))
  const top = Y + H * (1 - s / 100)
  const cutY = Y + H * (1 - cutoff / 100)
  const color = socColor(s, cutoff)
  // wave: 2 periods wider than the cell so it can slide by one period
  const wave = `M ${X - 36} ${top} q 9 -6 18 0 t 18 0 t 18 0 t 18 0 t 18 0 t 18 0 t 18 0 t 18 0 t 18 0 t 18 0 V ${Y + H} H ${X - 36} Z`
  return (
    <svg role="img" aria-label={`Battery ${soc ?? 'unknown'}% charged, ${state}; cut-off at ${cutoff}%`}
      viewBox="0 0 180 262" style={{ width: '100%', maxWidth: 180, display: 'block' }}>
      <defs>
        <clipPath id="cell"><rect x={X} y={Y} width={W} height={H} rx={10} /></clipPath>
      </defs>
      <rect x={70} y={4} width={40} height={14} rx={4} fill="var(--line-strong)" />
      <rect x={X - 8} y={Y - 8} width={W + 16} height={H + 16} rx={16} fill="var(--panel)" stroke="var(--line-strong)" strokeWidth={3} />
      <rect x={X} y={Y} width={W} height={H} rx={10} fill="var(--panel-2)" />
      <g clipPath="url(#cell)">
        {state === 'charging' ? (
          <g className="wave-x"><path d={wave} fill={color} opacity={0.9} /></g>
        ) : (
          <rect className={`fill-anim${state === 'discharging' ? ' drift' : ''}`} x={X} y={top} width={W} height={Y + H - top + 4}
            fill={color} opacity={0.9} />
        )}
      </g>
      <line x1={X - 14} x2={X + W + 14} y1={cutY} y2={cutY} stroke="var(--crit)" strokeWidth={2} strokeDasharray="5 4" />
      <text x={X + W / 2} y={Y + H / 2 + 12} textAnchor="middle" fontSize={34} fontWeight={700}
        fill={s > 55 ? '#fff' : 'var(--text)'} style={{ fontVariantNumeric: 'tabular-nums' }}>
        {soc == null ? '–' : `${Math.round(s)}%`}
      </text>
    </svg>
  )
}
