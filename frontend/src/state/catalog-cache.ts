import { apiFetch } from '../lib/api-fetch'
import { parseCatalog } from '../data/catalog'

export async function loadPublicCatalog(base: string, signal: AbortSignal) {
  const key = `burgerlab:public_catalog:3:${base}`
  const options = { signal, cache: 'no-store', credentials: 'omit' } as const
  async function status() {
    const response = await apiFetch(base+'/api/catalog/version',options)
    if (!response.ok) throw new Error('Availability unavailable')
    const data = await response.json()
    if (data.formatVersion!==1 || data.catalogKey!=='public_catalog' ||
        !Array.isArray(data.outOfStock) || !data.outOfStock.every(Number.isSafeInteger))
      throw new Error('Invalid availability')
    return data
  }
  let current = await status()
  try {
    const raw = localStorage.getItem(key)
    if (raw) {
      const cached = parseCatalog(JSON.parse(raw),current.outOfStock,import.meta.env.VITE_MEDIA_ORIGIN)
      if (cached.version===current.catalogVersion && cached.presentationVersion===current.presentationVersion) return cached
    }
  } catch { /* Ignore inaccessible or malformed browser storage. */ }
  const response = await apiFetch(base+'/api/catalog',options)
  if (!response.ok) throw new Error('Catalog unavailable')
  const payload = await response.json()
  if (payload.catalogVersion!==current.catalogVersion || payload.presentationVersion!==current.presentationVersion) current = await status()
  if (payload.catalogVersion!==current.catalogVersion || payload.presentationVersion!==current.presentationVersion) throw new Error('Catalog changed during refresh')
  const catalog = parseCatalog(payload,current.outOfStock,import.meta.env.VITE_MEDIA_ORIGIN)
  signal.throwIfAborted()
  try { localStorage.setItem(key,JSON.stringify(payload)) } catch { /* Storage is optional. */ }
  return catalog
}
