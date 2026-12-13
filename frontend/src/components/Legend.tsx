export function Legend({ items }: { items: { label: string; kind: 'line' | 'dash' | 'wash'; color: string }[] }) {
  return (
    <div className="legend">
      {items.map((i) => (
        <span key={i.label} className="legend-item">
          <span className={`key key-${i.kind}`} style={{ ['--c' as string]: i.color }} />
          {i.label}
        </span>
      ))}
    </div>
  )
}
