import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Catalog } from '../data/catalog'
import { loadPublicCatalog } from './catalog-cache'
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
      setState(old=>({...old,loading:!old.data,error:false}))
      try {
        const base = import.meta.env.VITE_API_BASE_URL?.trim().replace(/\/$/, '')
        if (!base) throw new Error('Missing API')
        const data = await loadPublicCatalog(base, controller.signal)
        if (active) setState({ data, loading: false, error: false })
      } catch { if (active) setState({ data: null, loading: false, error: true }) }
      finally { window.clearTimeout(timeout) }
    }, 0)
    return () => { active = false; window.clearTimeout(start); window.clearTimeout(timeout); controller.abort() }
  }, [attempt])
  useEffect(()=>{
    const refresh = () => {
      if (document.visibilityState==='visible' && !location.hash.startsWith('#/staff')) setAttempt(n=>n+1)
    }
    const navigate = () => { if (['','#/','#/menu'].includes(location.hash)) refresh() }
    document.addEventListener('visibilitychange',refresh)
    window.addEventListener('hashchange',navigate)
    const timer = window.setInterval(()=>{ if (document.visibilityState==='visible') navigate() }, 120000)
    return ()=>{
      document.removeEventListener('visibilitychange',refresh)
      window.removeEventListener('hashchange',navigate)
      window.clearInterval(timer)
    }
  },[])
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
