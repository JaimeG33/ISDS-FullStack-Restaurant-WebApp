import assert from 'node:assert/strict'
import test from 'node:test'
import type { PoolConnection } from 'mysql2/promise'
import { managerRequest } from '../src/manager.js'

function managerFixture(rows: object[] = []) {
  const calls: Array<{ sql: string; args: unknown[] }> = []
  const db = {
    execute: async () => [[{ EmployeeID: 1, name: 'Demo Staff', role: 'Manager' }]],
    query: async (sql: string, args: unknown[]) => { calls.push({ sql, args }); return [rows] },
  } as unknown as PoolConnection
  return { db, calls }
}

test('usage report converts an inclusive Pacific date range to a UTC half-open range', async () => {
  const row = { id: 1, name: 'Beef patty', unit: 'patty', balance: '86.000', usedByOrders: '15.000', returnedByCancels: '1.000', restocked: '0.000', corrections: '0.000', other: '0.000', netChange: '-14.000' }
  const f = managerFixture([row])
  const [status, body] = await managerRequest(f.db, 'subject', 'GET', '/api/manager/inventory', undefined, 'section=usage&start=2026-11-26&end=2026-12-05')
  assert.equal(status, 200)
  assert.deepEqual(body, { start: '2026-11-26', end: '2026-12-05', ingredients: [row] })
  assert.equal(f.calls.length, 1)
  assert.match(f.calls[0].sql, /INVENTORY_MOVEMENT/)
  assert.deepEqual(f.calls[0].args, ['2026-11-26 08:00:00', '2026-12-06 08:00:00'])
})

test('usage report crosses daylight saving boundaries in Pacific time', async () => {
  const f = managerFixture()
  await managerRequest(f.db, 'subject', 'GET', '/api/manager/inventory', undefined, 'section=usage&start=2026-10-31&end=2026-11-01')
  assert.deepEqual(f.calls[0].args, ['2026-10-31 07:00:00', '2026-11-02 08:00:00'])
})

test('usage report rejects missing, reversed and oversized ranges without querying', async () => {
  for (const query of ['section=usage', 'section=usage&start=2026-12-05&end=2026-12-01',
    'section=usage&start=2025-01-01&end=2026-12-05', 'section=usage&start=2026-02-30&end=2026-03-01']) {
    const f = managerFixture()
    const [status] = await managerRequest(f.db, 'subject', 'GET', '/api/manager/inventory', undefined, query)
    assert.equal(status, 400, query)
    assert.equal(f.calls.length, 0, query)
  }
})
