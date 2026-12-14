// Stroke icons (24×24, currentColor). Decorative: the text next to them carries meaning.
import type { ReactNode } from 'react'

function Icon({ size = 18, children }: { size?: number; children: ReactNode }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
      {children}
    </svg>
  )
}

type P = { size?: number }
export const HomeIcon = (p: P) => <Icon {...p}><path d="M3 11 12 4l9 7" /><path d="M5 10v10h14V10" /><path d="M10 20v-5h4v5" /></Icon>
export const BoltIcon = (p: P) => <Icon {...p}><path d="M13 2 4 14h7l-1 8 9-12h-7z" /></Icon>
export const BatteryIcon = (p: P) => <Icon {...p}><rect x="6" y="5" width="12" height="17" rx="2" /><path d="M10 2h4" /><path d="M9 15h6M9 11h6" /></Icon>
export const SunIcon = (p: P) => <Icon {...p}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></Icon>
export const TowerIcon = (p: P) => <Icon {...p}><path d="M12 2 7 22M12 2l5 20M8.5 9h7M7.5 14h9" /></Icon>
export const TowerOffIcon = (p: P) => <Icon {...p}><path d="M12 2 7 22M12 2l5 20M8.5 9h7M7.5 14h9" /><path d="M3 3l18 18" /></Icon>
export const ChartIcon = (p: P) => <Icon {...p}><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></Icon>
export const SlidersIcon = (p: P) => <Icon {...p}><path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1" /><circle cx="15" cy="6" r="2" /><circle cx="9" cy="12" r="2" /><circle cx="17" cy="18" r="2" /></Icon>
export const InfoIcon = (p: P) => <Icon size={14} {...p}><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></Icon>
export const ChevronLeft = (p: P) => <Icon {...p}><path d="m15 18-6-6 6-6" /></Icon>
export const ChevronRight = (p: P) => <Icon {...p}><path d="m9 18 6-6-6-6" /></Icon>
