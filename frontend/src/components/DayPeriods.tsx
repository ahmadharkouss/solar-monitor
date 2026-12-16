// When the house uses the most: house energy split into morning / afternoon / evening / night.
import { useState } from 'react'
import type { DayLite, DayPeriod } from '../api/types'
import { DayBars } from '../charts/DayBars'
import { kwh, shortDay, w } from '../lib/format'
import { LegendItems, Note, Panel, Segmented } from './ui'

const PERIODS: { key: DayPeriod; label: string; hours: string; len: number; color: string }[] = [
  { key: 'morning', label: 'Morning', hours: '06–12', len: 6, color: 'var(--tod-morning)' },
  { key: 'afternoon', label: 'Afternoon', hours: '12–17', len: 5, color: 'var(--tod-afternoon)' },
  { key: 'evening', label: 'Evening', hours: '17–22', len: 5, color: 'var(--tod-evening)' },
  { key: 'night', label: 'Night', hours: '22–06', len: 8, color: 'var(--tod-night)' },
]

type Span = 7 | 14

export function DayPeriods({ days, today }: { days: DayLite[] | null; today: string }) {
  const [span, setSpan] = useState<Span>(7)
  const shown = (days ?? []).slice(-span)
  const withData = shown.filter((d) => d.house_by_period && d.samples > 0)
  const tot = PERIODS.map((p) => {
    const kwhSum = withData.reduce((s, d) => s + (d.house_by_period?.[p.key].kwh ?? 0), 0)
    const secs = withData.reduce((s, d) => s + (d.house_by_period?.[p.key].s ?? 0), 0)
    return { ...p, kwh: kwhSum, secs, avgW: secs > 0 ? (kwhSum * 3.6e6) / secs : null }
  })
  const all = tot.reduce((s, p) => s + p.kwh, 0)
  const most = tot.reduce((a, b) => (b.kwh > a.kwh ? b : a), tot[0])
  const hardest = tot.reduce((a, b) => ((b.avgW ?? 0) > (a.avgW ?? 0) ? b : a), tot[0])
  const share = (v: number) => (all > 0 ? Math.round((v / all) * 100) : 0)

  return (
    <Panel title="When the house uses the most" sub={`last ${span} days`}
      action={<Segmented label="Days" value={String(span)} onChange={(v) => setSpan(Number(v) as Span)}
        options={[['7', '7 days'], ['14', '14 days']]} />}>
      {all === 0 ? <Note>No house readings yet for this period.</Note> : (
        <div className="stack">
          <p style={{ margin: 0, fontSize: 15 }}>
            <strong>{most.label}</strong> uses the most: {kwh(most.kwh)}, {share(most.kwh)}% of the house's energy.
            {hardest.key !== most.key && hardest.avgW != null
              ? ` ${hardest.label} has the highest draw while it lasts (${w(hardest.avgW)} on average).`
              : most.avgW != null ? ` It also has the highest draw, ${w(most.avgW)} on average.` : ''}
          </p>
          <div className="tod-cards">
            {tot.map((p) => (
              <div key={p.key} className={`tod-card${p.key === most.key ? ' top' : ''}`} style={{ borderColor: p.key === most.key ? p.color : undefined }}>
                <div className="tod-head">
                  <span className="tod-dot" style={{ background: p.color }} />
                  <span className="lbl">{p.label} · {p.hours}</span>
                  {p.key === most.key && <span className="tod-badge" style={{ background: p.color }}>most</span>}
                </div>
                <div className="tod-v">{kwh(p.kwh)}</div>
                <div className="tod-bar"><div style={{ width: `${share(p.kwh)}%`, background: p.color }} /></div>
                <div className="s">{share(p.kwh)}% of use · avg {p.avgW != null ? w(p.avgW) : '–'} over {p.len} h</div>
              </div>
            ))}
          </div>
          <DayBars fmt={(v) => `${v.toFixed(2)} kWh`} tick={(v) => `${v}`} total="House"
            rows={shown.map((d) => ({
              label: shown.length > 7 ? shortDay(d.date).split(' ')[1] : shortDay(d.date) + (d.date === today ? ' (today)' : ''),
              ...Object.fromEntries(PERIODS.map((p) => [p.key, d.house_by_period?.[p.key].kwh ?? 0])),
              empty: d.samples === 0 ? 'No data' : undefined,
            }))}
            series={PERIODS.map((p) => ({ key: p.key, label: `${p.label} ${p.hours}`, color: p.color }))} />
          <LegendItems items={PERIODS.map((p) => ({ label: `${p.label} ${p.hours}`, color: p.color }))} />
          <Note>
            House energy through the inverter, during cuts and while the grid is on. While the motor runs the house is on
            its own line and isn't counted, so evenings with the motor read low. Night is the longest period (8 h), so
            compare the average draw too. Days start at midnight: a day's night is 00–06 plus 22–24.
          </Note>
        </div>
      )}
    </Panel>
  )
}
