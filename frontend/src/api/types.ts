// Response shapes of the backend API (backend/src/solar_monitor/services/dashboard.py).

export type DayPeriod = 'morning' | 'afternoon' | 'evening' | 'night'

export type Mode = 'grid' | 'off_grid' | null
/** What feeds the inverter's AC input: the grid, the generator (motor), or nothing. */
export type Supply = 'grid' | 'motor' | 'off' | null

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
  grid_hz?: number | null
  inverter_mode: string | null
  mode: Mode
  supply?: Supply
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
  /** Lowest point before the sun starts charging the battery again. */
  sun_low?: { ts: number; soc: number } | null
  basis_days?: number
  /** Local hours with off-grid readings from fewer than 2 days. */
  thin_hours?: number[]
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
    warn_soc: number | null // inverter's low-battery alarm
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
  grid: { mode: Mode; supply?: Supply; since: number | null }
}

export interface Interval {
  state: 'grid' | 'motor' | 'off_grid' | 'unknown'
  start: number
  end: number
  duration_s: number
  soc_start?: number
  soc_end?: number
  avg_load_w?: number
  energy_kwh?: number
}

export interface Energy {
  solar_kwh: number // panel output over the readings (same span as the splits below)
  house_kwh: number // during cuts (grid off)
  house_from_battery_kwh: number
  house_from_solar_kwh: number
  // while the grid or the motor is on: what runs through the inverter
  house_ac_kwh?: number
  house_ac_from_solar_kwh?: number
  house_from_grid_kwh?: number
  house_from_motor_kwh?: number
  charged_kwh: number
  charged_from_solar_kwh: number
  charged_from_grid_kwh: number
  charged_from_motor_kwh?: number
  discharged_kwh: number
}

/** /api/summary/days entries; /api/summary/day adds intervals and runtime. */
export interface DayLite {
  date: string
  samples: number
  first_ts: number | null
  pv_kwh: number | null
  pv_peak_w: number | null
  pv_peak_ts: number | null
  batt_soc_min: number | null
  batt_soc_max: number | null
  batt_soc_start: number | null // first reading of the day
  batt_soc_end: number | null // last reading of the day
  grid_on_s: number
  motor_s?: number
  motor_runs?: number
  off_grid_s: number
  unknown_s: number
  outages: number
  longest_outage_s: number
  offgrid_energy_kwh: number
  offgrid_avg_load_w: number | null
  offgrid_peak_load_w: number | null
  offgrid_peak_ts: number | null
  offgrid_high_load_samples: number
  energy: Energy
  solar_wasted_kwh: number   // estimate: what the panels could have made while held back
  solar_held_back_s: number
  /** House energy and measured time per period of the local day (not while the motor runs). */
  house_by_period?: Record<DayPeriod, { kwh: number; s: number }>
}

export interface DaySummary extends DayLite {
  intervals: Interval[]
}

export interface SystemConfig {
  timezone: string
  poll_interval_s: number
  battery: {
    model: string
    chemistry: string
    count: number
    capacity_kwh: number
    capacity_ah: number
    nominal_v: number
    cutoff_soc: number
    cutoff_soc_confirmed: boolean
    warn_soc: number | null // inverter's low-battery alarm
  }
  inverter: { model: string; rated_w: number; efficiency: number; mppt_v_max: number | null }
  pv: { panel_count: number; est_panel_w: number | null; est_array_w: number | null; typical_v: number | null }
  grid_on_min_v: number
  motor_min_hz?: number | null
  /** Latest settings the inverter reported to the cloud; read-only. */
  inverter_settings?: { values: Record<string, string>; ts: number } | null
  /** What the readings show over the last `days` days. */
  observed?: {
    days: number
    max_charge: { a: number; w: number | null; ts: number; supply: Supply } | null
    grid_on_load_w: number | null
    grid_on_loaded_share: number | null
  }
}
