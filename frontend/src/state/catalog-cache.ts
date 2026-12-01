import { parseCatalog } from '../data/catalog'

export async function loadPublicCatalog(base: string, signal: AbortSignal) {
  const key = `burgerlab:public_catalog:1:${base}`
  const options = { signal, cache: 'no-store', credentials: 'omit' } as const

  let cached
  try {
    const raw = localStorage.getItem(key)
    if (raw) cached = parseCatalog(JSON.parse(raw))
  } catch {
    // A malformed or inaccessible cache is treated as a cold visit.
  }
  if (cached) {
    try {
      const response = await fetch(`${base}/api/catalog/version`, options)
      if (response.ok) {
        const version = await response.json()
        if (version.formatVersion === 1 && version.catalogKey === 'public_catalog' &&
            version.catalogVersion === cached.version) return cached
      }
    } catch {
      signal.throwIfAborted()
    }
  }
  signal.throwIfAborted()
  const response = await fetch(`${base}/api/catalog`, options)
  if (!response.ok) throw new Error('Catalog unavailable')
  const payload = await response.json()
  const catalog = parseCatalog(payload)
  signal.throwIfAborted()
  try {
    localStorage.setItem(key, JSON.stringify(payload))
  } catch {
    // Private browsing and storage limits should not block menu access.
  }
  return catalog
}
