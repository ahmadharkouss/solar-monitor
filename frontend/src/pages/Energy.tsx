// Energy: where it came from and where it went.
// Level 1 (always visible): a flow diagram for the chosen period. Level 2: Solar / Battery / House detail.
import { useState } from 'react'
import { DayBars } from '../charts/DayBars'
import { EnergyFlow, type FlowTotals } from '../charts/EnergyFlow'
import { DayPeriods } from '../components/DayPeriods'
import { SourceChart } from '../charts/SourceChart'
import { PageHead } from '../components/PageHead'
import { SplitBar } from '../components/SplitBar'
import { WastedInfo } from '../components/WastedInfo'
import { LegendItems, Note, Panel, Segmented, Stat } from '../components/ui'
import type { DayLite } from '../api/types'
import { houseSplit } from '../lib/derive'
import { clock, dur, hmShort, kwh, shortDay, w } from '../lib/format'
import type { PageCtx } from './context'

type Period = 'today' | 'week' | 'fortnight'
type Detail = 'solar' | 'battery' | 'house' | 'motor'

const PERIOD_DAYS: Record<Period, number> = { today: 1, week: 7, fortnight: 14 }
const fmtKwh = (v: number) => `${v.toFixed(2)} kWh`
const tickKwh = (v: number) => `${v}`
const sum = (ds: DayLite[], f: (d: DayLite) => number) => ds.reduce((s, d) => s + f(d), 0)
const pct = (v: number, of: number) => (of > 0 ? `${Math.round((v / of) * 100)}%` : '–')

// House energy through the inverter, any time: during cuts plus while the grid is on.
const houseSolar = (d: DayLite) => d.energy.house_from_solar_kwh + (d.energy.house_ac_from_solar_kwh ?? 0)
const houseGrid = (d: DayLite) => d.energy.house_from_grid_kwh ?? 0
const houseAll = (d: DayLite) => d.energy.house_kwh + (d.energy.house_ac_kwh ?? 0)

function totalsOf(ds: DayLite[], capacityKwh: number): FlowTotals {
  return {
    solarMade: sum(ds, (d) => d.energy.solar_kwh),
    solarWasted: sum(ds, (d) => d.solar_wasted_kwh),
    solarToHouse: sum(ds, houseSolar),
    solarToBattery: sum(ds, (d) => d.energy.charged_from_solar_kwh),
    gridToBattery: sum(ds, (d) => d.energy.charged_from_grid_kwh),
    gridToHouse: sum(ds, houseGrid),
    motorToBattery: sum(ds, (d) => d.energy.charged_from_motor_kwh ?? 0),
    motorToHouse: sum(ds, (d) => d.energy.house_from_motor_kwh ?? 0),
    batteryToHouse: sum(ds, (d) => d.energy.house_from_battery_kwh),
    discharged: sum(ds, (d) => d.energy.discharged_kwh),
    battChange: sum(ds, (d) => d.batt_soc_start != null && d.batt_soc_end != null
      ? ((d.batt_soc_end - d.batt_soc_start) / 100) * capacityKwh : 0),
  }
}

