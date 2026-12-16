// Isometric house with live, animated power flows.
// house-static.svg is the drawing (house, roof panels, tower, battery cabinet, inverter);
// everything that depends on the reading is drawn on top here.
import houseSvg from './house-static.svg?raw'
import type { Reading } from '../api/types'
import { IDLE_W, flowOf, flowSentence } from '../lib/derive'
import { watts } from '../lib/format'

const STATIC_INNER = houseSvg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '')

// Cable paths, in the direction power normally flows.
const CABLE = {
  grid: 'M92.2 69.0 L92.2 196.5 L214.3 276.0 L264.1 265.2 L264.1 239.7',   // tower -> inverter
  solar: 'M336.4 186.0 L322.9 204.3 L322.9 229.8 L269.3 209.7',          // roof -> inverter
  battery: 'M224.7 235.5 L233.7 240.8 L242.8 208.5 L257.1 216.8',        // battery -> inverter
  house: 'M277.9 228.8 L365.7 279.4 L375.3 274.5 L388.3 267.0',          // inverter -> house
}

// Battery cabinet charge bars, bottom to top.
const BARS = [
  '192.2,231.8 210.4,242.2 210.4,235.7 192.2,225.2',
  '192.2,222.2 210.4,232.7 210.4,226.1 192.2,215.6',
  '192.2,212.6 210.4,223.1 210.4,216.4 192.2,205.9',
  '192.2,202.9 210.4,213.4 210.4,206.8 192.2,196.3',
  '192.2,193.3 210.4,203.8 210.4,197.2 192.2,186.8',
]
const INVERTER_LED = '262.3,231.1 266.0,233.2 266.0,228.8 262.3,226.6'

/** Faster dots for more power: 1.4 s per cycle when idle-ish, 0.35 s at 4 kW+. */
function speed(w: number): string {
  return `${Math.max(0.35, Math.min(1.4, 1.4 - Math.abs(w) / 4000)).toFixed(2)}s`
}

function Cable({ d, active, color, w = 0, reverse = false, dashed = false, base = 'var(--line-strong)' }: {
  d: string; active: boolean; color: string; w?: number; reverse?: boolean; dashed?: boolean; base?: string
}) {
  return (
    <g>
      <path d={d} fill="none" stroke={active ? color : base} strokeOpacity={active ? 0.35 : 1} strokeWidth={4}
        strokeLinecap="round" strokeLinejoin="round" strokeDasharray={dashed ? '5 5' : undefined} />
      {active && (
        <path className={`flow${reverse ? ' rev' : ''}`} d={d} fill="none" stroke={color} strokeWidth={6}
          style={{ animationDuration: speed(w) }} />
      )}
    </g>
  )
}

function barColor(soc: number): string {
  return soc <= 20 ? 'var(--crit)' : soc <= 40 ? 'var(--warn)' : 'var(--on)'
}

function Card({ x, y, led, title, value, valueColor, sub }: {
  x: string; y: string; led: string; title: string; value: string; valueColor: string; sub?: string
}) {
  return (
    <div className="scene-card" style={{ left: x, top: y }}>
      <div className="h"><span className="led" style={{ background: led }} />{title}</div>
      <div className="v" style={{ color: valueColor }}>{value}</div>
      {sub && <div className="s">{sub}</div>}
    </div>
  )
}

export function HouseScene({ reading, ratedW }: { reading: Reading; ratedW: number }) {
  const f = flowOf(reading)
  const soc = reading.batt_soc ?? 0
  const lit = soc > 0 ? Math.max(1, Math.round(soc / 20)) : 0
  const pvOn = f.pv > IDLE_W
  const battOn = Math.abs(f.batt) > IDLE_W
  const houseOn = f.house != null && f.house > IDLE_W
  const motor = f.supply === 'motor'
  const acColor = motor ? 'var(--motor)' : 'var(--on)'
  const sentence = flowSentence(f)

  return (
    <>
      <div className="scene">
        <svg role="img" aria-label={sentence} viewBox="-10 -72 640 430">
          {/* sun: turns while the panels produce */}
          <g transform="translate(560 -28)" opacity={pvOn ? 1 : 0.25}>
            <g className={pvOn ? 'spin' : ''}>
              {Array.from({ length: 8 }, (_, i) => (
                <line key={i} x1={0} y1={-26} x2={0} y2={-34} stroke="var(--solar)" strokeWidth={3} strokeLinecap="round"
                  transform={`rotate(${i * 45})`} />
              ))}
            </g>
            <circle r={18} fill="var(--solar)" />
          </g>

          <g dangerouslySetInnerHTML={{ __html: STATIC_INNER }} />

          <Cable d={CABLE.grid} active={f.gridOn && f.gridToBattery > IDLE_W} w={f.gridToBattery} color={acColor}
            dashed={!f.gridOn} base={f.gridOn ? acColor : 'var(--line-strong)'} />
          <Cable d={CABLE.solar} active={pvOn} w={f.pv} color="var(--solar)" />
          <Cable d={CABLE.battery} active={battOn} w={f.batt} color="var(--batt)" reverse={f.batt > 0} />
          <Cable d={CABLE.house} active={houseOn} w={f.house ?? 0} color="var(--load)" />

          {BARS.map((pts, i) => (
            <polygon key={pts} points={pts} fill={i < lit ? barColor(soc) : 'var(--nodata)'}
              className={battOn && i === lit - 1 ? 'blink' : undefined} />
          ))}
          <polygon points={INVERTER_LED} fill="var(--on)" className="blink" />
        </svg>
        <Card x="24.7%" y="23.7%" led={f.gridOn ? acColor : 'var(--off)'} title="Grid / Motor"
          value={motor ? 'Motor on' : f.gridOn ? 'Grid on' : 'Off'} valueColor={motor ? 'var(--motor-ink)' : f.gridOn ? 'var(--on-ink)' : 'var(--off-ink)'}
          sub={reading.grid_v != null ? `${reading.grid_v.toFixed(0)} V` : undefined} />
        <Card x="70.3%" y="26%" led="var(--solar)" title="Solar" value={watts(f.pv)} valueColor="var(--solar-ink)"
          sub={reading.pv_day_kwh != null ? `${reading.pv_day_kwh.toFixed(2)} kWh today` : undefined} />
        <Card x="21.6%" y="74%" led="var(--batt)" title="Battery" value={`${soc}%`} valueColor="var(--batt-ink)"
          sub={f.batt > IDLE_W ? `+${watts(f.batt)} in` : f.batt < -IDLE_W ? `${watts(-f.batt)} out` : 'standby'} />
        <Card x="86.7%" y="74.9%" led="var(--load)" title="House"
          value={motor ? 'Motor line' : watts(f.house)} valueColor="var(--load-ink)"
          sub={motor ? 'not measured' : `${Math.round(((f.house ?? 0) / ratedW) * 100)}% of ${ratedW / 1000} kW`} />
      </div>
      <p className="note">{sentence}</p>
    </>
  )
}
