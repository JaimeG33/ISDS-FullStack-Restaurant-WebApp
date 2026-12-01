import assert from 'node:assert/strict'
import test from 'node:test'
import type { PoolConnection } from 'mysql2/promise'
import { CheckoutDeclinedError, submitSimulatedCheckout, type CheckoutSubmission } from '../src/checkout-service.js'
import type { CheckoutQuote } from '../src/checkout-quote.js'

const request: CheckoutSubmission = { requestId: '123e4567-e89b-42d3-a456-426614174000', guestAccessToken: 'A'.repeat(43), contact: { firstName: 'Demo', lastName: 'Guest', phone: '(555) 222-3333' }, cart: { lines: [{ menuItemId: 101, variantId: 201, quantity: 1, ingredientDeltas: [] }] }, simulation: 'SIM-APPROVE' }
const quote: CheckoutQuote = { catalogVersion: '1', lines: [{ menuItemId: 101, variantId: 201, quantity: 1, name: 'Classic', variantName: 'Standard', basePrice: '6.49', unitFinalPrice: '6.49', totalItemPrice: '6.49', basePrepSeconds: 180, modifications: [] }], subtotal: '6.49', tax: '0.58', total: '7.07', basePrepSeconds: 180, busynessMultiplier: '1.250', estimatedPrepSeconds: 225 }

test('declined fake card creates no order or payment', async () => {
  const connection = { beginTransaction() { throw new Error('must not start transaction') } } as unknown as PoolConnection
  await assert.rejects(submitSimulatedCheckout(connection, { ...request, simulation: 'SIM-DECLINE' }, quote), CheckoutDeclinedError)
})

test('approved simulation writes order snapshot and payment in one transaction', async () => {
  let lastId = 0, commits = 0, rollbacks = 0
  const inserts: string[] = []
  const connection = {
    async beginTransaction() {}, async commit() { commits++ }, async rollback() { rollbacks++ },
    async execute(sql: string) {
      if (sql.startsWith('SELECT OrderID, CheckoutPayloadHash')) return [[], []]
      if (sql.startsWith('SELECT CAST(Version')) return [[{ Version: '1' }], []]
      if (sql.startsWith('UPDATE `CHECKOUT_ID_ALLOCATOR`')) { lastId++; return [{ affectedRows: 1 }, []] }
      if (sql.startsWith('INSERT INTO')) { inserts.push(sql); return [{ affectedRows: 1 }, []] }
      throw new Error(`Unexpected SQL: ${sql.slice(0, 30)}`)
    },
    async query(sql: string) { if (sql === 'SELECT LAST_INSERT_ID() AS NewID') return [[{ NewID: String(lastId) }], []]; throw new Error('Unexpected query') },
  } as unknown as PoolConnection
  const result = await submitSimulatedCheckout(connection, request, quote)
  assert.equal(result.total, '7.07')
  assert.equal(result.orderId, 1)
  assert.equal(commits, 1)
  assert.equal(rollbacks, 0)
  assert.equal(inserts.length, 3)
  assert.ok(inserts.some(sql => sql.includes('CUSTOMER_ORDER')))
  assert.ok(inserts.some(sql => sql.includes('ORDER_ITEM_LIST')))
  assert.ok(inserts.some(sql => sql.includes('PAYMENT')))
})
