import { useEffect, useState } from 'react'

/** Run ``load`` whenever ``key`` changes; keeps the last good value while reloading. */
export function useFetch<T>(load: () => Promise<T>, key: string) {
  const [state, setState] = useState<{ key: string; data: T | null; error: string | null }>({ key: '', data: null, error: null })

  useEffect(() => {
    let cancelled = false
    load()
      .then((data) => { if (!cancelled) setState({ key, data, error: null }) })
      .catch((e) => { if (!cancelled) setState((s) => ({ ...s, key, error: String(e) })) })
    return () => { cancelled = true }
    // ``load`` is keyed by ``key`` on purpose
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  return { data: state.data, error: state.error, fresh: state.key === key }
}
