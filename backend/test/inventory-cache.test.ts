import assert from 'node:assert/strict'
import test from 'node:test'
import { applyInventoryAdjustment, clearInventoryCaches, inventorySnapshot, invalidateInventoryHistory, inventoryTtl, readBalances, readHistory } from '../../frontend/src/state/inventory-cache.js'

const query = 'page=1&pageSize=25&sort=date&direction=desc&method=all'
const ingredient = { id: 1, name: 'Patty', usageUnit: 'patty', purchaseUnit: 'box', conversion: '20', balance: '100.000' }
const movement = { id: 1, ingredient: 'Patty', unit: 'patty', quantity: '-70.000', type: 'Correction', reason: 'Count', at: '2026-12-04T12:00:00Z', employee: 'Manager', orderId: null }
const fixture = { ingredients: [ingredient], movements: [movement], pagination: { page: 1, pageSize: 25, total: 1 } }
const signal = () => new AbortController().signal
function client() {
  const paths: string[] = []
  const request = async <T>(path: string) => { paths.push(path); return fixture as T }
  return { request, paths }
}

test('cold inventory reads share one request and recent history pages are reused', async () => {
  const f = client()
  await Promise.all([readBalances(f.request, query, signal()), readHistory(f.request, query, signal())])
  assert.equal(f.paths.length, 1)
  assert.match(f.paths[0], /section=all/)
  await readHistory(f.request, query + '&page=2', signal())
  assert.equal(f.paths.length, 2)
  assert.match(f.paths[1], /section=movements/)
  await readHistory(f.request, query, signal())
  assert.equal(f.paths.length, 2)
  await readBalances(f.request, query, signal(), true)
  assert.equal(f.paths.at(-1), 'inventory?section=balances')
})

test('cache expires after 30 seconds, stays scoped to identity/environment, and clears on sign-out', async () => {
  const f = client(), other = client()
  await readBalances(f.request, query, signal())
  const now = Date.now
  const time = now()
  try {
    Date.now = () => time + inventoryTtl + 1
    await readBalances(f.request, query, signal())
  } finally { Date.now = now }
  assert.equal(f.paths.length, 2)
  await readBalances(other.request, query, signal())
  assert.equal(other.paths.length, 1)
  clearInventoryCaches()
  assert.equal(inventorySnapshot(f.request, query).balances, undefined)
})

test('recreated workspace wrappers reuse the signed-in session scope across tab switches', async () => {
  const session = {}
  const first = client(), remounted = client()
  const a = Object.assign(first.request, { inventoryCacheKey: session })
  const b = Object.assign(remounted.request, { inventoryCacheKey: session })
  await readBalances(a, query, signal())
  await readBalances(b, query, signal())
  await readHistory(b, query, signal())
  assert.equal(first.paths.length, 1)
  assert.equal(remounted.paths.length, 0)
})

test('aborting one subscriber keeps a shared read alive for the other', async () => {
  let finish!: (value: typeof fixture) => void
  let transportSignal: AbortSignal | undefined
  const request = <T>(_path: string, _body?: object, options?: { signal?: AbortSignal }) => {
    transportSignal = options?.signal
    return new Promise<T>(resolve => { finish = value => resolve(value as T) })
  }
  const first = new AbortController(), second = new AbortController()
  const a = readBalances(request, query, first.signal)
  const b = readHistory(request, query, second.signal)
  first.abort()
  await assert.rejects(a, { name: 'AbortError' })
  assert.equal(transportSignal?.aborted, false)
  finish(fixture)
  assert.equal((await b).movements.length, 1)
})

test('last subscriber cancellation stops transport and stale responses cannot populate the cache', async () => {
  let finish!: (value: typeof fixture) => void
  let transportSignal: AbortSignal | undefined
  const request = <T>(_path: string, _body?: object, options?: { signal?: AbortSignal }) => {
    transportSignal = options?.signal
    return new Promise<T>(resolve => { finish = value => resolve(value as T) })
  }
  const controller = new AbortController()
  const read = readBalances(request, query, controller.signal)
  controller.abort()
  await assert.rejects(read, { name: 'AbortError' })
  assert.equal(transportSignal?.aborted, true)
  finish(fixture)
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(inventorySnapshot(request, query).balances, undefined)
})

test('saving updates only the affected balance and invalidates history, including reads started before saving', async () => {
  const f = client()
  await readBalances(f.request, query, signal())
  const timestamp = inventorySnapshot(f.request, query).balances!.loadedAt
  applyInventoryAdjustment(f.request, { movementId: 1, ingredient: { ...ingredient, balance: '30.000' }, movement })
  const snapshot = inventorySnapshot(f.request, query)
  assert.equal(snapshot.balances!.ingredients[0].balance, '30.000')
  assert.equal(snapshot.balances!.loadedAt, timestamp, 'a single-row update must not mark all balances freshly fetched')
  assert.equal(snapshot.history, undefined)
  await readHistory(f.request, query, signal())
  assert.equal(f.paths.length, 2)
  assert.match(f.paths[1], /section=movements/)
  invalidateInventoryHistory(f.request, query)
  assert.equal(inventorySnapshot(f.request, query).history, undefined)
})

test('invalidation prevents an older in-flight response from undoing a saved balance', async () => {
  let resolve!: (value: typeof fixture) => void
  const request = <T>() => new Promise<T>(done => { resolve = value => done(value as T) })
  const read = readBalances(request, query, signal())
  applyInventoryAdjustment(request, { movementId: 1, ingredient: { ...ingredient, balance: '30.000' }, movement })
  resolve(fixture)
  await assert.rejects(read, { name: 'AbortError' })
  assert.equal(inventorySnapshot(request, query).balances, undefined)
})

test('history caching stays bounded while preserving balances', async () => {
  const f = client()
  await readBalances(f.request, query, signal())
  for (let page = 2; page < 35; page++) await readHistory(f.request, `page=${page}`, signal())
  assert.ok(inventorySnapshot(f.request, query).balances)
  assert.equal(inventorySnapshot(f.request, query).history, undefined)
})
