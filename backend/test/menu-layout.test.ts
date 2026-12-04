import { test } from 'node:test'
import assert from 'node:assert/strict'
import { permutation } from '../src/manager-catalog.js'
import {
  cachedRead,
  clearManager,
} from '../../frontend/src/state/manager-cache.js'
test('reorder requires the complete scope exactly once', () => {
  permutation([3, 1, 2], [1, 2, 3])
  for (const bad of [
    [1, 1, 2],
    [1, 2],
    [1, 2, 4],
    ['1', 2, 3],
  ])
    assert.throws(() => permutation(bad, [1, 2, 3]))
})
test('manager reads coalesce and remain isolated by identity', async () => {
  const key = {}
  let calls = 0
  const read = (k: object) => cachedRead(k, 'menu', async () => ++calls)
  assert.deepEqual(await Promise.all([read(key), read(key)]), [1, 1])
  assert.equal(await read(key), 1)
  assert.equal(await read({}), 2)
  clearManager(key)
  assert.equal(await read(key), 3)
})

import type { PoolConnection } from 'mysql2/promise'
import { arrange } from '../src/manager-catalog.js'
import { managerRequest } from '../src/manager.js'
test('display reorder checks both revisions and commits a single presentation update', async () => {
  const calls: string[] = []
  const db = {
    beginTransaction: async () => {},
    commit: async () => calls.push('commit'),
    rollback: async () => calls.push('rollback'),
    query: async (sql: string) => {
      calls.push(sql)
      return [
        sql.includes('FROM CATALOG_VERSION')
          ? [
              { CatalogKey: 'public_catalog', version: '3' },
              { CatalogKey: 'menu_presentation', version: '4' },
            ]
          : [{ id: 1 }, { id: 2 }],
      ]
    },
    execute: async (sql: string) => calls.push(sql),
  } as unknown as PoolConnection
  const change = {
    version: '3',
    presentationVersion: '4',
    orders: { 0: [2, 1] },
  }
  for (const stale of [{ version: '2' }, { presentationVersion: '2' }]) {
    await assert.rejects(
      arrange(db, 'order', { ...change, ...stale }),
      /changed/,
    )
    assert.equal(calls.at(-1), 'rollback')
  }
  assert.equal(calls.filter((s) => s.startsWith('UPDATE')).length, 0)
  await arrange(db, 'order', change)
  assert.equal(calls.at(-1), 'commit')
  assert.deepEqual(
    calls
      .filter((s) => s.startsWith('UPDATE CATALOG_VERSION'))
      .map((s) => s.split('WHERE ')[1]),
    ["CatalogKey ='menu_presentation'"],
  )
})
test('cook cannot edit and old create route is retired', async () => {
  for (const role of ['Cook', 'Manager']) {
    const db = {
      execute: async () => [[{ role }]],
    } as unknown as PoolConnection
    const [status] = await managerRequest(
      db,
      'subject',
      'POST',
      '/api/manager/menu',
      '{}',
    )
    assert.equal(status, role === 'Cook' ? 403 : 404)
  }
})
