// Pure helpers that turn API data into what the pages show.
import type { Interval, Live, Projection, Reading, Supply } from '../api/types'
import { clock, dur, untilLabel, watts } from './format'

export const IDLE_W = 20 // below this a flow counts as idle

/** Battery power, + charging / − discharging. */
export function battW(r: Reading): number | null {
  if (r.batt_w != null) return r.batt_w
  if (r.batt_v != null && r.batt_a != null) return r.batt_v * r.batt_a
  return null
}

export type BattState = 'charging' | 'discharging' | 'standby'

export function battState(r: Reading): BattState {
  const b = battW(r) ?? 0
  return b > IDLE_W ? 'charging' : b < -IDLE_W ? 'discharging' : 'standby'
}

/** Inverter AC output current (A) = load ÷ output voltage. */
export function acCurrent(loadW: number | null, volts: number | null): number | null {
  return loadW != null && volts ? loadW / volts : null
}

/** What feeds the AC input. Older rows without `supply` fall back to the mode. */
export function supplyOf(r: Reading | null | undefined): Supply {
  if (!r) return null
  if (r.supply !== undefined) return r.supply
  return r.mode === 'grid' ? 'grid' : r.mode === 'off_grid' ? 'off' : null
}

/** Short label for tooltips: grid on / motor on / grid off. */
export function supplyLabel(s: Supply): string | null {
  return s === 'grid' ? 'grid on' : s === 'motor' ? 'motor on' : s === 'off' ? 'grid off (solar / battery)' : null
}

export interface Flow {
  gridOn: boolean       // AC input present (grid or motor)
  supply: Supply
  pv: number
  batt: number          // signed, + charging
  house: number | null  // through the inverter; null while the motor runs (house on its own line)
  gridToBattery: number // battery charge the panels cannot explain (from the grid or the motor)
}

export function flowOf(r: Reading): Flow {
  const supply = supplyOf(r)
  const gridOn = r.mode === 'grid'
  const pv = Math.max(0, r.pv_w ?? 0)
  const batt = battW(r) ?? 0
  const house = supply === 'motor' ? null : Math.max(0, r.load_w ?? 0)
  // With AC on, solar runs the house first and then charges the battery.
  const pvLeft = Math.max(0, pv - (gridOn ? house ?? 0 : 0))
  return {
    gridOn,
    supply,
    pv,
    batt,
    house,
    gridToBattery: gridOn ? Math.max(0, batt - pvLeft) : 0,
  }
}

/** One-sentence description of where power is going right now. */
export function flowSentence(f: Flow): string {
  const solar = f.pv > IDLE_W ? `Solar making ${watts(f.pv)}` : 'No solar now'
  const batt = f.batt > IDLE_W ? `battery charging ${watts(f.batt)}`
    : f.batt < -IDLE_W ? `battery giving ${watts(-f.batt)}` : 'battery on standby'
  if (f.supply === 'motor') {
    const m = f.gridToBattery > IDLE_W ? ` The motor adds about ${watts(f.gridToBattery)} to the charge.` : ''
    return `Motor on: the house runs on the motor's own line, not through the inverter. ${solar}, ${batt}.${m}`
  }
  if (f.gridOn) {
    const house = f.house ?? 0
    const fromSolar = Math.min(house, f.pv)
    const g = f.gridToBattery > IDLE_W ? ` The grid adds about ${watts(f.gridToBattery)} to the charge.` : ''
    const split = house <= IDLE_W ? '' : fromSolar >= house - IDLE_W ? ', all from solar'
      : fromSolar > IDLE_W ? `: ${watts(fromSolar)} from solar, ${watts(house - fromSolar)} from the grid` : ', all from the grid'
    return `Grid on: the house runs through the inverter, using ${watts(house)}${split}. ${solar}, ${batt}.${g}`
  }
  return `Grid off: the house runs on the inverter, using ${watts(f.house)}. ${solar}, ${batt}.`
}

export interface GridEvent { ts: number; kind: 'lost' | 'restored' | 'gap'; title: string; detail: string }

/** Grid lost / restored events of the day, newest first. */
export function gridEvents(intervals: Interval[]): GridEvent[] {
  const out: GridEvent[] = []
  intervals.forEach((iv, i) => {
    const prev = intervals[i - 1]
    if (iv.state === 'off_grid') {
      const soc = iv.soc_start != null ? ` at ${iv.soc_start}%` : ''
      if (!prev) out.push({ ts: iv.start, kind: 'lost', title: 'Grid off at midnight', detail: `Cut carried over from yesterday, battery${soc}` })
      else if (prev.state === 'unknown') out.push({ ts: iv.start, kind: 'lost', title: 'Grid off', detail: `First reading after a gap, battery${soc}` })
      else if (prev.state === 'motor') out.push({ ts: iv.start, kind: 'lost', title: 'Motor stopped', detail: `After ${dur(prev.duration_s)}; house back on the inverter, battery${soc}` })
      else out.push({ ts: iv.start, kind: 'lost', title: 'Grid lost', detail: `House switched to battery${soc}` })
    } else if (iv.state === 'motor' && prev && prev.state !== 'unknown') {
      out.push({ ts: iv.start, kind: 'restored', title: 'Motor on', detail: `House moved to the motor line${prev.state === 'off_grid' ? ` after ${dur(prev.duration_s)} on solar / battery` : ''}; the motor charges the battery` })
    } else if (iv.state === 'grid' && (prev?.state === 'off_grid' || prev?.state === 'motor')) {
      const used = prev.state === 'off_grid' && prev.energy_kwh != null ? `, house used ${prev.energy_kwh.toFixed(2)} kWh` : ''
      out.push({ ts: iv.start, kind: 'restored', title: 'Grid restored', detail: `After ${dur(prev.duration_s)}${prev.state === 'motor' ? ' on the motor' : ''}${used}` })
    } else if (iv.state === 'unknown' && prev && iv.duration_s >= 1800) {
      out.push({ ts: iv.start, kind: 'gap', title: 'Data gap', detail: `No readings for ${dur(iv.duration_s)}` })
    }
  })
  return out.reverse()
}

