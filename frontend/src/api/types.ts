// Response shapes of the backend API (backend/src/solar_monitor/services/dashboard.py).

export type Mode = 'grid' | 'off_grid' | null

export interface Reading {
  ts: number
  pv_w: number | null
  pv_v: number | null
  pv_day_kwh: number | null
  load_w: number | null
  load_va: number | null
  ac_out_v: number | null
  ac_out_hz: number | null
  batt_soc: number | null
  batt_v: number | null
  batt_a: number | null
  batt_w: number | null
  grid_v: number | null
  inverter_mode: string | null
  mode: Mode
}

export interface Runtime {
  load_w: number
  hours: number
  until: number
}

export interface Projection {
  hours: number | null
  until: number | null
  beyond_max: boolean
  max_h?: number
  avg_load_w: number
  points: { ts: number; soc: number }[]
}

export interface Live {
  now: number
  timezone: string
  reading: Reading | null
  age_s: number
  stale: boolean
  battery: {
    capacity_kwh: number
    cutoff_soc: number
    cutoff_soc_confirmed: boolean
    inverter_efficiency: number
    soc: number | null
    stored_kwh: number | null
    usable_kwh: number | null
  }
  load: { now_w: number | null; is_house_load: boolean; recent_avg_w: number | null; typical_w: number | null }
  runtime: {
    at_current_load: Runtime | null
    at_recent_load: Runtime | null
    at_typical_load: Runtime | null
    projection: Projection | null
  }
  grid: { mode: Mode; since: number | null }
}

export interface Interval {
  state: 'grid' | 'off_grid' | 'unknown'
  start: number
  end: number
  duration_s: number
  soc_start?: number
  soc_end?: number
  avg_load_w?: number
  energy_kwh?: number
}

export interface DaySummary {
  date: string
  samples: number
  pv_kwh: number | null
  batt_soc_min: number | null
  batt_soc_max: number | null
  grid_on_s: number
  off_grid_s: number
  unknown_s: number
  outages: number
  longest_outage_s: number
  offgrid_energy_kwh: number
  offgrid_avg_load_w: number | null
  offgrid_peak_load_w: number | null
  intervals: Interval[]
}
