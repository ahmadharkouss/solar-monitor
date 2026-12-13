import type { Live, Reading } from '../api/types'
import { BatteryChart } from '../charts/BatteryChart'
import { PowerChart } from '../charts/PowerChart'
import { Legend } from './Legend'

export function HistoryCharts({ live, history, from }: { live: Live; history: Reading[]; from: number }) {
  return (
    <>
      <section className="card">
        <h2>Battery, last 24 h and projection</h2>
        <Legend items={[
          { label: 'Battery %', kind: 'line', color: 'var(--series-1)' },
          { label: 'Projected if grid stays off', kind: 'dash', color: 'var(--series-1)' },
          { label: 'Grid off', kind: 'wash', color: 'var(--offgrid-wash-key)' },
        ]} />
        <BatteryChart history={history} projection={live.runtime.projection} now={live.now} from={from}
          cutoffSoc={live.battery.cutoff_soc} />
      </section>
      <section className="card">
        <h2>House load and solar, last 24 h</h2>
        <Legend items={[
          { label: 'House load (measured only when grid is off)', kind: 'line', color: 'var(--series-1)' },
          { label: 'Solar', kind: 'line', color: 'var(--series-2)' },
          { label: 'Grid off', kind: 'wash', color: 'var(--offgrid-wash-key)' },
        ]} />
        <PowerChart history={history} now={live.now} from={from} />
      </section>
    </>
  )
}
