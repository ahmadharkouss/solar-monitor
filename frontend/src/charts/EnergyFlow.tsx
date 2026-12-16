// Sankey of where energy came from and where it went over a period:
// solar, grid and motor on the left, the battery in the middle, the house and losses on the right.
// Wasted solar was never made, so it is not a flow: it is a dashed stub off the top of the solar bar.
// Losses branch off where they happen (solar, battery) as short grey stubs that fade out, so they cross nothing.
// The Losses node stays in the layout (it sits last, so losses take each source's bottom slot) but is not drawn.
import { ResponsiveContainer, Sankey, Tooltip } from 'recharts'
import type { SankeyLinkProps as LinkProps, SankeyNodeProps as NodeProps } from 'recharts'
import { kwh } from '../lib/format'
import { TipBox } from './ChartParts'

export interface FlowTotals {
  solarMade: number
  solarWasted: number
  solarToHouse: number
  solarToBattery: number
  gridToBattery: number
  gridToHouse: number
  motorToBattery: number
  motorToHouse: number
  batteryToHouse: number
  discharged: number
  /** change in stored energy from the battery %, kWh: + it ended fuller, − emptier */
  battChange: number
}

type Node = { name: string; color: string; ghost?: boolean; side: 'l' | 'm' | 'r'; key?: string; wasted?: number; hint?: string; parts?: [string, number][] }

const WASTE_ROOM = 64 // px kept above the chart for the wasted stub
const WASTE_LEN = 110 // px the stub runs to the right; it ends well before the battery
const LOSS_LEN = 90 // px a loss stub runs before it fades out

const N: Record<string, Node> = {
  solar: { name: 'Solar', color: 'var(--solar)', side: 'l' },
  grid: { name: 'Grid', color: 'var(--on)', side: 'l' },
  motor: { name: 'Motor', color: 'var(--motor)', side: 'l', hint: 'The generator. While it runs, the house is on its own line, so only its battery charging shows here' },
  stored: { name: 'Stored charge', color: 'var(--batt)', side: 'l', ghost: true, hint: 'Used from what was already in the battery (its % went down)' },
  battery: { name: 'Battery', color: 'var(--batt)', side: 'm' },
  house: { name: 'House', color: 'var(--load)', side: 'r', hint: 'What ran through the inverter: the house during cuts and while the grid is on' },
  kept: { name: 'Kept in battery', color: 'var(--batt)', side: 'r', ghost: true, hint: 'What the battery gained, from its % going up' },
  losses: { name: 'Losses', color: 'var(--line-strong)', side: 'r', hint: 'Heat and the inverter running itself, plus some reading error' },
}

/** Flow links from totals; zero links (and nodes left without links) are dropped. */
function flowData(t: FlowTotals) {
  const solarOther = Math.max(0, t.solarMade - t.solarToHouse - t.solarToBattery)
  const battIn = t.solarToBattery + t.gridToBattery + t.motorToBattery
  const battLoss = Math.max(0, t.discharged - t.batteryToHouse)
  const kept = Math.max(0, t.battChange)
  const stored = Math.max(0, -t.battChange)
  const storeLoss = Math.max(0, battIn + stored - t.discharged - kept)
  const raw: [string, string, number][] = [
    ['solar', 'house', t.solarToHouse],
    ['solar', 'battery', t.solarToBattery],
    ['grid', 'house', t.gridToHouse],
    ['grid', 'battery', t.gridToBattery],
    ['motor', 'house', t.motorToHouse],
    ['motor', 'battery', t.motorToBattery],
    ['stored', 'battery', stored],
    ['battery', 'house', t.batteryToHouse],
    ['battery', 'kept', kept],
    ['battery', 'losses', battLoss + storeLoss],
    ['solar', 'losses', solarOther],
  ]
  const links = raw.filter(([, , v]) => v >= 0.01)
  const keys = [...new Set(links.flatMap(([s, d]) => [s, d]))]
  return {
    nodes: keys.map((k) => ({
      ...N[k], key: k,
      wasted: k === 'solar' && t.solarWasted >= 0.01 ? t.solarWasted : undefined,
      parts: k === 'losses' ? [
        ['Inverter running + solar conversion', solarOther],
        ['Charging the battery (and reading error)', storeLoss],
        ['Battery DC → house AC', battLoss],
      ] as [string, number][] : undefined,
    })),
    links: links.map(([s, d, v]) => ({
      source: keys.indexOf(s), target: keys.indexOf(d), value: v,
      // what a loss stub is made of, for its tooltip
      parts: d !== 'losses' ? undefined : s === 'solar'
        ? [['The inverter running itself (screen, fans, control)', null], ['Converting panel power to AC and to battery charge', null]]
        : [['Charging: heat in the cells, plus reading error', storeLoss], ['Battery DC → house AC: heat in the inverter', battLoss]],
    })),
  }
}