export interface LoadStats {
  count: number
  avg: number | null
  peak: number | null
  peakTs: number | null
  highCount: number // samples above 80 % of the inverter rating
  energyKwh: number
}

/** Off-grid load statistics over readings (the house load is only measured off-grid). */
export function loadStats(rs: Reading[], ratedW: number, maxGapS = 1200): LoadStats {
  const off = rs.filter((r) => r.mode === 'off_grid' && r.load_w != null)
  if (!off.length) return { count: 0, avg: null, peak: null, peakTs: null, highCount: 0, energyKwh: 0 }
  const peakR = off.reduce((a, b) => ((b.load_w ?? 0) > (a.load_w ?? 0) ? b : a))
  let energy = 0
  rs.forEach((r, i) => {
    if (r.mode !== 'off_grid' || r.load_w == null) return
    const next = rs[i + 1]
    const span = next && next.ts - r.ts <= maxGapS ? next.ts - r.ts : 300
    energy += (r.load_w * span) / 3.6e6
  })
  return {
    count: off.length,
    avg: off.reduce((s, r) => s + (r.load_w ?? 0), 0) / off.length,
    peak: peakR.load_w,
    peakTs: peakR.ts,
    highCount: off.filter((r) => (r.load_w ?? 0) > 0.8 * ratedW).length,
    energyKwh: energy,
  }
}

/** "Grid off for 2 h 41 min" style status for the page headers. */
const SOURCE_MIN_W = 30 // below this a source counts as not supplying the house

/** What the house runs on while off-grid, from one reading: "solar", "battery", "solar + battery". */
export function offGridSource(r: Reading | null | undefined): string {
  const s = r ? houseSplit(r) : null
  if (!s) return 'on solar / battery'
  const solar = s.solar >= SOURCE_MIN_W
  const batt = s.battery >= SOURCE_MIN_W
  if (solar && batt) return 'on solar + battery'
  if (solar) return (battW(r!) ?? 0) > 50 ? 'on solar · charging battery' : 'on solar'
  if (batt) return 'on battery'
  return 'on inverter'
}

export function gridStatus(live: Live): { cls: 'on' | 'motor' | 'off' | 'unknown'; text: string } {
  const mode = live.grid.mode
  const since = live.grid.since
  const forTxt = since ? ` for ${dur(live.now - since)}` : ''
  if (mode === 'off_grid') return { cls: 'off', text: `Grid off${forTxt} · ${offGridSource(live.reading)}` }
  if (live.grid.supply === 'motor') return { cls: 'motor', text: `Motor on${forTxt} · house on the motor line` }
  if (mode === 'grid') return { cls: 'on', text: `Grid on${forTxt}` }
  return { cls: 'unknown', text: 'Grid state unknown' }
}

export function sinceLabel(live: Live): string {
  return live.grid.since ? `since ${clock(live.grid.since)}` : ''
}

/**
 * Where the house's power comes from while it runs through the inverter (null while the motor
 * runs: the house is then on the motor's own line). Same rules as the backend's energy split:
 * grid off, solar not going into the battery feeds the house and the battery covers the rest;
 * grid on, solar feeds the house first and the grid covers the rest.
 */
export function houseSplit(r: Reading): { solar: number; battery: number; grid: number } | null {
  const s = supplyOf(r)
  if (r.load_w == null || (s !== 'off' && s !== 'grid')) return null
  const load = Math.max(0, r.load_w)
  const pv = Math.max(0, r.pv_w ?? 0)
  if (s === 'grid') {
    const solar = Math.min(load, pv)
    return { solar, battery: 0, grid: load - solar }
  }
  const solar = Math.min(load, Math.max(0, pv - Math.max(0, battW(r) ?? 0)))
  return { solar, battery: load - solar, grid: 0 }
}


/** "1, 2, 3, 5" -> "01–03, 05" */
function hourRanges(hours: number[]): string {
  const out: string[] = []
  const pad = (h: number) => String(h).padStart(2, '0')
  for (let i = 0; i < hours.length; ) {
    let j = i
    while (j + 1 < hours.length && hours[j + 1] === hours[j] + 1) j++
    out.push(i === j ? pad(hours[i]) : `${pad(hours[i])}–${pad(hours[j])}`)
    i = j + 1
  }
  return out.join(', ')
}

/** What the "your usual day" estimate rests on: the sun, and how much data. */
export function projectionNotes(p: Projection | null | undefined, now: number): { sun: string | null; basis: string | null } {
  if (!p) return { sun: null, basis: null }
  const low = p.sun_low
  const sun = low && (p.until == null || low.ts < p.until)
    ? `Lowest about ${Math.round(low.soc)}% at ${untilLabel(low.ts, now)}, then the sun charges it. A cloudy day makes it much shorter.`
    : null
  const days = p.basis_days ?? 0
  const thin = p.thin_hours ?? []
  const basis = days >= 7 && thin.length === 0 ? null
    : `Based on ${days} day${days === 1 ? '' : 's'} of outage readings.${thin.length
      ? ` Hours seen on fewer than 2 days (${hourRanges(thin)}) lean on the overall average.` : ''}`
  return { sun, basis }
}
