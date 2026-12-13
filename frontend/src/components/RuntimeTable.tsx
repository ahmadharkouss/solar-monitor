import type { Live, Runtime } from '../api/types'
import { hm, untilLabel, watts } from '../lib/format'

export function RuntimeTable({ live }: { live: Live }) {
  const rt = live.runtime
  const row = (name: string, note: string, r: Runtime | null) => (
    <tr key={name}>
      <th scope="row">{name}<div className="muted small">{note}</div></th>
      <td>{r ? watts(r.load_w) : '–'}</td>
      <td>{r ? hm(r.hours) : '–'}</td>
      <td>{r ? untilLabel(r.until, live.now) : '–'}</td>
    </tr>
  )
  const p = rt.projection
  return (
    <section className="card">
      <h2>How long the battery lasts</h2>
      <p className="muted small">
        From {live.battery.soc}% down to the inverter's {live.battery.cutoff_soc}% cut-off
        {live.battery.cutoff_soc_confirmed ? '' : ' (assumed)'}: {live.battery.usable_kwh} kWh usable.
        Solar not counted except in the hour-by-hour row.
      </p>
      <table className="table">
        <thead><tr><th /><th>Load</th><th>Lasts</th><th>Until</th></tr></thead>
        <tbody>
          {row('Current load', live.load.is_house_load ? 'right now' : 'grid on: not measured', rt.at_current_load)}
          {row('Last hour', 'average while on battery', rt.at_recent_load)}
          {row('Usual load', 'average of all time on battery, last 7 days', rt.at_typical_load)}
          <tr>
            <th scope="row">Hour by hour<div className="muted small">usual load and solar for each hour of day</div></th>
            <td>{p ? `avg ${watts(p.avg_load_w)}` : '–'}</td>
            <td>{p ? (p.beyond_max ? `> ${p.max_h} h` : hm(p.hours!)) : '–'}</td>
            <td>{p?.until ? untilLabel(p.until, live.now) : '–'}</td>
          </tr>
        </tbody>
      </table>
    </section>
  )
}
