export function TipBox({ title, rows }: { title: string; rows: [string, string, string?][] }) {
  return (
    <div className="tip">
      <div className="tip-title">{title}</div>
      {rows.map(([k, v, color]) => (
        <div className="tip-row" key={k}>
          {color && <span className="swatch" style={{ background: color }} />}
          <span className="tip-k">{k}</span>
          <span className="tip-v">{v}</span>
        </div>
      ))}
    </div>
  )
}

export function EndLabel(props: { x?: number; y?: number; index?: number; text: string; lastIndex: number }) {
  const { x, y, index, text, lastIndex } = props
  if (index !== lastIndex || x == null || y == null) return null
  return (
    <text x={x + 6} y={y} dy={4} fontSize={12} fill="var(--text-primary)">
      {text}
    </text>
  )
}
