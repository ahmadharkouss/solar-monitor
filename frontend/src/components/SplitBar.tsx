/** Horizontal 100 % bar of two shares, with labels underneath. */
export function SplitBar({ a, b, aLabel, bLabel, aColor, bColor, fmt }: {
  a: number; b: number; aLabel: string; bLabel: string; aColor: string; bColor: string; fmt: (v: number) => string
}) {
  const total = a + b
  const pa = total > 0 ? (a / total) * 100 : 0
  return (
    <div className="stack" style={{ gap: 6 }}>
      <div role="img" aria-label={`${aLabel} ${Math.round(pa)}%, ${bLabel} ${Math.round(100 - pa)}%`}
        style={{ display: 'flex', height: 14, borderRadius: 4, overflow: 'hidden', background: 'var(--panel-2)', gap: total > 0 && pa > 0 && pa < 100 ? 2 : 0 }}>
        {total > 0 && <div style={{ width: `${pa}%`, background: aColor, transition: 'width .8s ease' }} />}
        {total > 0 && <div style={{ flex: 1, background: bColor }} />}
      </div>
      <div className="mono" style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12, lineHeight: '16px', color: 'var(--muted)' }}>
        <span><b style={{ color: 'var(--text)' }}>{total > 0 ? Math.round(pa) : 0}%</b> {aLabel} · {fmt(a)}</span>
        <span style={{ textAlign: 'right' }}><b style={{ color: 'var(--text)' }}>{total > 0 ? Math.round(100 - pa) : 0}%</b> {bLabel} · {fmt(b)}</span>
      </div>
    </div>
  )
}