export function Energy({ live, reading, history, today, day, days, dayStart }: PageCtx) {
  const [period, setPeriod] = useState<Period>('today')
  const [detail, setDetail] = useState<Detail>('solar')
  const all = (days ?? []).filter((d) => d.samples > 0)
  const chosen = all.slice(-PERIOD_DAYS[period])
  const t = totalsOf(chosen, live.battery.capacity_kwh)
  const offS = sum(chosen, (d) => d.off_grid_s)
  const house = t.solarToHouse + t.batteryToHouse + t.gridToHouse + t.motorToHouse
  const charged = t.solarToBattery + t.gridToBattery + t.motorToBattery
  const acIn = t.gridToBattery + t.gridToHouse + t.motorToBattery + t.motorToHouse
  const inverterS = sum(chosen, (d) => d.off_grid_s + d.grid_on_s)
  const motorS = sum(chosen, (d) => d.motor_s ?? 0)
  const motorRuns = sum(chosen, (d) => d.motor_runs ?? 0)
  const todayMotor = (day?.intervals ?? []).filter((iv) => iv.state === 'motor').reverse()
  const solarOther = Math.max(0, t.solarMade - t.solarToHouse - t.solarToBattery)
  const battLoss = Math.max(0, t.discharged - t.batteryToHouse)
  const storeLoss = Math.max(0, charged + Math.max(0, -t.battChange) - t.discharged - Math.max(0, t.battChange))
  const label = period === 'today' ? 'today' : `last ${chosen.length} day${chosen.length === 1 ? '' : 's'}`
  const fortnight = days ?? []
  const dayLabel = (d: DayLite) => (fortnight.length > 7 ? shortDay(d.date).split(' ')[1] : shortDay(d.date))
  const empty = (d: DayLite) => (d.samples === 0 ? 'No data yet' : undefined)
  const now = houseSplit(reading)

  return (
    <>
      <PageHead title="Energy" live={live} />

      <Panel title="Where the energy went" sub={label}
        action={<Segmented label="Period" value={period} onChange={setPeriod}
          options={[['today', 'Today'], ['week', '7 days'], ['fortnight', '14 days']]} />}>
        <EnergyFlow totals={t} />
        {motorS === 0 && <p className="note" style={{ marginTop: -4 }}>
          <span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 2, background: 'var(--motor)', marginRight: 6 }} />
          Motor: not run {label}, so it isn't in the flow. See the Motor tab below.
        </p>}
        <div className="stats">
          <Stat label="Solar made" value={kwh(t.solarMade)} sub={t.solarWasted > 0 ? `+ ≈ ${kwh(t.solarWasted)} wasted` : undefined} />
          <Stat label="From grid / motor" value={kwh(acIn)} sub={`grid ${kwh(t.gridToBattery + t.gridToHouse)} · motor ${kwh(t.motorToBattery + t.motorToHouse)}`} />
          <Stat label="Battery charged" value={kwh(charged)} sub={`${pct(t.solarToBattery, charged)} from solar`} />
          <Stat label="House" value={kwh(house)} sub={`${pct(t.solarToHouse, house)} solar · ${pct(t.batteryToHouse, house)} battery · ${pct(t.gridToHouse, house)} grid`} />
        </div>
        <Note>
          House = what ran through the inverter: during cuts, and while the grid is on (the automatic switch keeps the house
          on the inverter, which uses solar first). While the motor runs, the house is on the motor's own line, so that use
          isn't in this picture{motorS > 0 ? ` (motor on ${dur(motorS)})` : ''}. Dashed: estimates (wasted solar) or the
          battery's own store. Losses are what the inverter uses converting power.
        </Note>
      </Panel>

      <Panel title="Details" sub={label}
        action={<Segmented label="Detail" value={detail} onChange={setDetail}
          options={[['solar', 'Solar'], ['battery', 'Battery'], ['house', 'House'], ['motor', 'Motor']]} />}>
        {detail === 'solar' && (
          <div className="stack fade-in" key="solar">
            <div className="stats">
              <Stat label="Made" value={kwh(t.solarMade)} />
              <Stat label="Powered the house" value={kwh(t.solarToHouse)} sub={`${pct(t.solarToHouse, t.solarMade)} of the solar`} />
              <Stat label="Charged the battery" value={kwh(t.solarToBattery)} sub={`${pct(t.solarToBattery, t.solarMade)} of the solar`} />
              <Stat label="Losses" value={kwh(solarOther)} sub={`${pct(solarOther, t.solarMade)} of the solar`} />
              <Stat label="Wasted (estimate)" value={`≈ ${kwh(t.solarWasted)}`} sub={`held back ${dur(sum(chosen, (d) => d.solar_held_back_s))}`} />
            </div>
            <DayBars fmt={fmtKwh} tick={tickKwh} total="Made"
              rows={fortnight.map((d) => ({
                label: dayLabel(d), house: d.energy.house_from_solar_kwh, battery: d.energy.charged_from_solar_kwh,
                losses: Math.max(0, d.energy.solar_kwh - d.energy.house_from_solar_kwh - d.energy.charged_from_solar_kwh),
                wasted: d.solar_wasted_kwh, empty: empty(d),
              }))}
              series={[
                { key: 'house', label: 'To the house', color: 'var(--load)' },
                { key: 'battery', label: 'Into the battery', color: 'var(--batt)' },
                { key: 'losses', label: 'Losses', color: 'var(--line-strong)' },
                { key: 'wasted', label: 'Wasted, not made (estimate)', color: 'var(--solar)', ghost: true },
              ]} />
            <LegendItems items={[
              { label: 'To the house', color: 'var(--load)' }, { label: 'Into the battery', color: 'var(--batt)' },
              { label: 'Losses', color: 'var(--line-strong)' }, { label: 'Wasted: could have made, not made (estimate)', color: 'var(--solar)', kind: 'dash' },
            ]} />
            <Note>Last 14 days. Solid = made. Dashed = wasted (not made).</Note>
            <WastedInfo />
          </div>
        )}

        {detail === 'battery' && (
          <div className="stack fade-in" key="battery">
            <div className="stats">
              <Stat label="Charged from solar" value={kwh(t.solarToBattery)} sub={`${pct(t.solarToBattery, charged)} of the charge`} />
              <Stat label="Charged from grid" value={kwh(t.gridToBattery)} sub={`${pct(t.gridToBattery, charged)} of the charge`} />
              <Stat label="Charged from motor" value={kwh(t.motorToBattery)} sub={`${pct(t.motorToBattery, charged)} of the charge`} />
              <Stat label="Gave to the house" value={kwh(t.batteryToHouse)} sub={`during ${dur(offS)} of cuts`} />
              <Stat label="Lost converting" value={kwh(battLoss)} sub="battery DC → house AC" />
              <Stat label="Lost charging" value={kwh(storeLoss)} sub={`charged in but not stored · ${t.battChange >= 0 ? '+' : '−'}${kwh(Math.abs(t.battChange))} in the battery`} />
              <Stat label="Cycles" value={(t.discharged / live.battery.capacity_kwh).toFixed(2)} sub={`${kwh(t.discharged)} out of ${live.battery.capacity_kwh} kWh`} />
            </div>
            <DayBars fmt={fmtKwh} tick={tickKwh} signed
              rows={fortnight.map((d) => ({
                label: dayLabel(d), solar: d.energy.charged_from_solar_kwh, grid: d.energy.charged_from_grid_kwh,
                motor: d.energy.charged_from_motor_kwh ?? 0, out: -d.energy.discharged_kwh, empty: empty(d),
              }))}
              series={[
                { key: 'solar', label: 'In from solar', color: 'var(--solar)' },
                { key: 'grid', label: 'In from grid', color: 'var(--on)' },
                { key: 'motor', label: 'In from motor', color: 'var(--motor)' },
                { key: 'out', label: 'Out to the house', color: 'var(--batt)' },
              ]} />
            <LegendItems items={[
              { label: 'In from solar (up)', color: 'var(--solar)' }, { label: 'In from grid (up)', color: 'var(--on)' },
              { label: 'In from motor (up)', color: 'var(--motor)' },
              { label: 'Out to the house (down)', color: 'var(--batt)' },
            ]} />
            <Note>Last 14 days. A cycle is one full battery's worth of discharge; LiFePO4 packs are usually rated for thousands.</Note>
          </div>
        )}

        {detail === 'house' && (
          <div className="stack fade-in" key="house">
            <div className="row">
              <div className="stat third">
                <span className="lbl">Right now</span>
                {now ? (
                  <>
                    <span className="v">{w(now.solar + now.battery + now.grid)}</span>
                    {now.grid > 0
                      ? <SplitBar a={now.solar} b={now.grid} aLabel="solar" bLabel="grid" aColor="var(--solar)" bColor="var(--on)" fmt={w} />
                      : <SplitBar a={now.solar} b={now.battery} aLabel="solar" bLabel="battery" aColor="var(--solar)" bColor="var(--batt)" fmt={w} />}
                  </>
                ) : <span className="s">Motor on: the house runs on the motor's own line, not on the inverter.</span>}
              </div>
              <div className="stat third">
                <span className="lbl">House, {label}</span>
                <span className="v">{kwh(house)}</span>
                <span className="s">{kwh(t.solarToHouse)} solar · {kwh(t.batteryToHouse)} battery · {kwh(t.gridToHouse)} grid</span>
              </div>
              <div className="stat third">
                <span className="lbl">Time on the inverter</span>
                <span className="v">{dur(inverterS)}</span>
                <span className="s">{dur(offS)} in cuts, average {offS > 0 ? w((sum(chosen, (d) => d.energy.house_kwh) * 3.6e6) / offS) : '–'}</span>
              </div>
            </div>
            <span className="lbl">Today, what the house ran on</span>
            <SourceChart history={history} from={dayStart} to={dayStart + 86400} />
            <LegendItems items={[
              { label: 'Solar, straight to the house', color: 'var(--solar)' },
              { label: 'From the battery', color: 'var(--batt)' },
              { label: 'From the grid', color: 'var(--on)' },
              { label: 'Motor on: house on its own line, not measured', color: 'var(--motor-soft)' },
            ]} />
            <span className="lbl">Per day, last 14 days</span>
            <DayBars fmt={fmtKwh} tick={tickKwh}
              rows={fortnight.map((d) => ({
                label: dayLabel(d), solar: houseSolar(d), battery: d.energy.house_from_battery_kwh, grid: houseGrid(d),
                empty: empty(d),
              }))}
              series={[
                { key: 'grid', label: 'From grid', color: 'var(--on)' },
                { key: 'battery', label: 'From battery', color: 'var(--batt)' },
                { key: 'solar', label: 'From solar', color: 'var(--solar)' },
              ]} />
            <div className="table-wrap">
              <table className="t">
                <thead><tr><th>Day</th><th className="r">House used</th><th className="r">From solar</th><th className="r">From battery</th><th className="r">From grid</th><th className="r">Motor on</th></tr></thead>
                <tbody>
                  {[...fortnight].reverse().slice(0, 7).map((d) => (
                    <tr key={d.date}>
                      <td>{shortDay(d.date)}{d.date === today && ' (today)'}</td>
                      {d.samples === 0 ? <td className="r muted" colSpan={5}>no data</td> : (
                        <>
                          <td className="r">{kwh(houseAll(d))}</td>
                          <td className="r">{kwh(houseSolar(d))}</td>
                          <td className="r">{kwh(d.energy.house_from_battery_kwh)}</td>
                          <td className="r">{kwh(houseGrid(d))}</td>
                          <td className="r">{d.motor_s ? dur(d.motor_s) : '–'}</td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Note>What runs through the inverter. While the motor runs, the house is on the motor's own line and isn't measured.</Note>
          </div>
        )}

        {detail === 'motor' && (
          <div className="stack fade-in" key="motor">
            <div className="stats">
              <Stat label="Motor on" value={dur(motorS)} sub={`${motorRuns} run${motorRuns === 1 ? '' : 's'}`} />
              <Stat label="Charged the battery" value={kwh(t.motorToBattery)} sub={`${pct(t.motorToBattery, charged)} of all charging`} />
              <Stat label="Average charging" value={motorS > 0 ? w((t.motorToBattery * 3.6e6) / motorS) : '–'} sub="while the motor ran" />
              <Stat label="House on the motor" value="not measured" sub="the house is on the motor's own line" />
            </div>
            {todayMotor.length > 0 && (
              <div className="table-wrap">
                <table className="t">
                  <thead><tr><th>Today's runs</th><th>Duration</th><th>Battery</th></tr></thead>
                  <tbody>
                    {todayMotor.map((iv) => (
                      <tr key={iv.start}>
                        <td>{clock(iv.start)} – {clock(iv.end)}</td>
                        <td>{dur(iv.duration_s)}</td>
                        <td>{iv.soc_start ?? '–'}% → {iv.soc_end ?? '–'}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <span className="lbl">Per day, last 14 days</span>
            <DayBars fmt={(h) => hmShort(h * 3600)} tick={(h) => `${h} h`}
              rows={fortnight.map((d) => ({
                label: dayLabel(d), hours: (d.motor_s ?? 0) / 3600,
                empty: empty(d) ?? (!d.motor_s ? 'Motor not run' : undefined),
              }))}
              series={[{ key: 'hours', label: 'Motor on', color: 'var(--motor)' }]} />
            <div className="table-wrap">
              <table className="t">
                <thead><tr><th>Day</th><th className="r">Motor on</th><th className="r">Runs</th><th className="r">Into the battery</th></tr></thead>
                <tbody>
                  {[...fortnight].reverse().slice(0, 7).map((d) => (
                    <tr key={d.date}>
                      <td>{shortDay(d.date)}{d.date === today && ' (today)'}</td>
                      {d.samples === 0 ? <td className="r muted" colSpan={3}>no data</td> : !d.motor_s ? <td className="r muted" colSpan={3}>not run</td> : (
                        <>
                          <td className="r">{dur(d.motor_s)}</td>
                          <td className="r">{d.motor_runs ?? 0}</td>
                          <td className="r">{kwh(d.energy.charged_from_motor_kwh ?? 0)}</td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Note>
              The motor is told apart from the grid by its frequency: it runs fast (about 51.5–52.8 Hz, the grid about 49.3 Hz).
              While it runs, the house moves to the motor's own line and the inverter only charges the battery, so the panels
              are held back once the battery is full.
            </Note>
          </div>
        )}
      </Panel>

      <DayPeriods days={days} today={today} />

      <Note>
        Estimates from 5-minute inverter readings. Solar feeds the house first; the battery (grid off) or the grid (grid on)
        covers the rest. Battery charge the panels can't explain came from the grid or the motor, told apart by the input
        frequency (the motor runs fast). {all[0] && `Readings start ${shortDay(all[0].date)}.`}
      </Note>
    </>
  )
}
