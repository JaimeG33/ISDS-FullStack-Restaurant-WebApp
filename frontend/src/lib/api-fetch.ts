function pause(ms: number, signal?: AbortSignal | null) {
  return new Promise<void>((resolve, reject) => {
    signal?.throwIfAborted()
    const cancel = () => { clearTimeout(timer); reject(signal?.reason) }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', cancel)
      resolve()
    }, ms)
    signal?.addEventListener('abort', cancel, { once: true })
  })
}

// Sales uses POST for date filters but never writes. Never replay mutations.
export async function apiFetch(url: string, init: RequestInit = {}) {
  const method = (init.method ?? 'GET').toUpperCase()
  const read = method === 'GET' || (method === 'POST' && new URL(url, 'https://local.invalid').pathname === '/api/manager/sales')
  if (!read) return fetch(url, init)

  for (let attempt = 0; ; attempt++) {
    init.signal?.throwIfAborted()
    let delay = 400 * 2 ** attempt
    let response: Response
    try {
      response = await fetch(url, init)
    } catch (error) {
      if (attempt >= 2 || init.signal?.aborted || !(error instanceof TypeError)) throw error
      await pause(delay + Math.random() * delay, init.signal)
      continue
    }
    if (attempt >= 2 || ![429, 502, 503, 504].includes(response.status)) return response
    const after = response.headers.get('Retry-After')
    if (after) {
      const ms = /^\d+$/.test(after) ? Number(after) * 1000 : Date.parse(after) - Date.now()
      if (ms > 5000) return response
      if (ms > delay) delay = ms
    }
    await response.body?.cancel().catch(() => {})
    await pause(delay + Math.random() * 400, init.signal)
  }
}
