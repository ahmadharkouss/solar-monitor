import { BatteryChart } from '../charts/BatteryChart'
import { GridDayBar } from '../components/GridDayBar'
import { BatteryIcon, BoltIcon, SunIcon, TowerIcon, TowerOffIcon } from '../components/Icons'
import { PageHead } from '../components/PageHead'
import { RuntimeHero } from '../components/RuntimeHero'
import { LegendItems, Meter, Panel } from '../components/ui'
import { acCurrent, battState, battW, gridEvents, supplyOf } from '../lib/derive'
import { clock, dur, untilLabel, watts } from '../lib/format'
import { HouseScene } from '../visuals/HouseScene'
import type { PageCtx } from './context'

export function Overview({ live, reading: r, history, day, config, dayStart }: PageCtx) {
  const rated = config.inverter.rated_w
  const offGrid = r.mode === 'off_grid'
  const b = battW(r) ?? 0
  const bs = battState(r)
  const amps = acCurrent(r.load_w, r.ac_out_v)
  const events = day ? gridEvents(day.intervals) : []
  const proj = live.runtime.projection

  return (
    <>
      <PageHead title="Overview" live={live} />
      <div className="row">
        <Panel className="wide" title="Live power flow" sub={clock(r.ts)}>
          <HouseScene reading={r} ratedW={rated} />
        </Panel>
        <div className="narrow stack fill first-mobile"><RuntimeHero live={live} /></div>
      </div>

      <div className="row">
        <a className="tile quarter" href="#/load">
          <div className="tile-head"><span className="lbl">House load</span><span style={{ color: 'var(--load)', display: 'flex' }}><BoltIcon /></span></div>
          {supplyOf(r) !== 'motor' ? (
            <>
              <div className="big">{((r.load_w ?? 0) / 1000).toFixed(2)}<span className="unit">kW</span></div>
              <Meter pct={((r.load_w ?? 0) / rated) * 100} color="var(--load)" />
              <div className="small muted mono">{Math.round(((r.load_w ?? 0) / rated) * 100)}% of {rated / 1000} kW limit{amps != null && ` · ${amps.toFixed(1)} A`}</div>
            </>
          ) : (
            <>
              <div className="big" style={{ fontSize: 22 }}>Motor on</div>
              <div className="small muted">House runs on the motor line; not measured until the motor stops</div>
            </>
          )}
        </a>
        <a className="tile quarter" href="#/battery">
          <div className="tile-head"><span className="lbl">Battery</span><span style={{ color: 'var(--batt)', display: 'flex' }}><BatteryIcon /></span></div>
          <div className="big">{r.batt_soc ?? '–'}<span className="unit">%</span></div>
          <Meter pct={r.batt_soc ?? 0} color="var(--batt)" />
          <div className="small muted mono">{bs === 'charging' ? `Charging ${watts(b)}` : bs === 'discharging' ? `Discharging ${watts(-b)}` : 'Standby'}</div>
        </a>
        <a className="tile quarter" href="#/solar">
          <div className="tile-head"><span className="lbl">Solar</span><span style={{ color: 'var(--solar)', display: 'flex' }}><SunIcon /></span></div>
          <div className="big">{watts(r.pv_w).split(' ')[0]}<span className="unit">{watts(r.pv_w).split(' ')[1]}</span></div>
          <Meter pct={config.pv.est_array_w ? ((r.pv_w ?? 0) / config.pv.est_array_w) * 100 : 0} color="var(--solar)" />
          <div className="small muted mono">{r.pv_day_kwh != null ? `${r.pv_day_kwh.toFixed(2)} kWh today` : '–'}</div>
        </a>
        <a className="tile quarter" href="#/grid">
          <div className="tile-head"><span className="lbl">Grid</span>
            <span style={{ color: offGrid ? 'var(--off)' : supplyOf(r) === 'motor' ? 'var(--motor)' : 'var(--on)', display: 'flex' }}>{offGrid ? <TowerOffIcon /> : <TowerIcon />}</span></div>
          <div className="big">{offGrid ? 'Off' : supplyOf(r) === 'motor' ? 'Motor' : r.mode === 'grid' ? 'On' : '–'}</div>
          <div className="small muted mono">
            {live.grid.since ? `Since ${clock(live.grid.since)}` : ''}{day ? ` · ${day.outages} cut${day.outages === 1 ? '' : 's'} today` : ''}
          </div>
        </a>
      </div>

      <div className="row">
        <Panel className="wide" title="Today" sub={day ? `Grid off ${dur(day.off_grid_s + (day.motor_s ?? 0))}${day.motor_s ? ` (motor ${dur(day.motor_s)})` : ''} · ${day.outages} cut${day.outages === 1 ? '' : 's'}` : undefined}>
          {day && <GridDayBar intervals={day.intervals} dayStart={dayStart} now={live.now} />}
          <div className="panel-head" style={{ marginTop: 4 }}>
            <span className="lbl">Battery level</span>
            <span className="small muted mono">
              {r.batt_soc}% now{proj?.until ? `, reaches cut-off around ${untilLabel(proj.until, live.now)} on a usual day` : ''}
            </span>
          </div>
          <BatteryChart history={history.filter((h) => h.ts >= dayStart)} projection={proj} now={live.now} from={dayStart}
            cutoffSoc={live.battery.cutoff_soc} warnSoc={live.battery.warn_soc} height={180} />
          <LegendItems items={[
            { label: 'Battery', color: 'var(--batt)', kind: 'line' },
            { label: 'Projection', color: 'var(--batt)', kind: 'dash' },
            { label: 'Grid off', color: 'var(--off-soft)' },
            { label: 'Solar producing', color: 'var(--solar)' },
          ]} />
        </Panel>
        <Panel className="narrow" title="Grid events" sub="Today">
          {events.length === 0 ? <p className="note">No grid changes yet today.</p> : (
            <ul className="events">
              {events.map((e) => (
                <li key={`${e.ts}-${e.kind}`}>
                  <span className="t0">{clock(e.ts)}</span>
                  <span className="led" style={{ background: e.kind === 'lost' ? 'var(--off)' : e.kind === 'restored' ? 'var(--on)' : 'var(--muted)' }} />
                  <div className="stack" style={{ gap: 0, minWidth: 0 }}>
                    <span className="what">{e.title}</span>
                    <span className="detail">{e.detail}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  )
}
