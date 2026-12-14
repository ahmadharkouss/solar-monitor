import { DayBars } from '../charts/DayBars'
import { SourceChart } from '../charts/SourceChart'
import { SplitBar } from '../components/SplitBar'
import { PageHead } from '../components/PageHead'
import { LegendItems, Note, Panel, Stat } from '../components/ui'
import type { DayLite } from '../api/types'
import { houseSplit } from '../lib/derive'
import { dur, kwh, shortDay, w } from '../lib/format'
import type { PageCtx } from './context'

const fmtKwh = (v: number) => `${v.toFixed(2)} kWh`
const sum = (ds: DayLite[], f: (d: DayLite) => number) => ds.reduce((s, d) => s + f(d), 0)

export function Energy({ live, reading, history, today, days, dayStart }: PageCtx) {
  const all = days ?? []
  const withData = all.filter((d) => d.samples > 0)
  const week = all.slice(-7)
  const weekData = week.filter((d) => d.samples > 0)
  const cutDays = weekData.filter((d) => d.off_grid_s > 0)
  const t = all.find((d) => d.date === today)
  const weekHouse = sum(weekData, (d) => d.energy.house_kwh)
  const best = weekData.reduce<DayLite | null>((a, d) => (d.energy.house_kwh > (a?.energy.house_kwh ?? 0) ? d : a), null)
  const charged = sum(weekData, (d) => d.energy.charged_kwh)
  const chSolar = sum(weekData, (d) => d.energy.charged_from_solar_kwh)
  const chGrid = sum(weekData, (d) => d.energy.charged_from_grid_kwh)
  const pct = (v: number) => (charged > 0 ? ` · ${Math.round((v / charged) * 100)}%` : '')
  const firstDate = withData[0]?.date
  const now = houseSplit(reading)
  const fmtK = (v: number) => kwh(v)
  const solarMade = t?.pv_kwh ?? null
  const solarToHouse = t?.energy.house_from_solar_kwh ?? 0
  const solarToBatt = t?.energy.charged_from_solar_kwh ?? 0
  const solarOther = solarMade != null ? Math.max(0, solarMade - solarToHouse - solarToBatt) : null

  return (
    <>
      <PageHead title="Energy" live={live} />
      <div className="row">
        <div className="tile quarter"><Stat label="Today so far" value={kwh(t?.energy.house_kwh)} sub={t ? `house use over ${dur(t.off_grid_s)} of cuts` : undefined} /></div>
        <div className="tile quarter"><Stat label="Last 7 days" value={kwh(weekHouse)} sub={`${weekData.length} day${weekData.length === 1 ? '' : 's'} with readings`} /></div>
        <div className="tile quarter"><Stat label="Average per day with cuts" value={kwh(cutDays.length ? weekHouse / cutDays.length : null)} sub={`${cutDays.length} of ${weekData.length} days had cuts`} /></div>
        <div className="tile quarter"><Stat label="Highest day" value={kwh(best?.energy.house_kwh)} sub={best ? `${shortDay(best.date)} · ${dur(best.off_grid_s)} on inverter` : undefined} /></div>
      </div>

      <Panel title="Solar direct vs battery" sub="what the house runs on during cuts">
        <div className="row">
          <div className="stat third">
            <span className="lbl">Right now</span>
            {now ? (
              <>
                <span className="v">{w(now.solar + now.battery)}</span>
                <SplitBar a={now.solar} b={now.battery} aLabel="solar" bLabel="battery" aColor="var(--solar)" bColor="var(--batt)" fmt={w} />
              </>
            ) : <span className="s">Grid on: the house isn't on the inverter, so nothing is drawn from solar or battery for it.</span>}
          </div>
          <div className="stat third">
            <span className="lbl">Today</span>
            <span className="v">{kwh(t?.energy.house_kwh)}</span>
            <SplitBar a={solarToHouse} b={t?.energy.house_from_battery_kwh ?? 0} aLabel="solar" bLabel="battery"
              aColor="var(--solar)" bColor="var(--batt)" fmt={fmtK} />
          </div>
          <div className="stat third">
            <span className="lbl">Last 7 days</span>
            <span className="v">{kwh(weekHouse)}</span>
            <SplitBar a={sum(weekData, (d) => d.energy.house_from_solar_kwh)} b={sum(weekData, (d) => d.energy.house_from_battery_kwh)}
              aLabel="solar" bLabel="battery" aColor="var(--solar)" bColor="var(--batt)" fmt={fmtK} />
          </div>
        </div>
        <SourceChart history={history} from={dayStart} to={dayStart + 86400} />
        <LegendItems items={[
          { label: 'Solar, straight to the house', color: 'var(--solar)' },
          { label: 'From the battery', color: 'var(--batt)' },
          { label: 'Grid on, house not on the inverter', color: 'var(--on-soft)' },
        ]} />
        <div className="stats">
          <Stat label="Solar made today" value={kwh(solarMade)} />
          <Stat label="Straight to the house" value={kwh(solarToHouse)} sub={solarMade ? `${Math.round((solarToHouse / solarMade) * 100)}% of the solar` : undefined} />
          <Stat label="Into the battery" value={kwh(solarToBatt)} sub={solarMade ? `${Math.round((solarToBatt / solarMade) * 100)}% of the solar` : undefined} />
          <Stat label="Wasted (estimate)" value={t ? `≈ ${kwh(t.solar_wasted_kwh)}` : '–'} sub={t ? `panels held back ${dur(t.solar_held_back_s)}` : undefined} />
          <Stat label="Not accounted" value={kwh(solarOther)} sub="inverter losses and rounding" />
        </div>
      </Panel>

      <Panel title="Energy delivered to the house" sub="per day, last 14 days · inverter output">
        <DayBars fmt={fmtKwh} tick={(v) => `${v}`}
          rows={all.map((d) => ({
            label: shortDay(d.date),
            solar: d.energy.house_from_solar_kwh, battery: d.energy.house_from_battery_kwh,
            empty: d.samples === 0 ? 'No data yet' : d.off_grid_s === 0 ? 'No cut: the inverter supplied nothing to the house' : undefined,
          }))}
          series={[
            { key: 'battery', label: 'From battery', color: 'var(--batt)' },
            { key: 'solar', label: 'From solar', color: 'var(--solar)' },
          ]} />
        <LegendItems items={[{ label: 'From battery', color: 'var(--batt)' }, { label: 'From solar', color: 'var(--solar)' }]} />
      </Panel>

      <div className="row">
        <Panel className="wide" title="Daily breakdown" sub="last 7 days, newest first">
          <div className="table-wrap">
            <table className="t">
              <thead><tr><th>Day</th><th className="r">To house</th><th className="r">From solar</th><th className="r">From battery</th><th className="r">Time on inverter</th></tr></thead>
              <tbody>
                {[...week].reverse().map((d) => (
                  <tr key={d.date}>
                    <td>{shortDay(d.date)}{d.date === today && ' (today)'}</td>
                    {d.samples === 0 ? <td className="r muted" colSpan={4}>no data</td>
                      : d.off_grid_s === 0 ? <td className="r muted" colSpan={4}>no cut</td> : (
                        <>
                          <td className="r">{kwh(d.energy.house_kwh)}</td>
                          <td className="r">{kwh(d.energy.house_from_solar_kwh)}</td>
                          <td className="r">{kwh(d.energy.house_from_battery_kwh)}</td>
                          <td className="r">{dur(d.off_grid_s)}</td>
                        </>
                      )}
                  </tr>
                ))}
              </tbody>
              <tfoot><tr>
                <td>Total</td>
                <td className="r">{kwh(weekHouse)}</td>
                <td className="r">{kwh(sum(weekData, (d) => d.energy.house_from_solar_kwh))}</td>
                <td className="r">{kwh(sum(weekData, (d) => d.energy.house_from_battery_kwh))}</td>
                <td className="r">{dur(sum(weekData, (d) => d.off_grid_s))}</td>
              </tr></tfoot>
            </table>
          </div>
        </Panel>
        <Panel className="narrow" title="Energy into the battery" sub="last 7 days">
          <div className="stats">
            <Stat label="Charged" value={kwh(charged)} />
            <Stat label="From solar" value={kwh(chSolar)} sub={pct(chSolar).replace(' · ', '') || undefined} />
            <Stat label="From grid" value={kwh(chGrid)} sub={pct(chGrid).replace(' · ', '') || undefined} />
          </div>
          <DayBars fmt={fmtKwh} tick={(v) => `${v}`} height={180}
            rows={week.map((d) => ({
              label: shortDay(d.date).split(' ')[0], solar: d.energy.charged_from_solar_kwh, grid: d.energy.charged_from_grid_kwh,
              empty: d.samples === 0 ? 'No data yet' : undefined,
            }))}
            series={[{ key: 'solar', label: 'From solar', color: 'var(--solar)' }, { key: 'grid', label: 'From grid', color: 'var(--on)' }]} />
          <LegendItems items={[{ label: 'From solar', color: 'var(--solar)' }, { label: 'From grid', color: 'var(--on)' }]} />
        </Panel>
      </div>

      <Note>
        Estimates from 5-minute inverter readings. The inverter only feeds the house during cuts, so this is the house's use
        during cuts, not its whole consumption. Solar feeds the house first (solar not going into the battery); the
        battery covers the rest. While charging on grid, whatever the panels can't explain counts as grid.
        {firstDate && ` Readings start ${shortDay(firstDate)}.`}
      </Note>
    </>
  )
}
