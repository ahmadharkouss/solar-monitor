// Sankey of where energy came from and where it went over a period:
// solar and grid on the left, the battery in the middle, the house, losses and waste on the right.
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
  batteryToHouse: number
  discharged: number
}

type Node = { name: string; color: string; ghost?: boolean; side: 'l' | 'm' | 'r'; key?: string; shown?: number }

const N: Record<string, Node> = {
  solar: { name: 'Solar', color: 'var(--solar)', side: 'l' },
  grid: { name: 'Grid', color: 'var(--on)', side: 'l' },
  stored: { name: 'Stored charge', color: 'var(--batt)', side: 'l', ghost: true },
  battery: { name: 'Battery', color: 'var(--batt)', side: 'm' },
  house: { name: 'House (during cuts)', color: 'var(--load)', side: 'r' },
  kept: { name: 'Kept in battery', color: 'var(--batt)', side: 'r', ghost: true },
  losses: { name: 'Losses & own use', color: 'var(--line-strong)', side: 'r' },
  wasted: { name: 'Wasted (estimate)', color: 'var(--solar)', side: 'r', ghost: true },
}

/** Flow links from totals; zero links (and nodes left without links) are dropped. */
function flowData(t: FlowTotals) {
  const solarOther = Math.max(0, t.solarMade - t.solarToHouse - t.solarToBattery)
  const battIn = t.solarToBattery + t.gridToBattery
  const battLoss = Math.max(0, t.discharged - t.batteryToHouse)
  const battOut = t.batteryToHouse + battLoss
  const raw: [string, string, number][] = [
    ['solar', 'house', t.solarToHouse],
    ['solar', 'battery', t.solarToBattery],
    ['grid', 'battery', t.gridToBattery],
    ['stored', 'battery', Math.max(0, battOut - battIn)],
    ['battery', 'house', t.batteryToHouse],
    ['battery', 'kept', Math.max(0, battIn - battOut)],
    ['battery', 'losses', battLoss],
    ['solar', 'losses', solarOther],
    ['solar', 'wasted', t.solarWasted],
  ]
  const links = raw.filter(([, , v]) => v >= 0.01)
  const keys = [...new Set(links.flatMap(([s, d]) => [s, d]))]
  return {
    // the solar node is drawn with made + wasted (so the wasted band fits); its label shows what was made
    nodes: keys.map((k) => ({ ...N[k], key: k, shown: k === 'solar' ? t.solarMade : undefined })),
    links: links.map(([s, d, v]) => ({ source: keys.indexOf(s), target: keys.indexOf(d), value: v })),
  }
}

function FlowNode({ x, y, width, height, payload }: NodeProps) {
  const p = payload as unknown as Node & { value: number }
  const left = p.side === 'l'
  const right = p.side === 'r'
  const tx = left ? x - 8 : right ? x + width + 8 : x + width / 2
  const anchor = left ? 'end' : right ? 'start' : 'middle'
  const ty = p.side === 'm' ? y - 10 : y + height / 2
  return (
    <g>
      <rect x={x} y={y} width={width} height={Math.max(2, height)} rx={2} fill={p.ghost ? 'var(--panel)' : p.color}
        stroke={p.color} strokeWidth={p.ghost ? 1.5 : 0} strokeDasharray={p.ghost ? '3 2' : undefined} />
      <text x={tx} y={ty} textAnchor={anchor} fontSize={13} fontWeight={600} fill="var(--text)">{p.name}</text>
      <text x={tx} y={ty + 16} textAnchor={anchor} fontSize={12} fill="var(--muted)" style={{ fontVariantNumeric: 'tabular-nums' }}>
        {p.side === 'm' ? '' : p.shown != null ? `${kwh(p.shown)} made` : kwh(p.value)}
      </text>
    </g>
  )
}

function FlowLink(props: LinkProps) {
  const { sourceX, targetX, sourceY, targetY, sourceControlX, targetControlX, linkWidth, payload } = props
  const src = payload.source as unknown as Node
  const dst = payload.target as unknown as Node
  const ghost = src.ghost || dst.ghost
  return (
    <path d={`M${sourceX},${sourceY} C${sourceControlX},${sourceY} ${targetControlX},${targetY} ${targetX},${targetY}`}
      fill="none" stroke={dst.key === 'wasted' ? 'var(--solar)' : src.color} strokeWidth={Math.max(1, linkWidth)}
      strokeOpacity={ghost ? 0.15 : 0.35} strokeDasharray={dst.key === 'wasted' ? '6 4' : undefined} />
  )
}

export function EnergyFlow({ totals, height = 340 }: { totals: FlowTotals; height?: number }) {
  const data = flowData(totals)
  if (!data.links.length) return <p className="note">No energy flows recorded in this period.</p>
  return (
    <ResponsiveContainer width="100%" height={height}>
      <Sankey data={data} node={FlowNode} link={FlowLink} nodeWidth={14} nodePadding={28} sort={false}
        margin={{ top: 24, right: 170, bottom: 12, left: 150 }}>
        <Tooltip content={({ active, payload }) => {
          const p = active && payload?.[0]?.payload?.payload
          if (!p) return null
          if (p.source && p.target) return <TipBox title={`${p.source.name} → ${p.target.name}`} rows={[['Energy', kwh(p.value)]]} />
          return <TipBox title={p.name} rows={[['Energy', kwh(p.value)]]} />
        }} />
      </Sankey>
    </ResponsiveContainer>
  )
}
