import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { PoolConnection } from 'mysql2/promise'
import { getOrderHistory, getProfile, saveProfile, validateProfile } from '../src/account-service.js'

function fakeConnection(execute: (sql: string, values?: unknown[]) => Promise<unknown>) {
  const calls: string[] = []
  const connection = {
    beginTransaction: async () => { calls.push('BEGIN') },
    execute: async (sql: string, values?: unknown[]) => { calls.push(sql); return execute(sql, values) },
    commit: async () => { calls.push('COMMIT') },
    rollback: async () => { calls.push('ROLLBACK') },
    release: () => { calls.push('RELEASE') },
  } as unknown as PoolConnection
  return { connection, calls }
}

test('profile validation trims names and rejects overlength or malformed phone values', () => {
  assert.deepEqual(validateProfile({ FName: ' Ada ', LName: ' Lovelace ', Phone: ' +1 555-0102 ', CustomerID: 999, AuthSubjectID: 'spoofed' }), {
    FName: 'Ada', LName: 'Lovelace', Phone: '+1 555-0102',
  })
  assert.equal(validateProfile({ FName: ' ', LName: 'Valid', Phone: null }), null)
  assert.equal(validateProfile({ FName: 'x'.repeat(101), LName: 'Valid' }), null)
  assert.equal(validateProfile({ FName: 'Valid', LName: 'Name', Phone: '1234567890123456' }), null)
  assert.equal(validateProfile({ FName: 'Valid', LName: 'Name', Phone: '555-ABC' }), null)
})

test('profile lookup scopes by the exact Cognito subject and returns only editable profile fields', async () => {
  let query = ''
  let bound: unknown[] = []
  const { connection } = fakeConnection(async (sql, values) => {
    query = sql
    bound = values ?? []
    return [[{ FName: 'Ada', LName: 'Lovelace', Phone: null }]]
  })

  const profile = await getProfile(connection, 'cognito-subject-1')
  assert.deepEqual(profile, { FName: 'Ada', LName: 'Lovelace', Phone: null })
  assert.match(query, /WHERE AuthSubjectID = \?/)
  assert.deepEqual(bound, ['cognito-subject-1'])
  assert.doesNotMatch(query, /Email|CustomerID\s*=\s*\?/)
})

test('profile upsert is transactional, subject-keyed, and does not accept email or caller IDs', async () => {
  const { connection, calls } = fakeConnection(async sql => {
    if (sql.startsWith('SELECT')) return [[{ FName: 'Ada', LName: 'Lovelace', Phone: null }]]
    return [{ affectedRows: 1 }]
  })

  const profile = await saveProfile(connection, 'cognito-subject-1', { FName: 'Ada', LName: 'Lovelace', Phone: null })
  assert.deepEqual(profile, { FName: 'Ada', LName: 'Lovelace', Phone: null })
  assert.equal(calls[0], 'BEGIN')
  assert.match(calls[1], /INSERT INTO CUSTOMER \(FName, LName, Phone, AuthSubjectID\)/)
  assert.match(calls[1], /ON DUPLICATE KEY UPDATE/)
  assert.doesNotMatch(calls[1], /Email|CustomerID/)
  assert.equal(calls.at(-1), 'COMMIT')
  assert.ok(!calls.includes('ROLLBACK'))
})

test('profile upsert rolls back if the subject mapping cannot be read after the insert', async () => {
  const { connection, calls } = fakeConnection(async sql => sql.startsWith('SELECT') ? [[]] : [{ affectedRows: 1 }])

  await assert.rejects(saveProfile(connection, 'cognito-subject-1', { FName: 'Ada', LName: 'Lovelace', Phone: null }))
  assert.ok(calls.includes('ROLLBACK'))
  assert.ok(!calls.includes('COMMIT'))
})

test('order history resolves the customer from subject and maps purchase snapshots', async () => {
  let call = 0
  let historySql = ''
  let historyValues: unknown[] = []
  const { connection } = fakeConnection(async (sql, values) => {
    call += 1
    if (call === 1) return [[{ CustomerID: 31 }]]
    historySql = sql
    historyValues = values ?? []
    return [[
      {
        OrderID: 91, OrderDate: '2026-11-29T12:00:00', Stat: 'New', SubTotal: '8.00', Tax: '0.72', Total: '8.72', EstimatedReadyAt: null,
        OrderItemID: 101, ItemNameAtPurchase: 'Classic Burger', VariantNameAtPurchase: 'Large', Quantity: 1,
        UnitFinalPrice: '8.00', TotalItemPrice: '8.00', CustomID: 201, IngredientNameAtPurchase: 'Pickles', QuantityDelta: '-1.00', PriceAdjAtPurchase: '0.00',
      },
    ]]
  })

  const orders = await getOrderHistory(connection, 'cognito-subject-1')
  assert.deepEqual(historyValues, [31, 31])
  assert.match(historySql, /FROM CUSTOMER_ORDER/)
  assert.match(historySql, /WHERE co\.CustomerID = \?/)
  assert.match(historySql, /LIMIT 50/)
  assert.deepEqual(orders[0]?.items[0]?.customizations, [{ name: 'Pickles', quantityDelta: '-1.00', priceAdjustment: '0.00' }])
})
