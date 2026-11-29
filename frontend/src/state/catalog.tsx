import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { parseCatalog, type Catalog } from '../data/catalog'
const Context = createContext<{ data: Catalog | null; loading: boolean; error: boolean; retry: () => void }>({ data: null, loading: true, error: false, retry: () => {} })
// oxlint-disable-next-line react/only-export-components
export const useCatalog = () => useContext(Context)
export function CatalogProvider({ children }: { children: ReactNode }) {
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState({ data: null as Catalog | null, loading: true, error: false })
  useEffect(() => {
    const controller = new AbortController()
    let active = true
    const timeout = window.setTimeout(() => controller.abort(), 25000)
    const start = window.setTimeout(async () => {
      setState({ data: null, loading: true, error: false })
      try {
        const base = import.meta.env.VITE_API_BASE_URL?.trim().replace(/\/$/, '')
        if (!base) throw new Error('Missing API')
        const response = await fetch(`${base}/api/catalog`, { signal: controller.signal, cache: 'no-store', credentials: 'omit' })
        if (!response.ok) throw new Error('Unavailable')
        const data = parseCatalog(await response.json())
        if (active) setState({ data, loading: false, error: false })
      } catch { if (active) setState({ data: null, loading: false, error: true }) }
      finally { window.clearTimeout(timeout) }
    }, 0)
    return () => { active = false; window.clearTimeout(start); window.clearTimeout(timeout); controller.abort() }
  }, [attempt])
  return <Context.Provider value={{ ...state, retry: () => setAttempt(n => n + 1) }}>{children}</Context.Provider>
}
export function CatalogStatus() {
  const { data, loading, error, retry } = useCatalog()
  return <div role="status" aria-live="polite">
    {loading && <p>Loading menu…</p>}
    {error && <div className="card empty"><p>The menu is unavailable. Please try again.</p><button className="btn btn--secondary btn--sm" onClick={retry}>Retry menu</button></div>}
    {data && !data.items.length && <p>No menu items are currently available.</p>}
  </div>
}
