import { useEffect, useState } from 'react'

export function usePolling<T>(load: (signal: AbortSignal) => Promise<T>, stop: (value: T) => boolean, key: string, interval = 2500) {
  const [state, setState] = useState<{ key: string; value?: T; error?: string }>({ key })
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    let active = true
    let timer: ReturnType<typeof setTimeout>
    let delay = interval
    const tick = async () => {
      if (document.visibilityState === 'visible') {
        try {
          const value = await load(controller.signal)
          if (!active) return
          setState({ key, value })
          delay = interval
          if (stop(value)) return
        } catch (error) {
          if (!active) return
          setState(previous => ({
            key,
            value: previous.key === key ? previous.value : undefined,
            error: error instanceof Error ? error.message : 'Refresh failed.',
          }))
          delay = Math.min(delay * 2, 120_000)
        }
      }
      if (active) timer = setTimeout(() => void tick(), delay + Math.random() * 500)
    }
    void tick()
    return () => { active = false; controller.abort(); clearTimeout(timer) }
    // The caller's key represents the active identity and resource.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [key, revision, interval])
  return { ...(state.key === key ? state : { key }), refresh: () => setRevision(value => value + 1) }
}
