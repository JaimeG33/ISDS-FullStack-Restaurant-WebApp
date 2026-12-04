type Entry = { value?: unknown; time: number; pending?: Promise<unknown> }
const sessions = new WeakMap<object, Map<string, Entry>>()
export function clearManager(key: object) {
  sessions.delete(key)
}
export function cachedValue<T>(key: object, path: string) {
  return sessions.get(key)?.get(path)?.value as T | undefined
}
export async function cachedRead<T>(
  key: object,
  path: string,
  load: () => Promise<T>,
): Promise<T> {
  let cache = sessions.get(key)
  if (!cache) {
    cache = new Map()
    sessions.set(key, cache)
  }
  const entry: Entry = cache.get(path) ?? { time: 0 }
  cache.set(path, entry)
  if (entry.pending) return entry.pending as Promise<T>
  if (Date.now() - entry.time < 60000) return entry.value as T
  entry.pending = load()
    .then((value) => {
      entry.value = value
      entry.time = Date.now()
      return value
    })
    .finally(() => {
      entry.pending = undefined
    })
  return entry.pending as Promise<T>
}

export function invalidateManager(key: object, paths: string[]) {
  const cache = sessions.get(key)
  for (const path of paths) cache?.delete(path)
}
