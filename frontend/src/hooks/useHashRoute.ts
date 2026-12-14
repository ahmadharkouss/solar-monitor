import { useEffect, useState } from 'react'

export const TABS = ['overview', 'load', 'battery', 'solar', 'grid', 'energy', 'config'] as const
export type Tab = (typeof TABS)[number]

function parse(): Tab {
  const h = window.location.hash.replace(/^#\/?/, '') as Tab
  return TABS.includes(h) ? h : 'overview'
}

/** Current tab from the URL hash (#/battery), so tabs can be bookmarked. */
export function useHashRoute(): Tab {
  const [tab, setTab] = useState<Tab>(parse)
  useEffect(() => {
    const on = () => { setTab(parse()); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return tab
}
