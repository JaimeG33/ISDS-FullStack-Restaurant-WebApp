export type IngredientBalance = { id: number; name: string; usageUnit: string; purchaseUnit: string; conversion: string; balance: string }
export type StockMovement = { id: number; ingredient: string; unit: string; quantity: string; type: string; reason: string | null; at: string; employee: string | null; orderId: number | null }
export type Balances = { ingredients: IngredientBalance[]; loadedAt: number }
export type History = { movements: StockMovement[]; pagination: { page: number; pageSize: number; total: number }; loadedAt: number }
export type AdjustmentResult = { movementId: number; ingredient: IngredientBalance; movement: StockMovement }
export type InventoryRequest = {
  <T>(path: string, body?: object, options?: { signal?: AbortSignal }): Promise<T>
  inventoryCacheKey?: object
}
type Request = InventoryRequest
type Raw = Partial<Balances & History>
type Pending = { controller: AbortController; promise: Promise<Raw>; users: number }
type Scope = { values: Map<string, Balances | History>; pending: Map<string, Pending>; generation: number }
let scopes = new WeakMap<object, Scope>()
export const inventoryTtl = 30_000
const historyKey = (query: string) => 'history:' + query
function scopeFor(request: Request) {
  const key = request.inventoryCacheKey ?? request
  let scope = scopes.get(key)
  if (!scope) { scope = { values: new Map(), pending: new Map(), generation: 0 }; scopes.set(key, scope) }
  return scope
}
export function clearInventoryCaches() { scopes = new WeakMap() }
export function inventorySnapshot(request: Request, query: string) {
  const values = scopeFor(request).values
  return { balances: values.get('balances') as Balances | undefined, history: values.get(historyKey(query)) as History | undefined }
}
function remember(scope: Scope, key: string, value: Balances | History) {
  scope.values.delete(key)
  scope.values.set(key, value)
  // Bound history reuse even if a manager explores many sort/filter combinations.
  while (scope.values.size > 25) {
    const oldest = [...scope.values.keys()].find(k => k !== 'balances')!
    scope.values.delete(oldest)
  }
}
async function read(request: Request, query: string, section: 'balances' | 'movements', signal: AbortSignal, force: boolean) {
  signal.throwIfAborted()
  const scope = scopeFor(request)
  const key = section === 'balances' ? 'balances' : historyKey(query)
  const cached = scope.values.get(key)
  if (!force && cached && Date.now() - cached.loadedAt < inventoryTtl) return cached
  const combined = !force && !scope.values.has('balances') && !scope.values.has(historyKey(query))
  const part = combined ? 'all' : section
  const loadKey = part === 'balances' ? part : part + ':' + query
  let pending = scope.pending.get(loadKey)
  const generation = scope.generation
  if (!pending) {
    const controller = new AbortController()
    const entry: Pending = { controller, users: 0, promise: Promise.resolve({}) }
    entry.promise = request<Raw>('inventory?section=' + part + (part === 'balances' ? '' : '&' + query), undefined, { signal: controller.signal })
      .then(value => {
        controller.signal.throwIfAborted()
        if (scope.generation !== generation) throw new DOMException('Inventory changed', 'AbortError')
        const loadedAt = Date.now()
        if (value.ingredients) remember(scope, 'balances', { ingredients: value.ingredients, loadedAt })
        if (value.movements && value.pagination) remember(scope, historyKey(query), { movements: value.movements, pagination: value.pagination, loadedAt })
        return value
      }).finally(() => { if (scope.pending.get(loadKey) === entry) scope.pending.delete(loadKey) })
    pending = entry
    scope.pending.set(loadKey, entry)
  }
  const shared = pending
  shared.users++
  return new Promise<Balances | History>((resolve, reject) => {
    let done = false
    const finish = (error?: unknown) => {
      if (done) return
      done = true
      signal.removeEventListener('abort', abort)
      shared.users--
      // Let a second subscriber (including a StrictMode remount) retain the shared read.
      queueMicrotask(() => {
        if (!shared.users && scope.pending.get(loadKey) === shared) {
          scope.pending.delete(loadKey)
          shared.controller.abort()
        }
      })
      if (error) reject(error)
      else if (scope.generation !== generation) reject(new DOMException('Inventory changed', 'AbortError'))
      else {
        const result = scope.values.get(key)
        if (result) resolve(result)
        else reject(new Error('The inventory response was incomplete. Refresh to try again.'))
      }
    }
    const abort = () => finish(signal.reason ?? new DOMException('Aborted', 'AbortError'))
    signal.addEventListener('abort', abort, { once: true })
    shared.promise.then(() => finish(), error => finish(error))
    if (signal.aborted) abort()
  })
}
export const readBalances = (request: Request, query: string, signal: AbortSignal, force = false) => read(request, query, 'balances', signal, force) as Promise<Balances>
export const readHistory = (request: Request, query: string, signal: AbortSignal, force = false) => read(request, query, 'movements', signal, force) as Promise<History>
export function invalidateInventoryHistory(request: Request, query: string) {
  scopeFor(request).values.delete(historyKey(query))
}
export function applyInventoryAdjustment(request: Request, result: AdjustmentResult) {
  const scope = scopeFor(request)
  scope.generation++
  for (const pending of scope.pending.values()) pending.controller.abort()
  scope.pending.clear()
  for (const key of scope.values.keys()) if (key !== 'balances') scope.values.delete(key)
  const balances = scope.values.get('balances') as Balances | undefined
  if (balances) remember(scope, 'balances', { ...balances, ingredients: balances.ingredients.map(i => i.id === result.ingredient.id ? result.ingredient : i) })
}
