import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { PoolConnection } from 'mysql2/promise'
import { queryFullCatalog, catalogQueries } from '../src/full-catalog.js'
import { createApi } from '../src/api.js'

test('full catalog keeps one snapshot, exact version, and excludes inactive product associations', async () => {
  const calls: string[] = []
  const connection = {
    query: async (input: string | { sql: string }) => {
      const sql = typeof input === 'string' ? input : input.sql
      calls.push(sql)
      if (sql.includes('FROM CATALOG_VERSION')) return [[{ version: '9007199254740993' }]]
      if (sql === catalogQueries.products) return [[{ menuItemId: 101 }]]
      if (sql === catalogQueries.variants) return [[{ menuItemId: 101, variantId: 201, price: '6.49' }, { menuItemId: 999, variantId: 999 }]]
      if (sql === catalogQueries.recipes) return [[{ variantId: 201 }, { variantId: 999 }]]
      return [[]]
    },
    commit: async () => { calls.push('COMMIT') },
    rollback: async () => { calls.push('ROLLBACK') },
  } as unknown as PoolConnection
  const result = await queryFullCatalog(connection)
  assert.equal(result.catalogVersion, '9007199254740993')
  assert.equal(result.variants.length, 1)
  assert.equal(result.variants[0].price, '6.49')
  assert.equal(result.recipes.length, 1)
  assert.equal(calls[1], 'START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY')
  assert.equal(calls.at(-1), 'COMMIT')
})

test('missing catalog version rolls back instead of returning a fabricated version', async () => {
  let rolledBack = false
  const connection = {
    query: async () => [[]],
    commit: async () => { assert.fail('Must not commit') },
    rollback: async () => { rolledBack = true },
  } as unknown as PoolConnection
  await assert.rejects(queryFullCatalog(connection))
  assert.equal(rolledBack, true)
})

test('catalog route uses its own reader and sanitizes failures', async () => {
  let fail = false
  const api = createApi(async () => { throw new Error('Wrong reader') }, [], () => {}, async () => {
    if (fail) throw new Error('private SQL password')
    return { catalogVersion: '1', products: [] }
  })
  const request = { method: 'GET', path: '/api/catalog', requestId: 'catalog-request' }
  const success = await api(request)
  assert.equal(success.statusCode, 200)
  assert.equal(success.headers['cache-control'], 'no-store')
  assert.deepEqual(JSON.parse(success.body), { catalogVersion: '1', products: [], requestId: 'catalog-request' })
  fail = true
  const failure = await api(request)
  assert.equal(failure.statusCode, 503)
  assert.doesNotMatch(failure.body, /private|SQL|password/)
  assert.equal((await api({ ...request, method: 'POST' })).statusCode, 405)
})