function FlowNode({ x, y, width, height, payload }: NodeProps) {
  const p = payload as unknown as Node & { value: number }
  const left = p.side === 'l'
  const right = p.side === 'r'
  const tx = left ? x - 8 : right ? x + width + 8 : x + width / 2
  const anchor = left ? 'end' : right ? 'start' : 'middle'
  const ty = p.side === 'm' ? y - 10 : y + height / 2
  if (p.key === 'losses') return <g />
  return (
    <g>
      {p.wasted != null && <WasteStub x={x} y={y} width={width} px={(p.wasted * height) / p.value} kwhWasted={p.wasted} />}
      <rect x={x} y={y} width={width} height={Math.max(2, height)} rx={2} fill={p.ghost ? 'var(--panel)' : p.color}
        stroke={p.color} strokeWidth={p.ghost ? 1.5 : 0} strokeDasharray={p.ghost ? '3 2' : undefined} />
      <text x={tx} y={ty} textAnchor={anchor} fontSize={13} fontWeight={600} fill="var(--text)">{p.name}</text>
      <text x={tx} y={ty + 16} textAnchor={anchor} fontSize={12} fill="var(--muted)" style={{ fontVariantNumeric: 'tabular-nums' }}>
        {p.side === 'm' ? '' : p.key === 'solar' ? `${kwh(p.value)} made` : kwh(p.value)}
      </text>
    </g>
  )
}

/** Dashed "could have made" block on top of the solar bar, with a short fading stub to the right. */
function WasteStub({ x, y, width, px, kwhWasted }: { x: number; y: number; width: number; px: number; kwhWasted: number }) {
  const h = Math.max(4, Math.min(px, WASTE_ROOM - 12))
  const top = y - 6 - h
  const x0 = x + width
  const x1 = x0 + WASTE_LEN
  const rise = 14
  const d = `M${x0},${top} C${x0 + WASTE_LEN / 2},${top} ${x0 + WASTE_LEN / 2},${top - rise} ${x1},${top - rise}`
    + ` L${x1},${top - rise + h} C${x0 + WASTE_LEN / 2},${top - rise + h} ${x0 + WASTE_LEN / 2},${top + h} ${x0},${top + h} Z`
  return (
    <g>
      <title>{`Wasted ≈ ${kwh(kwhWasted)}: the panels were turned down because the battery was full. Not made, an estimate.`}</title>
      <defs>
        <linearGradient id="waste-fade" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="var(--solar)" stopOpacity={0.25} />
          <stop offset="1" stopColor="var(--solar)" stopOpacity={0} />
        </linearGradient>
      </defs>
      <path d={d} fill="url(#waste-fade)" />
      <rect x={x} y={top} width={width} height={h} rx={2} fill="var(--panel)" stroke="var(--solar)" strokeWidth={1.5} strokeDasharray="3 2" />
      <text x={x1 + 6} y={top - rise + h / 2 - 1} fontSize={12} fontWeight={600} fill="var(--text)">{`≈ ${kwh(kwhWasted)} wasted`}</text>
      <text x={x1 + 6} y={top - rise + h / 2 + 14} fontSize={11} fill="var(--muted)">not made · estimate</text>
    </g>
  )
}

function FlowLink(props: LinkProps) {
  const { sourceX, targetX, sourceY, targetY, sourceControlX, targetControlX, linkWidth, payload } = props
  const src = payload.source as unknown as Node
  const dst = payload.target as unknown as Node
  const ghost = src.ghost || dst.ghost
  if (dst.key === 'losses') {
    const w = Math.max(1, linkWidth)
    const id = `loss-fade-${props.index}`
    return (
      <g>
        <defs>
          <linearGradient id={id} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="var(--muted)" stopOpacity={0.45} />
            <stop offset="1" stopColor="var(--muted)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <rect x={sourceX} y={sourceY - w / 2} width={LOSS_LEN} height={w} fill={`url(#${id})`} />
        <text x={sourceX + LOSS_LEN + 4} y={sourceY + 4} fontSize={11} fill="var(--muted)" style={{ fontVariantNumeric: 'tabular-nums' }}>
          {`${kwh(payload.value)} lost`}
        </text>
      </g>
    )
  }
  return (
    <path d={`M${sourceX},${sourceY} C${sourceControlX},${sourceY} ${targetControlX},${targetY} ${targetX},${targetY}`}
      fill="none" stroke={src.color} strokeWidth={Math.max(1, linkWidth)} strokeOpacity={ghost ? 0.15 : 0.35} />
  )
}

export function EnergyFlow({ totals, height = 340 }: { totals: FlowTotals; height?: number }) {
  const data = flowData(totals)
  const room = totals.solarWasted >= 0.01 ? WASTE_ROOM : 0
  if (!data.links.length) return <p className="note">No energy flows recorded in this period.</p>
  return (
    <ResponsiveContainer width="100%" height={height + room}>
      <Sankey data={data} node={FlowNode} link={FlowLink} nodeWidth={14} nodePadding={28} sort={false}
        margin={{ top: 24 + room, right: 170, bottom: 12, left: 150 }}>
        <Tooltip content={({ active, payload }) => {
          const p = active && payload?.[0]?.payload?.payload
          if (!p) return null
          if (p.source && p.target && p.target.key === 'losses') {
            const parts = (p.parts ?? []) as [string, number | null][]
            return <TipBox title={`Lost from ${p.source.name.toLowerCase()}: ${kwh(p.value)}`}
              rows={parts.filter(([, v]) => v == null || v >= 0.01).map(([l, v]) => [l, v == null ? '' : kwh(v)] as [string, string])} />
          }
          if (p.source && p.target) return <TipBox title={`${p.source.name} → ${p.target.name}`} rows={[['Energy', kwh(p.value)]]} />
          const parts = ((p.parts ?? []) as [string, number][]).filter(([, v]) => v >= 0.01).map(([l, v]) => [l, kwh(v)] as [string, string])
          return <TipBox title={p.name} rows={[['Energy', kwh(p.value)], ...parts, ...(p.hint ? [['', p.hint] as [string, string]] : [])]} />
        }} />
      </Sankey>
    </ResponsiveContainer>
  )
}
